# Checklist EAS production (nombres de vars)

Antes del próximo `eas build` (`production` / `production-apk`), verifica que el **Dashboard → Environment variables → production** tenga las **mismas claves** que tu `.env` local de prod (valores solo en dashboard/EAS Secrets; no en git).

## Deben coincidir con `.env` local (nombres)

- `APP_ENV` / `EXPO_PUBLIC_APP_ENV`
- `EXPO_PUBLIC_API_BASE_URL`
- `EXPO_PUBLIC_POP_ORIGIN`
- `EXPO_PUBLIC_APP_PACKAGE_ID`
- `EXPO_PUBLIC_APP_CHANNEL`
- `EXPO_PUBLIC_OFFICIAL_UA_TOKEN`
- `EXPO_PUBLIC_ENABLE_TLS_PINNING`
- `EXPO_PUBLIC_TLS_PIN_HOST`
- `EXPO_PUBLIC_TLS_PINS`
- `EXPO_PUBLIC_TLS_PIN_EXPIRATION`
- `EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY` ← meta/captcha; vacío o distinta al backend → fallo de captcha
- `EXPO_PUBLIC_OPAQUE_WRAP_SALT`
- `KMCERO_BOOTSTRAP_HMAC` (secreto de build; sin `EXPO_PUBLIC_`)
- `KMCERO_BOOTSTRAP_KID` (opcional)

Plantilla con placeholders: ver `.env2` en la raíz del repo.

## No copiar a production

`EXPO_PUBLIC_DEV_*`, bypass attest, tokens de despachador, `JWT_SECRET`, versionName/versionCode inventados.

## Tras el APK

1. Abrir Login → «Buscar actualizaciones OTA» (sin sesión) si hubo publish OTA.
2. Intentar login; si falla el captcha, el Alert debe mostrar `captcha_load_failed` **más** código `meta/…` o nombre de var (p. ej. `EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY`).
