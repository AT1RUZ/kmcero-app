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

import { t } from '../i18n';
import { secureStorage } from '../security/secureStorage';
import { diag, diagErrorFields } from '../telemetry/logger';
import { ensureFreshDevicePass } from './attest';
import { REST_ENDPOINTS } from './endpoints';
import { ApiError, apiErrorFromHttp, createApiError } from './errors';
import { graphqlRequest } from './graphqlClient';
import { opaqueMutation } from './graphqlClient';
import { apiRequest, apiRequestJson } from './httpClient';
import { getClientPath, invalidateMeta } from './metaStore';
import { withQuery } from './transport';
import type {
  AccessBlockStatusResponse,
  AuthRefreshResponse,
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
import { isJwtExpiring } from '../security/secureStorage';

export interface LoginParams {
  email: string;
  password: string;
  svgCaptchaId: string;
  svgCaptchaAnswer: string;
}

export interface RegisterParams extends LoginParams {
  name: string;
  /** CI cubano 11 dígitos → `RegisterPayload.identityCard`. */
  identityCard: string;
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

/** Paso del pipeline captcha para Alert (`attest` vs petición SVG). */
export type CaptchaLoadStep = 'attest' | 'challenge';

function tagCaptchaLoadStep(err: unknown, step: CaptchaLoadStep): unknown {
  if (err && typeof err === 'object') {
    (err as { captchaLoadStep?: CaptchaLoadStep }).captchaLoadStep = step;
  }
  return err;
}

/**
 * Pide un captcha SVG. El captcha se consume en el primer intento: pedir uno nuevo tras cada fallo.
 * Guía 01: `purpose=login` es público (no exige `x-dp`); el resto sí con FINGERPRINT enforce.
 * Guía 02/04 (app oficial): igual enviamos `x-dp` si ya hay atestación (mismo binding UA/fp).
 *
 * Se atesta **antes** del GET para etiquetar fallos de enrollment/PoP (`attest`) frente a
 * fallos del SVG (`challenge`) en el Alert de release.
 */
export async function fetchCaptcha(purpose: CaptchaPurpose = 'login'): Promise<CaptchaResponse> {
  // Endpoint público en purpose=login, pero la app oficial siempre atesta antes del login.
  const withDevicePass = true;
  let pathLogged = `captcha?purpose=${purpose}`;
  try {
    pathLogged = withQuery(await getClientPath('captcha'), { purpose });
  } catch {
    // Meta aún no disponible: el apiRequest resolverá (o fallará) igual.
  }
  diag('captcha', 'fetch start', {
    purpose,
    path: pathLogged,
    withDevicePass,
  });

  try {
    await ensureFreshDevicePass(false);
  } catch (err) {
    tagCaptchaLoadStep(err, 'attest');
    diag('captcha', 'fetch FAIL', {
      purpose,
      path: pathLogged,
      withDevicePass,
      step: 'attest',
      ...diagErrorFields(err),
    });
    throw err;
  }

  try {
    const res = await apiRequestJson<CaptchaResponse>({
      method: 'GET',
      pathKind: 'captcha',
      query: { purpose },
      withAuth: false,
      withDevicePass,
    });
    const hasSvg = typeof res.svg === 'string' && res.svg.length > 0;
    diag('captcha', 'fetch OK', {
      purpose,
      path: pathLogged,
      withDevicePass,
      status: 200,
      hasSvg,
      svgLength: typeof res.svg === 'string' ? res.svg.length : 0,
      hasCaptchaId: typeof res.captchaId === 'string' && res.captchaId.length > 0,
    });
    if (typeof res.captchaId !== 'string' || !res.captchaId || typeof res.svg !== 'string') {
      throw createApiError('UNKNOWN', 'Respuesta de captcha inválida');
    }
    return res;
  } catch (err) {
    tagCaptchaLoadStep(err, 'challenge');
    diag('captcha', 'fetch FAIL', {
      purpose,
      path: pathLogged,
      withDevicePass,
      step: 'challenge',
      ...diagErrorFields(err),
    });
    throw err;
  }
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
    // Solo persiste si el backend (PROPUESTA §7.2) lo envía; no inventamos tokens.
    secureStorage.setRefreshToken(
      typeof res.refreshToken === 'string' && res.refreshToken.trim()
        ? res.refreshToken.trim()
        : null,
    ),
  ]);
}

