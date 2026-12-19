/**
 * AuthContext unificado (03 §5.7): hidrata SecureStore, wrappers de auth,
 * refreshMe, 401 → ban / clear session. Sin expo-router.
 */

import { ActivityIndicator, AppState, Modal, Text, View } from 'react-native';
import { applyLoginOta } from '../lib/updates/loginOta';
import { t } from '../i18n';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  fetchMe,
  getCachedUser,
  googleAuth,
  login as apiLogin,
  logout as apiLogout,
  register as apiRegister,
  renewHumanPass as apiRenewHumanPass,
  requestVerificationEmailIfNeeded,
  tryRefreshJwt,
  type GoogleAuthParams,
  type LoginParams,
  type RegisterParams,
} from '../api/auth';
import { ApiError } from '../api/errors';
import { setUnauthorizedHandler, type UnauthorizedPayload } from '../api/httpClient';
import type { AuthResponse, User } from '../api/types';
import { getPushSseClient, stopPushSse } from '../lib/notifications/sseClient';
import {
  attachPushHandlers,
  attachPushTokenListener,
  registerLocalPushToken,
  unregisterPushTokenOnBackend,
} from '../lib/notifications/pushRegistration';
import { ensureFreshDevicePass } from '../api/attest';
import { APP_CHANNEL, APP_ENV, APP_PACKAGE_ID, APP_VERSION_CODE } from '../api/config';
import { clearUncertainTransfermovilPay } from '../api/purchase';
import { getAppKeyProvider } from '../security/appKey';
import { allowDevSecurityFallbacks } from '../security/securityConfig';
import { isJwtExpiring, secureStorage } from '../security/secureStorage';
import { queryClient } from '../query/queryClient';
import { queryKeys, USER_SCOPED_QUERY_KEYS } from '../query/keys';
import { diag, diagErrorFields, logError } from '../telemetry/logger';

export type AuthStatus = 'loading' | 'unauthenticated' | 'authenticated' | 'banned';

export type BanInfo = {
  banned: boolean;
  reason?: string | null;
  permanent?: boolean;
  expiresAt?: string | null;
  contact?: Record<string, unknown>;
};

/** Motivo del último fin de sesión (para navegación en App sin confundir logout con 401). */
export type SessionEndReason = 'logout' | 'unauthorized' | 'banned' | null;

