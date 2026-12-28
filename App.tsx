import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  attachPushHandlers,
  dismissPresentedNotifications,
  hydratePushRegistrationStatus,
} from './src/lib/notifications/pushRegistration';
import { ActivityIndicator, AppState, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as Linking from 'expo-linking';
import { QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/auth/AuthContext';
import { banParamsFromStatus, navigateAfterAuth } from './src/auth/authNavigation';
import { resolveVersionGate } from './src/auth/forceUpdate';
import { resolveBootScreen, type SessionSnapshot } from './src/auth/guards';
import type { AuthResponse } from './src/api/types';
import { hydrateUncertainTransfermovilPay } from './src/api/purchase';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { SessionReloginModal } from './src/components/auth/SessionReloginModal';
import { ModalOverlayHost, ModalOverlayProvider } from './src/components/ui/ModalOverlayHost';
import { ConfirmHost, ToastHost } from './src/components/feedback';
import { OfflineBanner } from './src/components/OfflineBanner';
import { parseDeepLink } from './src/lib/linking/deepLinks';
import {
  consumePendingNotificationRoute,
  subscribeNotificationRoutes,
} from './src/lib/notifications/notificationRoute';
import { BuyerTabShell } from './src/navigation/BuyerTabShell';
import { ScreenName, ScreenParams } from './src/navigation/types';
import { queryClient } from './src/query/queryClient';
import { LoginScreen } from './src/screens/LoginScreen';
import { RegisterScreen } from './src/screens/RegisterScreen';
import { RecoverScreen } from './src/screens/RecoverScreen';
import { NewPasswordScreen } from './src/screens/NewPasswordScreen';
import { ShopScreen } from './src/screens/ShopScreen';
import { CheckoutScreen } from './src/screens/CheckoutScreen';
import { VerifyEmailScreen } from './src/screens/VerifyEmailScreen';
import { BannedScreen } from './src/screens/BannedScreen';
import { AccessBlockedScreen } from './src/screens/AccessBlockedScreen';
import { ForceUpdateScreen } from './src/screens/ForceUpdateScreen';
import { UpdateAvailablePrompt } from './src/components/updates/UpdateAvailablePrompt';
import { UnauthorizedScreen } from './src/screens/UnauthorizedScreen';
import { assertTlsPinningConfig, getTlsPinExpiration, isTlsPinSetExpired } from './src/security/tlsPin';
import { initTelemetry, logError } from './src/telemetry/logger';
import { colors } from './src/theme/colors';
import { LocaleProvider, useLocale } from './src/i18n/LocaleProvider';
import { ThemeProvider, useTheme } from './src/theme/ThemeProvider';

// No lanzar en import: ErrorBoundary aún no montó; un throw aquí tumba el proceso en prod.
try {
  assertTlsPinningConfig();
} catch (err) {
  logError(err, 'security.tlsPinConfig');
}
initTelemetry();
if (isTlsPinSetExpired()) {
  logError(new Error(`TLS pin-set expired on ${getTlsPinExpiration()}`), 'security.tlsPinExpired');
}

type RouteState = {
  screen: ScreenName;
  params?: ScreenParams[ScreenName];
};

function AppNavigator() {
  const auth = useAuth();
  const { isDark, colors: themeColors } = useTheme();
  useLocale(); // re-render de pantallas al cambiar idioma
  const [route, setRoute] = useState<RouteState>({ screen: 'shop' });
  const [bootRouted, setBootRouted] = useState(false);
  const [updatePrompt, setUpdatePrompt] = useState<{
    name?: string | null;
    code?: number | null;
  } | null>(null);
  const updatePromptSuppressedRef = useRef(false);
  const foregroundCheckAtRef = useRef(0);

  const session: SessionSnapshot = useMemo(
    () => ({
      status: auth.status,
      user: auth.user,
      hasToken: auth.hasToken,
      emailVerified: auth.emailVerified,
      banInfo: auth.banInfo,
    }),
    [auth.status, auth.user, auth.hasToken, auth.emailVerified, auth.banInfo],
  );

  const onNavigate = useCallback(<S extends ScreenName>(screen: S, params?: ScreenParams[S]) => {
    setRoute({ screen, params });
  }, []);

  /** El `productId` de una notificación/deep link es de un solo uso. */
  const consumeShopProductId = useCallback(() => {
    onNavigate('shop');
  }, [onNavigate]);

  // Tap en notificación: handlers a nivel raíz, independientes de la sesión.
  // Si la app estaba cerrada o sin login, la ruta queda pendiente hasta que el
  // navigator esté listo; si ya lo está, se navega en caliente.
  useEffect(() => attachPushHandlers(), []);

  // Al entrar/volver a la app: limpiar notificaciones del sistema y badge.
  // No toca la bandeja in-app (Notification en BD).
  useEffect(() => {
    void dismissPresentedNotifications();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void dismissPresentedNotifications();
    });
    return () => sub.remove();
  }, []);

  // Arranque: force-update (local + GET /api/app/version fail-open) → deep link → sesión.
  useEffect(() => {
    if (!auth.ready || bootRouted) return;
    let cancelled = false;
    (async () => {
      // Antes de cualquier pantalla de compra: un pago TM incierto sigue bloqueando el POST pay.
      await hydrateUncertainTransfermovilPay().catch((err) => logError(err, 'boot.uncertainPay'));
      const gate = await resolveVersionGate();
      if (cancelled) return;
      if (gate.hardBlock) {
        setRoute({
          screen: 'forceUpdate',
          params: {
            forceUpdate: true,
            updateUrl: gate.updateUrl ?? undefined,
            message: gate.message ?? undefined,
            latestVersionName: gate.policy?.latestVersionName,
            latestVersionCode: gate.latestCode ?? undefined,
            currentVersionCode: gate.currentCode,
          },
        });
        setBootRouted(true);
        return;
      }
      // Versión nueva opcional: cartel al entrar con la última build activa.
      if (gate.softWarn && !updatePromptSuppressedRef.current) {
        setUpdatePrompt({
          name: gate.policy?.latestVersionName ?? null,
          code: gate.latestCode ?? null,
        });
      }

      const initialUrl = await Linking.getInitialURL();
      if (cancelled) return;
      if (initialUrl) {
        const deep = parseDeepLink(initialUrl);
        if (deep) {
          setRoute(deep);
          setBootRouted(true);
          return;
        }
      }

      const screen = auth.reloginEmail ? 'shop' : resolveBootScreen(session);
      if (screen === 'cuentaSuspendida' && auth.banInfo) {
        setRoute({
          screen: 'cuentaSuspendida',
          params: banParamsFromStatus({
            ok: true,
            banned: true,
            reason: auth.banInfo.reason ?? undefined,
            permanent: auth.banInfo.permanent,
            expiresAt: auth.banInfo.expiresAt ?? undefined,
            contact: auth.banInfo.contact ?? {},
          }),
        });
      } else {
        setRoute({ screen });
      }
      setBootRouted(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [auth.ready, auth.banInfo, auth.reloginEmail, bootRouted, session]);

  // Deep links en caliente.
  useEffect(() => {
    const sub = Linking.addEventListener('url', ({ url }) => {
      const deep = parseDeepLink(url);
      if (deep) setRoute(deep);
    });
    return () => sub.remove();
  }, []);

  // Hidratar estado de registro de push (boot, read-only).
  // El registro del token lo posee AuthContext (sesión autenticada) para no
  // duplicar prompt de permiso + POST en el arranque.
  useEffect(() => {
    if (!bootRouted) return;
    void hydratePushRegistrationStatus().catch(() => undefined);
  }, [bootRouted]);

  // Re-verifica la última build activa cada vez que la app vuelve a primer plano.
  useEffect(() => {
    if (!bootRouted) return;
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active' || updatePromptSuppressedRef.current) return;
      const now = Date.now();
      if (now - foregroundCheckAtRef.current < 5000) return;
      foregroundCheckAtRef.current = now;
      void resolveVersionGate()
        .then((gate) => {
          if (gate.hardBlock) {
            setRoute({
              screen: 'forceUpdate',
              params: {
                forceUpdate: true,
                updateUrl: gate.updateUrl ?? undefined,
                message: gate.message ?? undefined,
                latestVersionName: gate.policy?.latestVersionName,
                latestVersionCode: gate.latestCode ?? undefined,
                currentVersionCode: gate.currentCode,
              },
            });
            return;
          }
          if (gate.softWarn && !updatePromptSuppressedRef.current) {
            setUpdatePrompt(
              (prev) =>
                prev ?? {
                  name: gate.policy?.latestVersionName ?? null,
                  code: gate.latestCode ?? null,
                },
            );
          }
        })
        .catch(() => undefined);
    });
    return () => sub.remove();
  }, [bootRouted]);

  // Tap en notificación (SSE local / futuro Expo Push): pendiente → navegar.
  useEffect(() => {
    if (!bootRouted) return;
    return subscribeNotificationRoutes((route) => {
      consumePendingNotificationRoute();
      const section = (route.params as { section?: string } | undefined)?.section;
      if (route.screen === 'cuenta' && section === 'updates') {
        // Viene de la notificación de actualización: no repetir el cartel.
        updatePromptSuppressedRef.current = true;
        setUpdatePrompt(null);
      }
      setRoute(route);
    });
  }, [bootRouted]);

  // Reacciones a fin de sesión (401 / ban / logout voluntario).
  const {
    sessionEndReason,
    banInfo,
    consumeSessionEndReason,
    expiredSessionEmail,
    reloginEmail,
    clearRelogin,
  } = auth;

  // Un deep link a recuperar contraseña / verificar correo no queda tapado por
  // el relogin automático: se descarta el modal (las credenciales guardadas
  // siguen su curso: el reset las limpia y la verificación no las necesita).
  useEffect(() => {
    if (!reloginEmail) return;
    if (route.screen === 'recuperarNueva' || route.screen === 'verificarEmail') {
      clearRelogin();
    }
  }, [reloginEmail, clearRelogin, route.screen]);
  useEffect(() => {
    if (!bootRouted || !sessionEndReason) return;
    const reason = sessionEndReason;
    consumeSessionEndReason();

    if (reason === 'banned') {
      setRoute({
        screen: 'cuentaSuspendida',
        params: banInfo
          ? banParamsFromStatus({
              ok: true,
              banned: true,
              reason: banInfo.reason ?? undefined,
              permanent: banInfo.permanent,
              expiresAt: banInfo.expiresAt ?? undefined,
              contact: banInfo.contact ?? {},
            })
          : undefined,
      });
      return;
    }
    if (reason === 'unauthorized') {
      // Sesión caducada (JWT de 24 h) sin renovación posible: directo al login
      // con el aviso y el correo precargado, sin pantalla de «Sesión no válida».
      setRoute({
        screen: 'login',
        params: {
          notice: 'session_expired',
          email: expiredSessionEmail ?? undefined,
        },
      });
      return;
    }
    if (reason === 'logout') {
      // C21: logout voluntario → login (no shop anónimo).
      setRoute({ screen: 'login' });
    }
  }, [sessionEndReason, banInfo, consumeSessionEndReason, expiredSessionEmail, bootRouted]);

  if (!auth.ready || !bootRouted) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  const { screen, params } = route;
  const isLoggedIn = auth.hasToken && auth.status === 'authenticated';
  // Mientras el relogin automático está pendiente no se muestra el login
  // debajo del modal (ni otra pantalla que dependa de la sesión caducada).
  // Un deep link a recuperar contraseña o verificar correo no queda tapado.
  const reloginVisible =
    Boolean(auth.reloginEmail) &&
    route.screen !== 'forceUpdate' &&
    route.screen !== 'recuperarNueva' &&
    route.screen !== 'verificarEmail';

  const handleReloggedIn = (res: AuthResponse) => {
    // Cuenta aún sin verificar: mismo destino que el login normal.
    if (res.user && res.user.emailVerified === false) {
      navigateAfterAuth(onNavigate, res);
      return;
    }
    // Restaurada en caliente: conservar la ruta actual (tienda, cuenta, pedidos,
    // checkout o deep link). Si estaba en una pantalla de auth, ir a la tienda.
    setRoute((prev) =>
      prev.screen === 'login' ||
      prev.screen === 'registro' ||
      prev.screen === 'recuperar' ||
      prev.screen === 'recuperarNueva' ||
      prev.screen === 'unauthorized'
        ? { screen: 'shop' }
        : prev,
    );
  };

  let content: React.ReactNode;
  if (reloginVisible) {
    content = <View style={styles.reloginBackdrop} testID="session-relogin-backdrop" />;
  } else switch (screen) {
    case 'registro':
      content = <RegisterScreen onNavigate={onNavigate} />;
      break;
    case 'recuperar':
      content = (
        <RecoverScreen
          onNavigate={onNavigate}
          params={params as ScreenParams['recuperar']}
        />
      );
      break;
    case 'recuperarNueva':
      content = (
        <NewPasswordScreen
          onNavigate={onNavigate}
          params={params as ScreenParams['recuperarNueva']}
        />
      );
      break;
    case 'checkout':
      if (isLoggedIn) {
        content = <CheckoutScreen onNavigate={onNavigate} />;
      } else {
        content = <LoginScreen onNavigate={onNavigate} />;
      }
      break;
    case 'shop':
    case 'pedidos':
    case 'cuenta':
      if (isLoggedIn) {
        content = (
          <BuyerTabShell
            activeTab={screen}
            onNavigate={onNavigate}
            shopParams={
              screen === 'shop' ? (params as ScreenParams['shop']) : undefined
            }
            pedidosParams={
              screen === 'pedidos' ? (params as ScreenParams['pedidos']) : undefined
            }
            cuentaParams={
              screen === 'cuenta' ? (params as ScreenParams['cuenta']) : undefined
            }
          />
        );
      } else if (screen === 'shop') {
        content = (
          <ShopScreen
            onNavigate={onNavigate}
            isLoggedIn={false}
            params={params as ScreenParams['shop']}
            onProductIdConsumed={consumeShopProductId}
          />
        );
      } else {
        content = <LoginScreen onNavigate={onNavigate} />;
      }
      break;
    case 'verificarEmail':
      content = (
        <VerifyEmailScreen
          onNavigate={onNavigate}
          params={params as ScreenParams['verificarEmail']}
        />
      );
      break;
    case 'cuentaSuspendida':
      content = (
        <BannedScreen
          onNavigate={(s, p) => {
            if (s === 'login') auth.clearBan();
            onNavigate(s, p);
          }}
          params={params as ScreenParams['cuentaSuspendida']}
        />
      );
      break;
    case 'accesoRestringido':
      content = (
        <AccessBlockedScreen
          onNavigate={onNavigate}
          params={params as ScreenParams['accesoRestringido']}
        />
      );
      break;
    case 'forceUpdate':
      content = (
        <ForceUpdateScreen
          onNavigate={onNavigate}
          params={params as ScreenParams['forceUpdate']}
          onContinue={() => {
            // Soft-warn: reanudar boot normal (deep link / sesión).
            const screen = auth.reloginEmail ? 'shop' : resolveBootScreen(session);
            if (screen === 'cuentaSuspendida' && auth.banInfo) {
              onNavigate(
                'cuentaSuspendida',
                banParamsFromStatus({
                  ok: true,
                  banned: true,
                  reason: auth.banInfo.reason ?? undefined,
                  permanent: auth.banInfo.permanent,
                  expiresAt: auth.banInfo.expiresAt ?? undefined,
                  contact: auth.banInfo.contact ?? {},
                }),
              );
            } else {
              onNavigate(screen);
            }
          }}
        />
      );
      break;
    case 'unauthorized':
      content = <UnauthorizedScreen onNavigate={onNavigate} />;
      break;
    case 'login':
    default:
      content = (
        <LoginScreen
          onNavigate={onNavigate}
          params={route.screen === 'login' ? (params as ScreenParams['login']) : undefined}
        />
      );
      break;
  }

  const authLikeStatusBar =
    route.screen === 'login' ||
    route.screen === 'registro' ||
    route.screen === 'recuperar' ||
    route.screen === 'recuperarNueva' ||
    route.screen === 'verificarEmail' ||
    route.screen === 'cuentaSuspendida' ||
    route.screen === 'accesoRestringido' ||
    route.screen === 'unauthorized' ||
    route.screen === 'forceUpdate';

  // Auth shells usan foto oscura → iconos claros; resto sigue el esquema resuelto (C10 StatusBar).
  const statusBarStyle = authLikeStatusBar || isDark ? 'light' : 'dark';

  return (
    <ModalOverlayProvider>
      <View style={[styles.root, { backgroundColor: themeColors.background }]}>
        <StatusBar style={statusBarStyle} />
        <OfflineBanner />
        {content}
        {updatePrompt && route.screen !== 'forceUpdate' && !reloginVisible ? (
          <UpdateAvailablePrompt
            visible
            versionName={updatePrompt.name}
            versionCode={updatePrompt.code}
            onUpdate={() => {
              setUpdatePrompt(null);
              onNavigate('cuenta', { section: 'updates' });
            }}
            onDismiss={() => setUpdatePrompt(null)}
          />
        ) : null}
        <ModalOverlayHost />
        <SessionReloginModal visible={reloginVisible} onReloggedIn={handleReloggedIn} />
        <ToastHost />
        <ConfirmHost />
      </View>
    </ModalOverlayProvider>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Geist_400Regular: require('./assets/fonts/Geist-Regular.ttf'),
    Geist_500Medium: require('./assets/fonts/Geist-Medium.ttf'),
    Geist_600SemiBold: require('./assets/fonts/Geist-SemiBold.ttf'),
    Geist_700Bold: require('./assets/fonts/Geist-Bold.ttf'),
    Molgan_400Regular: require('./assets/fonts/MolganRegular.otf'),
  });

  useEffect(() => {
    if (fontError) logError(fontError, 'boot.fonts');
  }, [fontError]);

  // Si falla la carga (p. ej. OTF en algún OEM), no quedarse en splash eterno.
  if (!fontsLoaded && !fontError) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <LocaleProvider>
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <ErrorBoundary>
                <AppNavigator />
              </ErrorBoundary>
            </AuthProvider>
          </QueryClientProvider>
        </LocaleProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  reloginBackdrop: { flex: 1 },
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
});