/** Las credenciales locales no deben hacer fallar un login ya exitoso. */
async function rememberCredentials(email: string, password: string): Promise<void> {
  try {
    await secureStorage.setStoredCredentials({ email: email.trim(), password });
  } catch {
    // SecureStore no disponible: la sesión actual sigue válida; solo no habrá relogin.
  }
}

async function clearStoredCredentialsSafe(): Promise<void> {
  try {
    await secureStorage.clearStoredCredentials();
  } catch {
    // Mejor esfuerzo: nunca rompe logout/reset/ban.
  }
}

async function readStoredCredentials(): Promise<{ email: string; password: string } | null> {
  try {
    return await secureStorage.getStoredCredentials();
  } catch {
    return null;
  }
}

/** Flag opcional; por defecto se intenta refresh si hay token guardado. */
function authRefreshEnabled(): boolean {
  const raw = (process.env.EXPO_PUBLIC_ENABLE_AUTH_REFRESH ?? 'true').trim().toLowerCase();
  return raw !== 'false' && raw !== '0';
}

function silentHumanPassEnabled(): boolean {
  return (process.env.EXPO_PUBLIC_ENABLE_SILENT_HUMAN_PASS_RENEW ?? '').trim().toLowerCase() === 'true';
}

let inflightJwtRefresh: Promise<string | null> | null = null;

/**
 * Renueva JWT vía `POST /api/auth/refresh` (PROPUESTA 05 §7.2).
 * No-op seguro si no hay refreshToken o el endpoint aún no existe (404/401 → null).
 * No rompe el flujo JWT+x-dp+PoP+captcha actual.
 */
export async function tryRefreshJwt(): Promise<string | null> {
  if (!authRefreshEnabled()) return null;
  const refreshToken = await secureStorage.getRefreshToken();
  if (!refreshToken) return null;

  if (!inflightJwtRefresh) {
    inflightJwtRefresh = (async () => {
      try {
        const res = await apiRequest({
          method: 'POST',
          path: REST_ENDPOINTS.authRefresh.path,
          body: JSON.stringify({ refreshToken }),
          withAuth: false,
          withDevicePass: true,
          maxRetries: 0,
          suppressUnauthorizedHandler: true,
        });
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            await secureStorage.setRefreshToken(null);
          }
          return null;
        }
        const data = res.body as Partial<AuthRefreshResponse> | undefined;
        if (!data || typeof data.token !== 'string' || !data.token) return null;
        await secureStorage.setJwt(data.token);
        if (typeof data.refreshToken === 'string' && data.refreshToken.trim()) {
          await secureStorage.setRefreshToken(data.refreshToken.trim());
        }
        if (typeof data.humanPass === 'string' && data.humanPass.trim()) {
          await secureStorage.setHumanPass(data.humanPass.trim());
        }
        return data.token;
      } catch {
        return null;
      }
    })().finally(() => {
      inflightJwtRefresh = null;
    });
  }
  return inflightJwtRefresh;
}