export type AuthContextValue = {
  status: AuthStatus;
  user: User | null;
  /** JWT presente en SecureStore (puede haber caché de user). */
  hasToken: boolean;
  emailVerified: boolean;
  banInfo: BanInfo | null;
  /** Hidratación inicial terminada. */
  ready: boolean;
  sessionEndReason: SessionEndReason;
  /** Correo de la sesión que caducó (para precargarlo en el login). */
  expiredSessionEmail: string | null;
  /** Consumir el evento de fin de sesión tras navegar. */
  consumeSessionEndReason: () => void;
  login: (params: LoginParams) => Promise<AuthResponse>;
  register: (params: RegisterParams) => Promise<AuthResponse>;
  loginWithGoogle: (params: GoogleAuthParams) => Promise<AuthResponse>;
  renewHumanPass: (svgCaptchaId: string, svgCaptchaAnswer: string) => Promise<string>;
  refreshMe: () => Promise<User | null>;
  logout: () => Promise<void>;
  /** Aplica ban local (p. ej. error ACCOUNT_BANNED en login). */
  applyBan: (info: BanInfo) => Promise<void>;
  /** Limpia ban y vuelve a unauthenticated (p. ej. salir de BannedScreen). */
  clearBan: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function banFromPayload(ban: UnauthorizedPayload['ban']): BanInfo | null {
  if (!ban?.banned) return null;
  return {
    banned: true,
    reason: ban.reason ?? null,
    permanent: ban.permanent,
    expiresAt: ban.expiresAt ?? null,
    contact: ban.contact,
  };
}

function banFromApiError(err: ApiError): BanInfo {
  return {
    banned: true,
    reason: err.ban?.reason ?? err.message,
    permanent: err.ban?.permanent,
    expiresAt: err.ban?.expiresAt ?? null,
  };
}

function removeUserScopedQueries(): void {
  for (const queryKey of USER_SCOPED_QUERY_KEYS) queryClient.removeQueries({ queryKey });
}

async function invalidateAuthQueries(): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: queryKeys.me });
  await queryClient.invalidateQueries({ queryKey: queryKeys.registrationStatus });
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [updatingAtLogin, setUpdatingAtLogin] = useState(false);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [hasToken, setHasToken] = useState(false);
  const [banInfo, setBanInfo] = useState<BanInfo | null>(null);
  const [sessionEndReason, setSessionEndReason] = useState<SessionEndReason>(null);
  const [expiredSessionEmail, setExpiredSessionEmail] = useState<string | null>(null);
  /** Último usuario conocido: el 401 llega después de limpiar el estado, así que se guarda aquí. */
  const userRef = useRef<User | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const clearLocalSessionState = useCallback(() => {
    setUser(null);
    setHasToken(false);
    setBanInfo(null);
    setStatus('unauthenticated');
  }, []);

  const applySession = useCallback((nextUser: User) => {
    setUser(nextUser);
    setHasToken(true);
    setBanInfo(null);
    setSessionEndReason(null);
    setExpiredSessionEmail(null);
    setStatus('authenticated');
  }, []);

  const applyBan = useCallback(async (info: BanInfo) => {
    stopPushSse();
    await secureStorage.clearAuthSession();
    setUser(null);
    setHasToken(false);
    setBanInfo({ ...info, banned: true });
    setSessionEndReason('banned');
    setStatus('banned');
    removeUserScopedQueries();
  }, []);

  const clearBan = useCallback(() => {
    setBanInfo(null);
    setSessionEndReason(null);
    setStatus('unauthenticated');
  }, []);

  const consumeSessionEndReason = useCallback(() => {
    setSessionEndReason(null);
  }, []);

  const refreshMe = useCallback(async (): Promise<User | null> => {
    const jwt = await secureStorage.getJwt();
    if (!jwt) {
      clearLocalSessionState();
      return null;
    }
    try {
      const me = await fetchMe();
      if (!me) {
        await secureStorage.clearAuthSession();
        clearLocalSessionState();
        return null;
      }
      applySession(me);
      await queryClient.invalidateQueries({ queryKey: queryKeys.me });
      return me;
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ACCOUNT_BANNED') {
        await applyBan(banFromApiError(err));
        return null;
      }
      if (err instanceof ApiError && err.code === 'UNAUTHENTICATED') {
        // httpClient ya limpió SecureStore y disparó el handler.
        return null;
      }
      // Offline / otros: conservar caché si hay.
      const cached = await getCachedUser();
      if (cached) {
        setUser(cached);
        setHasToken(true);
        setStatus('authenticated');
        return cached;
      }
      clearLocalSessionState();
      return null;
    }
  }, [applyBan, applySession, clearLocalSessionState]);

  // Hidratar desde SecureStore al arrancar.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const jwt = await secureStorage.getJwt();
      if (cancelled) return;
      if (!jwt) {
        clearLocalSessionState();
        return;
      }
      const cached = await getCachedUser();
      if (cancelled) return;
      // JWT caducado (p. ej. días sin abrir la app): se intenta renovar en
      // silencio antes de montar la sesión. Si no hay renovación posible, se
      // limpia y se va directo al login (con el correo precargado), sin pasar
      // por la pantalla de «Sesión no válida».
      if (isJwtExpiring(jwt, 0)) {
        const renewed = await tryRefreshJwt();
        if (cancelled) return;
        if (!renewed) {
          await secureStorage.clearAuthSession();
          if (cancelled) return;
          stopPushSse();
          setExpiredSessionEmail(cached?.email ?? null);
          setSessionEndReason('unauthorized');
          removeUserScopedQueries();
          clearLocalSessionState();
          return;
        }
      }
      setHasToken(true);
      if (cached) {
        setUser(cached);
        setStatus('authenticated');
      }
      try {
        await refreshMe();
      } catch {
        if (!cancelled && !cached) clearLocalSessionState();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clearLocalSessionState, refreshMe]);

  // Bootstrap de dispositivo (meta → attest → x-dp) en paralelo a la sesión.
  // El catálogo público depende de x-dp; no bloquea `ready` ni fuerza login.
  useEffect(() => {
    let cancelled = false;
    const keystoreAvailable = getAppKeyProvider().isAvailable();
    const hmacConfigured =
      keystoreAvailable ||
      (allowDevSecurityFallbacks() && Boolean((process.env.EXPO_PUBLIC_DEV_APP_HMAC ?? '').trim()));
    diag('boot', 'AuthProvider device bootstrap start', {
      appEnv: APP_ENV,
      packageId: APP_PACKAGE_ID,
      channel: APP_CHANNEL,
      versionCode: APP_VERSION_CODE,
      keystoreAvailable,
      hmacConfigured,
    });
    void ensureFreshDevicePass(false)
      .then(() => {
        if (!cancelled) diag('boot', 'ensureFreshDevicePass OK');
      })
      .catch((err) => {
        if (cancelled) return;
        diag('boot', 'ensureFreshDevicePass FAIL', diagErrorFields(err));
        logError(err, 'boot.devicePass');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 401: ban-status → banned o clear session (httpClient ya limpia JWT).
  useEffect(() => {
    setUnauthorizedHandler(async ({ ban }) => {
      stopPushSse();
      const info = banFromPayload(ban);
      if (info) {
        setUser(null);
        setHasToken(false);
        setBanInfo(info);
        setSessionEndReason('banned');
        setStatus('banned');
        removeUserScopedQueries();
        return;
      }
      // Sesión rechazada por el servidor (JWT caducado sin renovación posible).
      // Se guarda el correo para precargarlo en el login; la UI va directo allí
      // en vez de mostrar la pantalla de sesión inválida.
      setExpiredSessionEmail(userRef.current?.email ?? null);
      setSessionEndReason('unauthorized');
      clearLocalSessionState();
      removeUserScopedQueries();
    });
    return () => setUnauthorizedHandler(null);
  }, [clearLocalSessionState]);

  // Al volver a primer plano con la app aún en memoria tras días en segundo
  // plano: si el JWT caducó, intentar renovarlo; si no se puede, cerrar sesión
  // limpiamente y pasar al login (mismo camino que un 401, sin pantalla muerta).
  useEffect(() => {
    if (status !== 'authenticated') return;
    let disposed = false;
    const expireLocally = async () => {
      stopPushSse();
      setExpiredSessionEmail(userRef.current?.email ?? null);
      setSessionEndReason('unauthorized');
      clearLocalSessionState();
      removeUserScopedQueries();
      await secureStorage.clearAuthSession();
    };
    const onActive = () => {
      void (async () => {
        const jwt = await secureStorage.getJwt();
        if (disposed || !jwt || !isJwtExpiring(jwt, 0)) return;
        const renewed = await tryRefreshJwt();
        if (disposed || renewed) return;
        await expireLocally();
      })();
    };
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') onActive();
    });
    return () => {
      disposed = true;
      sub.remove();
    };
  }, [status, clearLocalSessionState]);

  // SSE + push local mientras haya sesión autenticada (email verificado o no: stream pide JWT).
  useEffect(() => {
    if (status !== 'authenticated' || !hasToken) {
      stopPushSse();
      return;
    }
    const client = getPushSseClient();
    void client.start().catch((err) => logError(err, 'sse.start'));
    void registerLocalPushToken().catch((err) => logError(err, 'push.register'));
    const detach = attachPushHandlers();
    const detachToken = attachPushTokenListener();
    return () => {
      detach();
      detachToken();
      stopPushSse();
    };
  }, [status, hasToken]);

  const afterAuthSuccess = useCallback(
    async (res: AuthResponse): Promise<AuthResponse> => {
      await applyLoginOta(setUpdatingAtLogin);
      applySession(res.user);
      // Refrescar `me` (identityCard, avatar, etc.) antes de gates P5 en el shell.
      const me = await refreshMe().catch(() => null);
      await invalidateAuthQueries();
      return me ? { ...res, user: me } : res;
    },
    [applySession, refreshMe],
  );

  const login = useCallback(
    async (params: LoginParams) => {
      try {
        const res = await apiLogin(params);
        return afterAuthSuccess(res);
      } catch (err) {
        if (err instanceof ApiError && err.code === 'ACCOUNT_BANNED') {
          await applyBan(banFromApiError(err));
        }
        throw err;
      }
    },
    [afterAuthSuccess, applyBan],
  );

  const register = useCallback(
    async (params: RegisterParams) => {
      try {
        const res = await apiRegister(params);
        const out = await afterAuthSuccess(res);
        // Alta nueva: si el servidor no envió el correo durante el registro,
        // lo solicitamos aquí para que el usuario no llegue a la pantalla de
        // verificación con la bandeja vacía. Fire-and-forget: no bloquea la UI.
        if (out.user?.emailVerified === false) {
          void requestVerificationEmailIfNeeded()
            .then((r) => {
              if (!r.success) {
                diag('auth', 'verification email not sent after signup', {
                  message: r.message,
                });
              }
            })
            .catch((err) => logError(err, 'auth.verificationEmail.afterSignup'));
        }
        return out;
      } catch (err) {
        if (err instanceof ApiError && err.code === 'ACCOUNT_BANNED') {
          await applyBan(banFromApiError(err));
        }
        throw err;
      }
    },
    [afterAuthSuccess, applyBan],
  );

  const loginWithGoogle = useCallback(
    async (params: GoogleAuthParams) => {
      try {
        const res = await googleAuth(params);
        return afterAuthSuccess(res);
      } catch (err) {
        if (err instanceof ApiError && err.code === 'ACCOUNT_BANNED') {
          await applyBan(banFromApiError(err));
        }
        throw err;
      }
    },
    [afterAuthSuccess, applyBan],
  );

  const renewHumanPass = useCallback(async (svgCaptchaId: string, svgCaptchaAnswer: string) => {
    // Intento silencioso (PROPUESTA §7.3, flag) antes del captcha SVG.
    return apiRenewHumanPass({ svgCaptchaId, svgCaptchaAnswer, silent: true });
  }, []);

  const logout = useCallback(async () => {
    stopPushSse();
    await unregisterPushTokenOnBackend().catch(() => undefined);
    await apiLogout();
    // Cierre voluntario: el aviso de pago incierto no debe heredarlo otra cuenta del dispositivo.
    clearUncertainTransfermovilPay();
    setSessionEndReason('logout');
    clearLocalSessionState();
    removeUserScopedQueries();
    await invalidateAuthQueries();
  }, [clearLocalSessionState]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      hasToken,
      emailVerified: Boolean(user?.emailVerified),
      banInfo,
      ready: status !== 'loading',
      sessionEndReason,
      expiredSessionEmail,
      consumeSessionEndReason,
      login,
      register,
      loginWithGoogle,
      renewHumanPass,
      refreshMe,
      logout,
      applyBan,
      clearBan,
    }),
    [
      status,
      user,
      hasToken,
      banInfo,
      sessionEndReason,
      expiredSessionEmail,
      consumeSessionEndReason,
      login,
      register,
      loginWithGoogle,
      renewHumanPass,
      refreshMe,
      logout,
      applyBan,
      clearBan,
    ],
  );

  return <AuthContext.Provider value={value}>{children}
    <Modal transparent visible={updatingAtLogin} animationType="none">
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.7)', gap: 16 }}>
        <ActivityIndicator color="#FFFFFF" size="large" />
        <Text accessibilityRole="alert" style={{ color: '#FFFFFF' }}>{t('updates_login_applying')}</Text>
      </View>
    </Modal>
  </AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
