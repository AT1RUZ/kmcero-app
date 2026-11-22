# KM CERO — App oficial (Expo SDK 58)

Cliente móvil TypeScript con autenticación real (captcha SVG, Google OAuth, PoP/keystore, SecureStore), TLS pinning opcional y UI de tienda.

**Camino principal = producción** (`APP_ENV=production`): attest **app-key (t=4) + PoP**, secreto bootstrap HMAC en el módulo nativo (no en el bundle JS).

## Qué incluye (capítulo 02)

- Login / registro con captcha SVG (`react-native-svg`) + mutaciones opacas
- Google OAuth (`expo-auth-session` → `POST /api/auth/google`)
- Forgot / reset password, ban / registration / access-block status
- Verify email (GraphQL + deep link `kmcero://` / https)
- Sesión en `expo-secure-store` (JWT + humanPass); logout `DELETE /api/auth/session`
- Attest **app-key** + PoP (módulo nativo; no Expo Go); **app-hmac** solo fallback local/legacy
- TLS pinning Android vía config plugin (pins desde env; requiere EAS build)

## Cómo correr

```bash
cp .env.example .env
# Rellena solo variables públicas (API, Google, TLS…). Ver sección Despliegue.
# Expo Go local: APP_ENV=development y, si hace falta, EXPO_PUBLIC_DEV_* de emergencia
pnpm install   # o npm install
pnpm start
```

- **Expo Go:** solo UI / emergencia con `APP_ENV=development` + backend en modo legacy/`app-hmac`. **No** hay PoP nativo ni TLS pinning.
- **EAS production / development client:** obligatorio para PoP (`app-key` t=4), cert SHA-256 nativo y pinning.

```bash
pnpm typecheck
pnpm test
```

## Despliegue / EAS Secrets

### Por qué `EXPO_PUBLIC_*` es visible en el APK

Expo/Metro sustituye `process.env.EXPO_PUBLIC_*` en tiempo de bundling. Esas cadenas quedan **dentro del JavaScript** del binario: cualquiera puede extraerlas del APK/IPA. Por eso el HMAC de bootstrap **no** usa prefijo `EXPO_PUBLIC_` y **no** va en `.env` de producción.

### Qué va en `.env` vs EAS Secrets

| Variable | Dónde | Notas |
| --- | --- | --- |
| `APP_ENV` | `.env` local y/o `eas.json` → `env` del perfil | Default recomendado: `production`. Los perfiles EAS fijan `development` / `preview` / `production`. |
| `EXPO_PUBLIC_API_BASE_URL` | `.env` (y env de build si hace falta) | Pública. Va al bundle JS. |
| `EXPO_PUBLIC_POP_ORIGIN` | `.env` | Pública. Debe = `APP_POP_ORIGIN` del servidor. |
| `EXPO_PUBLIC_APP_PACKAGE_ID` | `.env` | Pública. p. ej. `cu.cupet.isp.kmcerocliente` |
| `EXPO_PUBLIC_APP_VERSION_NAME` / `_CODE` / `_CHANNEL` | `.env` | Públicas. Identidad de build / attest. |
| `EXPO_PUBLIC_OFFICIAL_UA_TOKEN` | `.env` | Pública. Subcadena UA oficial. |
| `EXPO_PUBLIC_GOOGLE_*_CLIENT_ID` | `.env` | Client IDs **públicos** de Google Cloud. |
| `EXPO_PUBLIC_ENABLE_TLS_PINNING` / `TLS_PINS` / `TLS_PIN_HOST` | `.env` | Públicas. Pinning Android nativo. |
| `KMCERO_BOOTSTRAP_HMAC` | **EAS Secrets** (no `.env` de prod) | Secreto. `build.gradle` / `withBootstrapHmac` → BuildConfig / Info.plist. Mismo valor que `OFFICIAL_APP_HMAC_CURRENT_KEY` del servidor. |
| `KMCERO_BOOTSTRAP_KID` | **EAS Secrets** (opcional) | Default nativo `legacy`. Debe estar en `hmacKids` del challenge. |
| `EXPO_PUBLIC_DEV_*` | Solo `.env` local con `APP_ENV=development` | Emergencia / Expo Go. **Bloqueados** si `APP_ENV=production`. |

