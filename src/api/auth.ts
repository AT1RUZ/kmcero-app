/**
 * Autenticación de la app oficial (02 §3, 01 §2.2/§2.6):
 *  - captcha SVG por ruta rotada `paths[po[6]]?purpose=login`;
 *  - login `ops[0]` / registro `ops[1]` con envelope `{ e: { p, k } }` cifrado con `svgCaptchaId`;
 *  - Google OAuth `POST /api/auth/google` (credential / access_token);
 *  - forgot/reset password, ban/registration/access-block status;
 *  - verifyEmail / resendVerificationEmail / verificationEmailStatus (GraphQL);
 *  - respuesta `{ token, humanPass, user }` -> SecureStore;
 *  - renovación de `x-cs` por `paths[po[5]]` sin tocar el JWT;
 *  - logout con `DELETE /api/auth/session` (evita HUMAN_PASS_RELOGIN_DECAY).
 *
 * CLIENT_OUT_OF_SYNC en login/registro/Google: se refresca meta + x-dp y se relanza el error.
 * El captcha (o el intento Google) ya se consumió: la UI debe pedir otro captcha / reintentar OAuth.
 */

import { secureStorage } from '../security/secureStorage';
import { ensureFreshDevicePass } from './attest';
import { REST_ENDPOINTS } from './endpoints';
import { ApiError, apiErrorFromHttp, createApiError } from './errors';
import { graphqlRequest } from './graphqlClient';
import { opaqueMutation } from './graphqlClient';
import { apiRequest, apiRequestJson } from './httpClient';
import { invalidateMeta } from './metaStore';
import type {
  AccessBlockStatusResponse,
  AuthResponse,
  BanStatusResponse,
  CaptchaPurpose,
  CaptchaResponse,
  ForgotPasswordRequest,
  ForgotPasswordResponse,
  GoogleAuthRequest,
  HumanPassRenewRequest,
  HumanPassRenewResponse,
  LoginPayload,
  OkResponse,
  RegisterPayload,
  RegistrationStatusResponse,
  ResetPasswordRequest,
  User,
  VerificationEmailStatus,
} from './types';

export interface LoginParams {
  email: string;
  password: string;
  svgCaptchaId: string;
  svgCaptchaAnswer: string;
}

export interface RegisterParams extends LoginParams {
  name: string;
  /** Solo BUYER o SELLER (02 §3.3). Por defecto BUYER. */
  role?: 'BUYER' | 'SELLER';
}

export interface GoogleAuthParams {
  /** ID Token de Google (`credential` en el body). */
  credential?: string;
  /** Access token de Google (alternativa a credential). */
  accessToken?: string;
  mode?: 'login' | 'register';
}

export interface ForgotPasswordParams {
  email: string;
  svgCaptchaId: string;
  svgCaptchaAnswer: string;
}

/** Pide un captcha SVG. El captcha se consume en el primer intento: pedir uno nuevo tras cada fallo. */
export async function fetchCaptcha(purpose: CaptchaPurpose = 'login'): Promise<CaptchaResponse> {
  const res = await apiRequestJson<CaptchaResponse>({
    method: 'GET',
    pathKind: 'captcha',
    query: { purpose },
    withAuth: false,
    withDevicePass: true,
  });
  if (typeof res.captchaId !== 'string' || !res.captchaId || typeof res.svg !== 'string') {
    throw createApiError('UNKNOWN', 'Respuesta de captcha inválida');
  }
  return res;
}

function requireCaptchaKey(svgCaptchaId: string): string {
  const key = svgCaptchaId.trim();
  if (!key) {
    throw createApiError('CAPTCHA_REGENERATE', 'Falta svgCaptchaId: solicita un captcha', {
      captchaHint: 'regenerate',
    });
  }
  return key;
}

function assertAuthResponse(out: unknown): AuthResponse {
  const r = out as Partial<AuthResponse> | null;
  if (!r || typeof r.token !== 'string' || !r.token || typeof r.humanPass !== 'string' || !r.humanPass || !r.user) {
    throw createApiError('UNKNOWN', 'Respuesta de autenticación incompleta');
  }
  return r as AuthResponse;
}

async function persistSession(res: AuthResponse): Promise<void> {
  await Promise.all([
    secureStorage.setJwt(res.token),
    secureStorage.setHumanPass(res.humanPass),
    secureStorage.setUserJson(res.user),
  ]);
}

/**
 * CLIENT_OUT_OF_SYNC en login/registro: se refresca meta y `x-dp` y se relanza el error.
 * No se reintenta automáticamente porque el captcha ya se consumió: la UI debe pedir otro.
 */
async function runAuthMutation(kind: 'login' | 'register', payload: LoginPayload | RegisterPayload, key: string) {
  try {
    return assertAuthResponse(
      await opaqueMutation<typeof payload, unknown>({ kind, payload, key, withAuth: false, withHumanPass: false }),
    );
  } catch (err) {
    if (err instanceof ApiError && err.code === 'CLIENT_OUT_OF_SYNC') {
      invalidateMeta();
      await ensureFreshDevicePass(true).catch(() => undefined);
    }
    throw err;
  }
}