/** Si el JWT está por caducar y hay refresh, intenta renovar en silencio. */
export async function ensureFreshJwt(marginMs = 120_000): Promise<string | null> {
  const jwt = await secureStorage.getJwt();
  if (!jwt) return null;
  if (!isJwtExpiring(jwt, marginMs)) return jwt;
  const next = await tryRefreshJwt();
  return next ?? jwt;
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

function captchaIdPrefix(id: string): string {
  return id.trim().slice(0, 8);
}

/** Metadatos seguros del answer (nunca el texto). No forzar toLowerCase: el SVG puede ser case-sensitive. */
function captchaAnswerDiag(answer: string): {
  answerLen: number;
  answerCharset: 'alnum' | 'non_alnum' | 'empty';
  hasUpper: boolean;
  hasLower: boolean;
  hasDigit: boolean;
} {
  const trimmed = answer.trim();
  if (!trimmed) {
    return { answerLen: 0, answerCharset: 'empty', hasUpper: false, hasLower: false, hasDigit: false };
  }
  return {
    answerLen: trimmed.length,
    answerCharset: /^[A-Za-z0-9]+$/.test(trimmed) ? 'alnum' : 'non_alnum',
    hasUpper: /[A-Z]/.test(trimmed),
    hasLower: /[a-z]/.test(trimmed),
    hasDigit: /\d/.test(trimmed),
  };
}

export async function login(params: LoginParams): Promise<AuthResponse> {
  const key = requireCaptchaKey(params.svgCaptchaId);
  // Solo trim: no toLowerCase (guía muestra "AB12"; si el server normaliza, lo hace él).
  const svgCaptchaAnswer = params.svgCaptchaAnswer.trim();
  const payload: LoginPayload = {
    email: params.email.trim(),
    password: params.password,
    svgCaptchaId: key,
    svgCaptchaAnswer,
    mobile: true,
  };
  const fieldsSent = Object.keys(payload);
  diag('login', 'start', {
    captchaIdPrefix: captchaIdPrefix(key),
    captchaIdLength: key.length,
    ...captchaAnswerDiag(svgCaptchaAnswer),
    emailLen: payload.email.length,
    fieldsSent,
    encrypted: true,
  });
  try {
    const res = await runAuthMutation('login', payload, key);
    await persistSession(res);
    await rememberCredentials(payload.email, params.password);
    diag('login', 'OK', {
      captchaIdPrefix: captchaIdPrefix(key),
      hasToken: Boolean(res.token),
      emailVerified: res.user?.emailVerified !== false,
    });
    return res;
  } catch (err) {
    if (
      err instanceof ApiError &&
      (err.code === 'UNAUTHENTICATED' ||
        err.code === 'ACCOUNT_BANNED' ||
        err.code === 'EMAIL_NOT_VERIFIED')
    ) {
      // Contraseña rechazada/ban/cuenta sin verificar: no reintentar en bucle con credenciales viejas.
      await clearStoredCredentialsSafe();
    }
    diag('login', 'FAIL', {
      captchaIdPrefix: captchaIdPrefix(key),
      captchaIdLength: key.length,
      ...captchaAnswerDiag(svgCaptchaAnswer),
      fieldsSent,
      encrypted: true,
      ...diagErrorFields(err),
    });
    throw err;
  }
}

export async function register(params: RegisterParams): Promise<AuthResponse> {
  const key = requireCaptchaKey(params.svgCaptchaId);
  const payload: RegisterPayload = {
    email: params.email.trim(),
    password: params.password,
    name: params.name.trim(),
    role: params.role ?? 'BUYER',
    identityCard: params.identityCard.replace(/\D/g, ''),
    svgCaptchaId: key,
    svgCaptchaAnswer: params.svgCaptchaAnswer.trim(),
    mobile: true,
  };
  const res = await runAuthMutation('register', payload, key);
  await persistSession(res);
  await rememberCredentials(payload.email, params.password);
  return res;
}

export interface ReloginParams {
  svgCaptchaId: string;
  svgCaptchaAnswer: string;
}

/**
 * Rehace el login con las credenciales guardadas en SecureStore recibiendo solo
 * el captcha resuelto. Si la contraseña ya no vale, `login()` limpia las
 * credenciales y propaga UNAUTHENTICATED; los fallos de captcha se propagan para
 * que el modal regenere el SVG.
 */
export async function reloginWithStoredCredentials(params: ReloginParams): Promise<AuthResponse> {
  const stored = await readStoredCredentials();
  if (!stored) {
    throw createApiError('UNAUTHENTICATED', 'No hay credenciales guardadas para renovar la sesión.');
  }
  return login({
    email: stored.email,
    password: stored.password,
    svgCaptchaId: params.svgCaptchaId,
    svgCaptchaAnswer: params.svgCaptchaAnswer,
  });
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
    // Cuenta Google: no hay contraseña local que guardar; evita relogin con otra cuenta.
    await clearStoredCredentialsSafe();
    return auth;
  } catch (err) {
    if (err instanceof ApiError && err.code === 'CLIENT_OUT_OF_SYNC') {
      invalidateMeta();
      await ensureFreshDevicePass(true).catch(() => undefined);
    }
    throw err;
  }
}

/**
 * Renovación silenciosa de `x-cs` (PROPUESTA 05 §7.3).
 * Solo si flag + instalación PoP t=4. Ante fallo → null (UI usa captcha).
 */
export async function trySilentHumanPassRenew(): Promise<string | null> {
  if (!silentHumanPassEnabled()) return null;
  const inst = await secureStorage.getInstallationMeta();
  if (!inst?.isPopT4) return null;

  try {
    const res = await apiRequest({
      method: 'POST',
      pathKind: 'humanPassRenew',
      body: JSON.stringify({ silent: true } satisfies HumanPassRenewRequest),
      withAuth: true,
      withDevicePass: true,
      maxRetries: 0,
      suppressUnauthorizedHandler: true,
    });
    if (!res.ok) return null;
    const humanPass = (res.body as Partial<HumanPassRenewResponse> | undefined)?.humanPass;
    if (typeof humanPass !== 'string' || !humanPass) return null;
    await secureStorage.setHumanPass(humanPass);
    return humanPass;
  } catch {
    return null;
  }
}