### Cómo crear el secret en EAS

Desde la raíz del proyecto (logueado en la cuenta del proyecto):

```bash
npx eas-cli login
npx eas-cli secret:create --scope project --name KMCERO_BOOTSTRAP_HMAC --value "TU_VALOR_DEL_SERVIDOR" --type string
```

Opcional (kid; si no se define, el nativo usa `legacy`):

```bash
npx eas-cli secret:create --scope project --name KMCERO_BOOTSTRAP_KID --value "legacy" --type string
```

En la web: [expo.dev](https://expo.dev) → tu cuenta/org → proyecto **kmcero-app** → **Secrets**.

No inventes el valor: cópialo del backend (`OFFICIAL_APP_HMAC_CURRENT_KEY` / kid correspondiente). No uses prefijo `EXPO_PUBLIC_`.

### Cómo llega el secret al binario

1. En el build de EAS, el entorno tiene `KMCERO_BOOTSTRAP_HMAC` (y opcionalmente `KMCERO_BOOTSTRAP_KID`).
2. El plugin `plugins/withBootstrapHmac.js` (declarado en `app.json`) lo inyecta:
   - **Android:** también `modules/kmcero-keystore/android/build.gradle` lee `System.getenv("KMCERO_BOOTSTRAP_HMAC")` → `BuildConfig.KMCERO_BOOTSTRAP_HMAC`.
   - **iOS:** claves `KmceroBootstrapHmac` / `KmceroBootstrapKid` en Info.plist.
3. El MAC se calcula **en nativo** (`kmcero-keystore`); el JS no recibe el secreto.

Por eso hace falta **`eas build`** (o prebuild + build nativo). **Expo Go no inyecta** estos secrets al módulo nativo.

### Orden recomendado de despliegue

1. Copia `.env.example` → `.env` y rellena solo variables **públicas** (`APP_ENV=production`, API, Google, TLS…).
2. Crea EAS Secrets: `KMCERO_BOOTSTRAP_HMAC` (+ opcional `KMCERO_BOOTSTRAP_KID`).
3. En el backend: registra/actualiza **AppBuild** (package, versionName/versionCode, canal, pins/HMAC kids) alineado con las vars públicas y el kid.
4. Build:

```bash
npx eas-cli build -p android --profile preview      # APK interno; APP_ENV=preview
npx eas-cli build -p android --profile production # AAB; APP_ENV=production
# Opcional: development client
npx eas-cli build -p android --profile development
```

### Checklist post-build

- [ ] El APK/AAB se instaló fuera de Expo Go (dev client / preview / production).
- [ ] Login/registro llega al API correcto (`EXPO_PUBLIC_API_BASE_URL`).
- [ ] Attest app-key / PoP no falla por “falta KMCERO_BOOTSTRAP_HMAC” (secret inyectado).
- [ ] `KMCERO_BOOTSTRAP_KID` (o `legacy`) está en `hmacKids` del challenge del servidor.
- [ ] No hay `EXPO_PUBLIC_DEV_*` ni bypass en el build de producción (`APP_ENV=production`).
- [ ] Si TLS pinning está en `true`, los pins SPKI coinciden con el certificado actual (+ backup).

## Variables de entorno (referencia rápida)

Copia `.env.example` → `.env`. **No inventes secretos ni Client IDs.** Detalle de secretos: sección anterior.

### Google Client IDs

1. Google Cloud Console → APIs y servicios → Credenciales.
2. Crea OAuth Client **Web** (id_token) y, si aplica, **Android** / **iOS**.
3. Pégalos en `.env`. Sin ellos el botón Google muestra aviso y no inicia el flujo.

### TLS pinning

El pinning valida el hash **SPKI SHA-256** del certificado del host en la capa nativa Android (`network_security_config` vía `plugins/withSslPinning.js`).

- Flag **off** → la app arranca sin pinning (Expo Go / túneles).
- Flag **on** y **sin pins** → error claro al arrancar / en prebuild.
- Flag **on** con pins → hace falta **EAS build** (o `prebuild`); **no aplica en Expo Go**.

Obtener un pin (OpenSSL):

```bash
openssl s_client -connect www.kmcero.cu:443 -servername www.kmcero.cu </dev/null 2>/dev/null \
  | openssl x509 -pubkey -noout | openssl pkey -pubin -outform DER \
  | openssl dgst -sha256 -binary | openssl enc -base64
```

## Attest: app-key por defecto

| Situación | Modo |
| --- | --- |
| EAS build + nativo + challenge ≠ `legacy-app-hmac` | **app-key (t=4)** + PoP en cada request |
| Servidor anuncia `purpose=legacy-app-hmac` | app-hmac (t=3); MAC desde nativo si hay BuildConfig |
| Expo Go / sin módulo nativo | app-hmac solo si `APP_ENV≠production` + `EXPO_PUBLIC_DEV_*`; en prod error claro (“requiere EAS build”) |

## Cómo probar auth

1. Configura `.env` (prod: API + Google; `KMCERO_BOOTSTRAP_HMAC` solo en EAS Secrets). Local: `APP_ENV=development` + `EXPO_PUBLIC_DEV_*` si aplica.
2. Arranca contra un backend con meta/attest activos (`APP_INSTALLATION_MODE=shadow|enforce` para app-key).
3. **Login:** correo + contraseña + captcha SVG → shop (o verificar email si `emailVerified=false`).
4. **Captcha incorrecto / `CLIENT_OUT_OF_SYNC`:** la UI pide un captcha nuevo (no reintenta sola).
5. **Registro:** comprueba `registration-status`; misma captcha; política ≥8 + letra + dígito.
6. **Google:** botón en login/registro → id_token/`access_token` → `/api/auth/google`.
7. **Recuperar:** captcha + forgot-password; abre deep link / pega token en nueva contraseña.
8. **Verify email:** deep link `kmcero://verificar-email?token=…` o https `www.kmcero.cu/verificar-email?token=…`.
9. **Logout:** ShopHeader → Cerrar sesión → `DELETE /api/auth/session` + SecureStore.
10. **401:** interceptor consulta `ban-status` y navega a suspendida o unauthorized.

## Pendientes de seguridad

| Ítem | Estado |
| --- | --- |
| HMAC bootstrap visible en bundle vía `EXPO_PUBLIC_DEV_APP_HMAC` | **Resuelto** — en prod el secreto va a nativo (`KMCERO_BOOTSTRAP_HMAC` → BuildConfig/Info.plist); MAC en nativo; `EXPO_PUBLIC_DEV_*` deshabilitados si `APP_ENV=production` |
| certSha256 hardcodeado en JS en prod | **Resuelto** — `getSigningCertSha256Hex()` nativo (Android) |
| Bypass attest en prod | **Resuelto** — nunca se envía si `APP_ENV=production` |
| Camino por defecto app-hmac | **Resuelto** — default app-key + PoP cuando hay nativo |

## Limitaciones

| Capacidad | Expo Go | EAS dev/preview/prod |
| --- | --- | --- |
| Login/registro captcha + SecureStore | Solo si `APP_ENV≠production` + hmac/bypass | Sí |
| Google OAuth | Parcial (redirect) | Recomendado |
| PoP / app-key Keystore | No | Sí (`kmcero-keystore`) |
| TLS pinning nativo | No | Sí (flag + pins) |
| HMAC bootstrap sin filtrar a JS | No (usa DEV_* local) | Sí (BuildConfig / Info.plist) |

## Diseño

Paleta, tipografías (Exo + Molgan) y layout tomados del handoff visual; este trabajo cablea funcionalidad sin rediseñar.