export async function login(params: LoginParams): Promise<AuthResponse> {
  const key = requireCaptchaKey(params.svgCaptchaId);
  const payload: LoginPayload = {
    email: params.email.trim(),
    password: params.password,
    svgCaptchaId: key,
    svgCaptchaAnswer: params.svgCaptchaAnswer.trim(),
    mobile: true,
  };
  const res = await runAuthMutation('login', payload, key);
  await persistSession(res);
  return res;
}

export async function register(params: RegisterParams): Promise<AuthResponse> {
  const key = requireCaptchaKey(params.svgCaptchaId);
  const payload: RegisterPayload = {
    email: params.email.trim(),
    password: params.password,
    name: params.name.trim(),
    role: params.role ?? 'BUYER',
    svgCaptchaId: key,
    svgCaptchaAnswer: params.svgCaptchaAnswer.trim(),
    mobile: true,
  };
  const res = await runAuthMutation('register', payload, key);
  await persistSession(res);
  return res;
}

/**
 * Login/registro con Google (01 §2.3). Requiere `x-dp` (+ PoP si t=4).
 * Envía `credential` (id_token) o `access_token`.
 */
export async function googleAuth(params: GoogleAuthParams): Promise<AuthResponse> {
  const body: GoogleAuthRequest = { mode: params.mode ?? 'login' };
  if (params.credential) body.credential = params.credential;
  else if (params.accessToken) body.access_token = params.accessToken;
  else throw createApiError('BAD_USER_INPUT', 'Falta credential o access_token de Google');

  try {
    const res = await apiRequest({
      method: 'POST',
      path: REST_ENDPOINTS.authGoogle.path,
      body: JSON.stringify(body),
      withAuth: false,
      withDevicePass: true,
    });
    if (!res.ok) {
      throw apiErrorFromHttp({ status: res.status, body: res.body, retryAfter: res.headers.get('retry-after') });
    }
    const auth = assertAuthResponse(res.body);
    await persistSession(auth);
    return auth;
  } catch (err) {
    if (err instanceof ApiError && err.code === 'CLIENT_OUT_OF_SYNC') {
      invalidateMeta();
      await ensureFreshDevicePass(true).catch(() => undefined);
    }
    throw err;
  }
}

/** Renueva `x-cs` (humanPass) con un captcha nuevo. Un 400 indica captcha incorrecto o caducado. */
export async function renewHumanPass(params: HumanPassRenewRequest): Promise<string> {
  const body: HumanPassRenewRequest = {
    svgCaptchaId: requireCaptchaKey(params.svgCaptchaId),
    svgCaptchaAnswer: params.svgCaptchaAnswer.trim(),
  };
  const res = await apiRequest({
    method: 'POST',
    pathKind: 'humanPassRenew',
    body: JSON.stringify(body),
    withAuth: true,
    withDevicePass: true,
  });
  if (res.status === 400) {
    const err = apiErrorFromHttp({ status: 400, body: res.body });
    throw createApiError('CAPTCHA_REGENERATE', err.message, {
      httpStatus: 400,
      captchaHint: 'regenerate',
      ref: err.ref,
    });
  }
  if (!res.ok) throw apiErrorFromHttp({ status: res.status, body: res.body, retryAfter: res.headers.get('retry-after') });
  const humanPass = (res.body as Partial<HumanPassRenewResponse> | undefined)?.humanPass;
  if (typeof humanPass !== 'string' || !humanPass) throw createApiError('UNKNOWN', 'Renovación sin humanPass');
  await secureStorage.setHumanPass(humanPass);
  return humanPass;
}

/** Solicitud de enlace de recuperación (requiere captcha SVG purpose=login). */
export async function forgotPassword(params: ForgotPasswordParams): Promise<ForgotPasswordResponse> {
  const body: ForgotPasswordRequest = {
    email: params.email.trim(),
    svgCaptchaId: requireCaptchaKey(params.svgCaptchaId),
    svgCaptchaAnswer: params.svgCaptchaAnswer.trim(),
    mobile: true,
  };
  return apiRequestJson<ForgotPasswordResponse>({
    method: 'POST',
    path: REST_ENDPOINTS.authForgotPassword.path,
    body: JSON.stringify(body),
    withAuth: false,
    withDevicePass: false,
  });
}

/** Restablece la contraseña con el token del correo (invalida sesiones vía authVersion). */
export async function resetPassword(params: ResetPasswordRequest): Promise<OkResponse> {
  return apiRequestJson<OkResponse>({
    method: 'POST',
    path: REST_ENDPOINTS.authResetPassword.path,
    body: JSON.stringify({
      token: params.token.trim(),
      newPassword: params.newPassword,
    }),
    withAuth: false,
    withDevicePass: false,
  });
}

export async function getBanStatus(
  opts: { withAuth?: boolean; suppressUnauthorizedHandler?: boolean } = {},
): Promise<BanStatusResponse> {
  return apiRequestJson<BanStatusResponse>({
    method: 'GET',
    path: REST_ENDPOINTS.authBanStatus.path,
    withAuth: opts.withAuth !== false,
    withDevicePass: false,
    suppressUnauthorizedHandler: opts.suppressUnauthorizedHandler ?? true,
  });
}