/** Renueva `x-cs` (humanPass) con un captcha nuevo. Un 400 indica captcha incorrecto o caducado. */
export async function renewHumanPass(params: HumanPassRenewRequest): Promise<string> {
  if (params.silent) {
    const silent = await trySilentHumanPassRenew();
    if (silent) return silent;
  }
  const body: HumanPassRenewRequest = {
    svgCaptchaId: requireCaptchaKey(params.svgCaptchaId ?? ''),
    svgCaptchaAnswer: (params.svgCaptchaAnswer ?? '').trim(),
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
    email: params.email.trim().toLowerCase(),
    svgCaptchaId: requireCaptchaKey(params.svgCaptchaId),
    svgCaptchaAnswer: params.svgCaptchaAnswer.trim(),
    mobile: true,
  };
  // x-dp obligatorio en FINGERPRINT enforce: sin dp confiable el challenge humano
  // falla pero el servidor sigue respondiendo éxito genérico (anti-oráculo) → sin correo.
  return apiRequestJson<ForgotPasswordResponse>({
    method: 'POST',
    path: REST_ENDPOINTS.authForgotPassword.path,
    body: JSON.stringify(body),
    withAuth: false,
    withDevicePass: true,
  });
}

/** Validación de correo alineada con el handler de forgot-password (trim + formato simple). */
export function isValidRecoveryEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}

/** Restablece la contraseña con el token del correo (invalida sesiones vía authVersion). */
export async function resetPassword(params: ResetPasswordRequest): Promise<OkResponse> {
  const res = await apiRequestJson<OkResponse>({
    method: 'POST',
    path: REST_ENDPOINTS.authResetPassword.path,
    body: JSON.stringify({
      token: params.token.trim(),
      newPassword: params.newPassword,
    }),
    withAuth: false,
    withDevicePass: false,
  });
  // La contraseña anterior ya no sirve para relogin automático.
  await clearStoredCredentialsSafe();
  return res;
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

export interface ResendVerificationEmailResult {
  success: boolean;
  /** Mensaje del servidor (p. ej. cooldown de reenvío); nunca es un código técnico. */
  message: string | null;
}

/**
 * Normaliza la respuesta de `resendVerificationEmail`.
 * El payload real es `ResendVerificationEmailPayload!`: se acepta un booleano
 * (backend A) o un objeto con `ok`/`success` y `message` (backend B).
 */
export function normalizeResendVerification(raw: unknown): ResendVerificationEmailResult {
  if (raw == null) return { success: false, message: null };
  if (typeof raw === 'boolean') return { success: raw, message: null };
  if (typeof raw === 'object') {
    const o = raw as Record<string, unknown>;
    const message = typeof o.message === 'string' && o.message.trim() ? o.message.trim() : null;
    const success =
      typeof o.success === 'boolean' ? o.success : typeof o.ok === 'boolean' ? o.ok : true;
    return { success, message };
  }
  return { success: Boolean(raw), message: null };
}

function isGraphqlValidationError(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    (err.serverCode === 'GRAPHQL_VALIDATION_FAILED' ||
      /Cannot query field|must have a selection of subfields|Unknown argument/i.test(err.message))
  );
}

let resendPayloadFieldsLogged = false;

/** Solo dev: imprime los campos reales del payload para ajustar la query. */
async function logResendPayloadFieldsOnce(): Promise<void> {
  if (!__DEV__ || process.env.NODE_ENV === 'test' || resendPayloadFieldsLogged) return;
  resendPayloadFieldsLogged = true;
  try {
    const data = await graphqlRequest<{
      __type: { fields?: Array<{ name: string }> | null } | null;
    }>({
      query: `query ResendPayloadFields {
        __type(name: "ResendVerificationEmailPayload") { fields { name } }
      }`,
      operationName: 'ResendPayloadFields',
      withAuth: true,
    });
    diag('auth', 'ResendVerificationEmailPayload fields', {
      fields: data.__type?.fields?.map((f) => f.name) ?? null,
    });
  } catch {
    // Introspección deshabilitada: ignorar.
  }
}

/**
 * Reenvía el correo de verificación (requiere Bearer).
 * Devuelve `ResendVerificationEmailPayload!` (tipo objeto): sin selection set
 * GraphQL responde GRAPHQL_VALIDATION_FAILED. El schema real no tiene `success`
 * (error observado: `Cannot query field "success"`), así que pedimos `ok`/`message`
 * y caemos a `__typename` / mutación sin selection set si el schema cambia.
 */
