# Sesión caducada: renovar en silencio o ir directo al login (sin pantalla de «Sesión no válida»)

> **Actualización 2026-12-24:** esta decisión se amplía en
> `docs/seguridad/2026/12/24/credenciales-locales-y-relogin-automatico-con-captcha.md`.
> La persona usuaria pidió explícitamente guardar sus credenciales localmente en
> SecureStore (Keystore/Keychain) para, al caducar la sesión, pedir **solo el
> captcha** y rehacer el login automáticamente sin volver a escribir correo y
> contraseña. Se descarta por tanto la frase de este documento que afirmaba que
> guardar la contraseña se descartaba por seguridad; el login con aviso queda
> como fallback cuando no hay credenciales guardadas (p. ej. cuentas Google).
> La pantalla `unauthorized` sigue sin ser destino de ningún flujo.

Fecha: 2026-12-18 · Rama: `dev_zurita` · App: 1.2.0 (sin cambios en `app.json`/`eas.json`/`.env`)

## Qué pasaba

El JWT que emite el backend vive **24 h** (`signAuthJwt`, `expiresIn: '24h'`,
`tienda-virutal/lib/auth-jwt.ts`). Si el comprador no abre la app en unos días:

1. La app arranca con el JWT guardado, pide `me` y el servidor responde
   `UNAUTHENTICATED` / 401.
2. El cliente ya intenta renovar antes de rendirse (`POST /api/auth/refresh`),
   pero el backend **no tiene ese endpoint** → no hay renovación posible.
3. Se limpia la sesión y App navega a la pantalla `unauthorized`
   («Sesión no válida» + «Vuelve a iniciar sesión para continuar.»): un callejón
   sin salida que además asusta.

## Qué cambia

Ahora, cuando la sesión caduca:

1. **Arranque en frío** (`AuthContext`, hidratación): si el JWT ya expiró según
   su `exp`, se intenta renovar en silencio (`tryRefreshJwt()`); si no se puede,
   se limpia la sesión y se va **directo al login** con un aviso amable y el
   correo de la sesión anterior precargado.
2. **401 en caliente** (`apiRequest` / `graphqlClient`): se mantiene el intento
   de refresh (y el reintento automático de la petición si algún día el backend
   expone `/api/auth/refresh`). Si no hay renovación, el handler de sesión
   caducada ya no navega a `unauthorized`: va **al login** con el mismo aviso.
3. **App viva en segundo plano durante días**: al volver a primer plano
   (`AppState` → `active`), si el JWT caducó se intenta renovar y, si no, se
   cierra la sesión limpiamente → login con aviso (mismo camino, sin esperar a
   que una petición dé 401).

El usuario ve en el login:

> **Tu sesión caducó. Inicia sesión de nuevo para continuar.**
> (correo ya escrito en el campo)

No hay pantalla intermedia ni cartel de error. La pantalla `UnauthorizedScreen`
sigue en el código (y su ruta) como salvaguarda, pero ningún flujo navega ya a
ella.

### ¿Se puede «volver a establecer la sesión» sin escribir la contraseña?

Hoy no, y no es algo que se arregle desde la app: el backend emite un JWT de
24 h sin refresh token ni endpoint de renovación. El cliente **ya llama** a
`POST /api/auth/refresh` antes de cerrar sesión, y lo seguirá haciendo; el día
que el backend lo implemente (con refresh token en login/registro), la sesión
se renovará sola y el login con aviso solo aparecerá si la renovación falla.

Desde el 2026-12-24, como alternativa al refresh del backend, la app guarda las
credenciales del login con contraseña en SecureStore (Keystore/Keychain) y, al
caducar la sesión, pide solo el captcha para rehacer el login automáticamente
(ver el documento de seguridad enlazado arriba).

## Archivos

| Archivo | Cambio |
| --- | --- |
| `src/auth/AuthContext.tsx` | Chequeo de JWT caducado en hidratación y al volver a primer plano; `expiredSessionEmail`; guarda el correo antes de limpiar la sesión en el 401 |
| `App.tsx` | `sessionEndReason === 'unauthorized'` → `login` con `{ notice: 'session_expired', email }`; pasa `params` a `LoginScreen` |
| `src/screens/LoginScreen.tsx` | Props `params`; correo precargado y aviso `login-session-expired` |
| `src/navigation/types.ts` | `ScreenParams.login` admite `{ notice?: 'session_expired'; email?: string }` |
| `src/i18n/es.ts` / `en.ts` | `login_session_expired_notice` |

## Validación automática

```
pnpm typecheck                        # 0 errores
pnpm test -- --ci                     # 70 suites / 470 tests en verde
npx expo export --platform android    # bundle OTA compila
```

## Validación en dispositivo (checklist)

1. Iniciar sesión y forzar el caso «días sin entrar»: cambiar la fecha del
   teléfono +2 días o esperar a que caduque el JWT.
2. Abrir la app **cerrada** (matar proceso antes): debe aterrizar en **Iniciar
   sesión** con el aviso «Tu sesión caducó…» y el correo precargado. No debe
   aparecer «Sesión no válida».
3. Con la app **en segundo plano** y el JWT caducado: volver a primer plano →
   mismo aterrizaje en login con aviso.
4. Escribir la contraseña y entrar: navegación normal a la tienda; el aviso
   desaparece.
5. Cerrar sesión voluntariamente: login normal, **sin** el aviso de caducidad.
6. Cuenta suspendida: sigue navegando a `cuentaSuspendida` igual que antes.

## OTA

Cambio solo de JS: `version`/`runtimeVersion` siguen en `1.2.0`, sin permisos
ni módulos nativos nuevos.

```bash
npx eas-cli update --branch production-apk \
  --message "Sesion caducada: login directo con aviso, sin pantalla de sesion invalida"
```

> **Pendiente de permisos:** la sesión EAS disponible (`at1ruz`) no tiene acceso
> al proyecto `6d2a2721-0f5e-4e91-b6ed-a0f1da8cb06b` (owner `ceaalmeida`):
> `eas update` responde `Entity Not Authorized`. Hay que publicarlo con la
> cuenta dueña o con un `EXPO_TOKEN` del owner. El cambio queda commiteado y
> pusheado en `dev_zurita`; el bundle OTA está validado con `expo export`.