export async function getRegistrationStatus(): Promise<RegistrationStatusResponse> {
  return apiRequestJson<RegistrationStatusResponse>({
    method: 'GET',
    path: REST_ENDPOINTS.authRegistrationStatus.path,
    withAuth: false,
    withDevicePass: false,
  });
}

export async function getAccessBlockStatus(): Promise<AccessBlockStatusResponse> {
  return apiRequestJson<AccessBlockStatusResponse>({
    method: 'GET',
    path: REST_ENDPOINTS.authAccessBlockStatus.path,
    withAuth: false,
    withDevicePass: false,
  });
}

/**
 * Tras un 401: consulta ban-status **antes** de borrar la sesión (si aún hay JWT).
 * Útil desde el unauthorized handler de la UI.
 */
export async function resolveUnauthorizedBan(): Promise<BanStatusResponse | null> {
  const jwt = await secureStorage.getJwt();
  if (!jwt) {
    try {
      return await getBanStatus({ withAuth: false });
    } catch {
      return null;
    }
  }
  try {
    return await getBanStatus({ withAuth: true });
  } catch {
    return null;
  }
}

/** Mutación GraphQL `verifyEmail(token)` (deep link). */
export async function verifyEmail(token: string): Promise<boolean> {
  const data = await graphqlRequest<{ verifyEmail: unknown }>({
    query: 'mutation VerifyEmail($token: String!) { verifyEmail(token: $token) }',
    operationName: 'VerifyEmail',
    variables: { token: token.trim() },
    withAuth: false,
  });
  return data.verifyEmail !== false && data.verifyEmail != null;
}

/** Reenvía el correo de verificación (requiere Bearer). */
export async function resendVerificationEmail(): Promise<boolean> {
  const data = await graphqlRequest<{ resendVerificationEmail: unknown }>({
    query: 'mutation ResendVerificationEmail { resendVerificationEmail }',
    operationName: 'ResendVerificationEmail',
    withAuth: true,
  });
  return data.resendVerificationEmail !== false;
}

/**
 * Estado de verificación del correo.
 * Preferimos `verificationEmailStatus`; si el schema no lo expone como objeto, caemos a `me`.
 */
export async function verificationEmailStatus(): Promise<VerificationEmailStatus> {
  try {
    const data = await graphqlRequest<{ verificationEmailStatus: unknown }>({
      query: `query VerificationEmailStatus {
        verificationEmailStatus {
          verified
          email
          canResend
          nextResendAt
        }
      }`,
      operationName: 'VerificationEmailStatus',
      withAuth: true,
    });
    return normalizeVerificationStatus(data.verificationEmailStatus);
  } catch {
    const me = await graphqlRequest<{ me: { email?: string; emailVerified?: boolean } | null }>({
      query: 'query MeEmailStatus { me { email emailVerified } }',
      operationName: 'MeEmailStatus',
      withAuth: true,
    });
    return {
      verified: Boolean(me.me?.emailVerified),
      email: me.me?.email ?? null,
    };
  }
}

function normalizeVerificationStatus(raw: unknown): VerificationEmailStatus {
  if (typeof raw === 'boolean') return { verified: raw };
  if (raw && typeof raw === 'object') {
    const o = raw as Record<string, unknown>;
    const verified =
      typeof o.verified === 'boolean'
        ? o.verified
        : typeof o.emailVerified === 'boolean'
          ? o.emailVerified
          : false;
    return {
      verified,
      email: typeof o.email === 'string' ? o.email : null,
      canResend: typeof o.canResend === 'boolean' ? o.canResend : undefined,
      nextResendAt: typeof o.nextResendAt === 'string' ? o.nextResendAt : null,
    };
  }
  return { verified: false };
}

/** Notifica el logout al servidor (best effort) y borra JWT, x-cs y usuario locales. */
export async function logout(): Promise<void> {
  await apiRequest({
    method: 'DELETE',
    path: REST_ENDPOINTS.authSessionDelete.path,
    withAuth: true,
    withDevicePass: false,
    maxRetries: 0,
  }).catch(() => undefined);
  await secureStorage.clearAuthSession();
}

/** Usuario en caché local (SecureStore), o null. */
export async function getCachedUser(): Promise<User | null> {
  return secureStorage.getUserJson<User>();
}

/** `true` si hay JWT de sesión en SecureStore. */
export async function hasLocalSession(): Promise<boolean> {
  const jwt = await secureStorage.getJwt();
  return Boolean(jwt);
}

/** Política de contraseña del backend (lib/password-policy.ts). */
export function validatePasswordPolicy(password: string): string | null {
  if (password.length < 8) return 'Mínimo 8 caracteres';
  if (!/[A-Za-z]/.test(password)) return 'Debe incluir al menos una letra';
  if (!/\d/.test(password)) return 'Debe incluir al menos un dígito';
  return null;
}
