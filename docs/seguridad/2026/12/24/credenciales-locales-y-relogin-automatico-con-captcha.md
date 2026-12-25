# Credenciales locales y relogin automático con captcha al caducar la sesión

Fecha: 2026-12-24 · Rama: `dev_zurita` · App: 1.2.0 (sin cambios en `app.json`/`eas.json`/`.env`)
Repos: solo `kmcero-app` (sin cambios de backend)

## Problema

El JWT oficial vive 24 h y el backend no emite refresh token ni
`POST /api/auth/refresh`. Cuando la sesión caduca (arranque en frío, un 401 en
caliente o la app que vuelve a primer plano), el flujo actual manda al login y
obliga a escribir correo y contraseña otra vez. En la versión anterior se
descartó guardar la contraseña; ahora es un requisito explícito: la sesión debe
recuperarse pidiendo **solo el captcha** y rehaciendo el login automáticamente.

## Plan

1. **Credenciales en SecureStore (Keystore/Keychain)** (`src/security/secureStorage.ts`)
   - Nueva clave `kmcero.auth.credentials` con JSON `{ email, password }`.
   - API `getStoredCredentials`, `setStoredCredentials`, `clearStoredCredentials`.
   - `clearAuthSession()` sigue limpiando JWT, refresh token, humanPass, caché de
     usuario y pagos inciertos, pero **conserva** las credenciales guardadas para
     poder rehacer login tras caducidad.
   - `clearAll()` las borra y se limpian explícitamente al cerrar sesión
     voluntariamente, aplicar un ban, recibir credenciales inválidas, resetear o
     cambiar la contraseña y al iniciar sesión con Google.

2. **Persistencia desde la capa API** (`src/api/auth.ts`)
   - `login()`/`register()` con contraseña guardan `{ email, password }` tras
     persistir la sesión.
   - `googleAuth()` limpia credenciales guardadas (no hay contraseña local).
   - `login()` ante `UNAUTHENTICATED` limpia las credenciales guardadas para no
     reintentar en bucle con una contraseña ya inválida.
   - `resetPassword()` exitoso limpia credenciales; `changePassword()`
     (`src/api/profile.ts`) también.
   - Nueva operación `reloginWithStoredCredentials({ svgCaptchaId,
     svgCaptchaAnswer })` que lee las credenciales guardadas, llama al login
     oficial (`login()`), propaga errores de captcha (para regenerar SVG) y limpia
     las credenciales si el servidor las rechaza.

3. **Flujo en `AuthContext`** (`src/auth/AuthContext.tsx`)
   - Helper de recuperación usado por los tres disparadores de caducidad:
     arranque en frío con JWT expirado sin refresh, handler de 401/GraphQL
     `UNAUTHENTICATED` y vuelta a primer plano (`AppState` `active`).
   - Si hay credenciales guardadas: se limpia la sesión local (conservando
     credenciales), se cierra SSE, se invalidan queries del usuario y se abre el
     modal de relogin (`reloginEmail`).
   - Si no hay credenciales: se mantiene el fallback actual al login con aviso
     `session_expired` y correo precargado, sin navegar a `unauthorized`.
   - `reloginWithCaptcha`: pide solo `svgCaptchaId` + `svgCaptchaAnswer`, rehace
     el login con las credenciales guardadas, aplica la sesión
     (`afterAuthSuccess`), invalida queries y cierra el modal. Si el captcha es
     incorrecto se relanza para que el modal recargue el SVG; si el ban llega,
     se aplica `applyBan`; si las credenciales ya no valen, se limpian y se cae
     al login con aviso.
   - Cancelar el modal de relogin cierra la recuperación automática y lleva al
     login manual con el correo precargado y el aviso de sesión caducada.

4. **Modal de relogin en la raíz** (`App.tsx` + `src/components/auth/SessionReloginModal.tsx`)
   - Se monta una sola vez sobre la navegación y reutiliza `CaptchaVerifyModal`
     (mismo comportamiento de recarga de SVG y errores), con textos propios de
     sesión caducada.
   - Mientras el modal está visible, el fondo de la ruta actual no muestra el
     formulario de login para no duplicar la pantalla; el estado de sesión y el
     cierre del modal se aplican en el mismo lote para no dejar ver el login
     entre medio.
   - En el arranque en frío, si hay relogin pendiente, la ruta base es la tienda
     en vez de `login`; un deep link a recuperar contraseña o verificar correo
     no queda tapado por el relogin (se descarta el modal y sigue la pantalla
     del enlace).

5. **Tests y documentación**
   - Ajustar tests existentes de auth/navegación para cubrir el nuevo helper y el
     fallback; sin crear suites nuevas.
   - Actualizar `docs/feature/2026/12/18/sesion-caducada-directo-a-login.md`
     para dejar constancia de la nueva decisión (la contraseña sí se guarda en
     SecureStore/Keystore).

## Verificación

- Con credenciales guardadas, forzar JWT expirado en arranque en frío, 401 en
  caliente y vuelta a primer plano: aparece solo el modal de captcha; al escribir
  el captcha correcto vuelve la sesión sin escribir credenciales.
- Captcha incorrecto: el modal sigue abierto y regenera el SVG.
- Sin credenciales (p. ej. Google o instalación anterior): va al login con aviso
  y correo, nunca a «Sesión no válida».
- Logout voluntario, ban, reset/cambio de contraseña y credenciales inválidas
  borran las credenciales guardadas.
- `pnpm typecheck`, `pnpm test -- --ci` y `npx expo export --platform android`.

## Despliegue

Solo OTA de la app (`production-apk`). No requiere cambios ni redeploy del
backend.