export async function resendVerificationEmailDetailed(): Promise<ResendVerificationEmailResult> {
  try {
    const data = await graphqlRequest<{ resendVerificationEmail: unknown }>({
      query: `mutation ResendVerificationEmail {
        resendVerificationEmail { ok message }
      }`,
      operationName: 'ResendVerificationEmail',
      withAuth: true,
    });
    return normalizeResendVerification(data.resendVerificationEmail);
  } catch (err) {
    // El payload real puede no exponer `ok`/`message`. `__typename` siempre es
    // válido en un tipo objeto y confirma que el servidor ejecutó la mutación.
    if (!isGraphqlValidationError(err)) throw err;
    diag('auth', 'resendVerificationEmail selection fallback', diagErrorFields(err));
    void logResendPayloadFieldsOnce();
    try {
      const data = await graphqlRequest<{ resendVerificationEmail: unknown }>({
        query: `mutation ResendVerificationEmail {
          resendVerificationEmail { __typename }
        }`,
        operationName: 'ResendVerificationEmail',
        withAuth: true,
      });
      return normalizeResendVerification(data.resendVerificationEmail);
    } catch (err2) {
      // Si el payload fuese escalar (Boolean/JSON), el selection set sobra.
      if (!isGraphqlValidationError(err2)) throw err2;
      const data = await graphqlRequest<{ resendVerificationEmail: unknown }>({
        query: 'mutation ResendVerificationEmail { resendVerificationEmail }',
        operationName: 'ResendVerificationEmail',
        withAuth: true,
      });
      return normalizeResendVerification(data.resendVerificationEmail);
    }
  }
}

/** Compatibilidad: `true` solo si el servidor confirmó el envío. */
export async function resendVerificationEmail(): Promise<boolean> {
  return (await resendVerificationEmailDetailed()).success;
}

/** Evita pedir el correo en cada reentrada a la pantalla de verificación. */
const VERIFICATION_REQUEST_THROTTLE_MS = 5 * 60_000;
let lastVerificationRequestAt = 0;

/**
 * Pide el correo de verificación si hace falta (alta nueva o cuenta aún sin
 * verificar). Algunos despliegues no lo envían dentro de la mutación de
 * registro y el usuario se quedaba en la pantalla de verificación sin recibir
 * nada.
 *
 * Antes de reenviar consultamos `verificationEmailStatus` para no duplicar el
 * correo si el servidor ya lo envió (verificado o `canResend === false`).
 * Además hay un throttle local de 5 min. Es best-effort: un fallo aquí no debe
 * romper el alta ni la navegación.
 */
export async function requestVerificationEmailIfNeeded(): Promise<ResendVerificationEmailResult> {
  const now = Date.now();
  if (now - lastVerificationRequestAt < VERIFICATION_REQUEST_THROTTLE_MS) {
    return { success: true, message: null };
  }
  lastVerificationRequestAt = now;
  try {
    const status = await verificationEmailStatus();
    if (status.verified || status.canResend === false) {
      return { success: true, message: null };
    }
  } catch {
    // Estado no disponible: seguimos con el envío.
  }
  return resendVerificationEmailDetailed();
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

/** Notifica el logout al servidor (best effort) y borra JWT, x-cs, usuario y credenciales locales. */
export async function logout(): Promise<void> {
  await apiRequest({
    method: 'DELETE',
    path: REST_ENDPOINTS.authSessionDelete.path,
    withAuth: true,
    withDevicePass: false,
    maxRetries: 0,
    suppressUnauthorizedHandler: true,
  }).catch(() => undefined);
  await secureStorage.clearAuthSession();
  await clearStoredCredentialsSafe();
}

const ME_QUERY = `query Me {
  me { id email name role emailVerified isOAuthOnly isActive identityCard avatar }
}`;

/** `me` remoto (GraphQL). Actualiza caché local si hay usuario. */
export async function fetchMe(): Promise<User | null> {
  const data = await graphqlRequest<{ me: User | null }>({
    query: ME_QUERY,
    operationName: 'Me',
    withAuth: true,
  });
  const me = data.me ?? null;
  if (me) await secureStorage.setUserJson(me);
  return me;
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
  if (password.length < 8) return t('password_min_length');
  if (!/[A-Za-z]/.test(password)) return t('password_needs_letter');
  if (!/\d/.test(password)) return t('password_needs_digit');
  return null;
}
