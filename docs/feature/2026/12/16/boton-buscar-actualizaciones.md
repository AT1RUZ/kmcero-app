# Botón «Buscar actualizaciones», canal OTA visible y registro push por defecto

Fecha: 2026-12-16 · Rama: `dev_zurita` · App: 1.2.0 (sin cambios en `app.json`/`eas.json`/`.env`)

Cambios de cliente que resuelven tres dudas de campo:

1. **Botón manual** en Actualizaciones para comprobar/descargar la OTA y refrescar la política del APK.
2. **Canal OTA visible** en el panel, para saber a qué canal publicar (`eas update`).
3. **Registro push activado por defecto**, que elimina el mensaje «Registro push desactivado en este build».
4. **Reintento de la OTA al iniciar sesión** cuando la comprobación falla por red.

---

## 1. Botón «Buscar actualizaciones»

Dónde: Ajustes → **Actualizaciones** (`UpdatesPanel`), también en la pantalla de force-update
(`ForceUpdateScreen` reutiliza el mismo panel con `showCompare={false}`).

| Pieza | Detalle |
| --- | --- |
| Componente | `src/components/account/UpdatesPanel.tsx` |
| Botón | `Button` `variant="outline"`, `testID="updates-ota-check"`, texto i18n `updates_ota_check` («Buscar actualizaciones») |
| Estado | `checking` (spinner + `disabled`) y guarda síncrona `checkInFlight` para que **dos pulsaciones en el mismo tick** no lancen dos comprobaciones |
| Flujo OTA | reutiliza `promptManualOtaUpdate()` (`src/lib/updates/promptManualOtaUpdate.ts`): `checkForUpdateAsync` → si hay update `fetchUpdateAsync` → toasts (`updates_ota_disabled` / `updates_ota_up_to_date` / `updates_ota_failed`) o diálogo «Reiniciar ahora» |
| Refresco APK | al terminar (haya o no update) se llama a `loadRemote()`, que vuelve a pedir `GET /api/app/version` y actualiza la comparación actual vs destino y `ApkReleasePanel` |

No cambia el comportamiento previo de force-update (`target` fijo) ni de `showCompare`.

## 2. OTA y APK son dos caminos distintos

| Tema | OTA (bundle JS/assets) | APK (binario nativo) |
| --- | --- | --- |
| Transporte | EAS Updates → `https://u.expo.dev/6d2a2721-0f5e-4e91-b6ed-a0f1da8cb06b` (`app.json` → `updates.url`) | Backend propio: `GET /api/app/version` (política) y descarga `https://www.kmcero.cu/api/app/download` (o `updateUrl`/`apkUrl` de la política) |
| Qué cambia | Código JS, textos i18n, estilos | Versión nativa: `versionName`/`versionCode`, permisos, módulos nativos |
| Requisito | mismo `runtimeVersion` que el binario instalado (`policy: appVersion` → hoy `1.2.0`) **y** mismo canal | `versionCode` de la política mayor que `APP_VERSION_CODE` del build instalado |
| Efecto en la UI | Se descarga y, con confirmación, se reinicia la app | Aparece la comparación con versión nueva + `ApkReleasePanel` (descarga in-app con pausa/reanudación) |

Consecuencias prácticas:

- Publicar una OTA **no** cambia `versionCode` ni el comparador del APK.
- Subir `version` en `app.json` (nuevo binario) **rompe** la OTA anterior: el update publicado para `1.2.0` no se ofrece a un binario `1.3.0`.
- El botón cubre las dos cosas: comprueba la OTA y, al terminar, refresca la política del APK.

## 3. Canal OTA visible

Si `Updates.isEnabled` y `Updates.channel` tienen valor, debajo del botón aparece una línea muda
(`testID="updates-ota-channel"`) con el formato:

```
OTA: production · 1a2b3c4d…
```

- `production` es el canal que el binario está escuchando.
- `1a2b3c4d…` son los 8 primeros caracteres del `updateId` en ejecución (útil para confirmar que un OTA se aplicó).

Canales definidos en `eas.json` (no se tocó):

| Canal | Build |
| --- | --- |
| `development` | development client |
| `preview` | APK interno de preview |
| `production` | app-bundle de producción |
| `production-apk` | APK de producción (extiende `production`) |

Diagnóstico:

- **La línea no aparece** → `Updates.isEnabled` es `false` (Expo Go) o `channel` es `null` (build local
  sin EAS, p. ej. `expo run:android`). Se puede pulsar el botón: saldrá «Las actualizaciones no están
  disponibles en esta instalación».
- **La línea muestra un canal inesperado** → el OTA se está publicando a otro canal. Publicar con
  `eas update --branch <canal>` usando **exactamente** el canal visible.
- **El canal es correcto pero siempre «Ya tienes la última versión»** → revisar `runtimeVersion`
  (debe coincidir con el binario; hoy `1.2.0` por `policy: appVersion`) y que el update esté publicado
  para ese canal.
- **Toast de error** → `applyAllPendingOtas` clasifica el fallo con `formatOtaError`
  (`[403]`, `[network]`, `[no-channel]`, `[disabled]`, `[unknown]`). `[403]` suele ser red/proxy del
  teléfono bloqueando `u.expo.dev`; `[network]` es falta de datos o timeout.

## 4. Registro push: causa del mensaje «Registro push desactivado en este build»

Antes, `pushRegisterEnabled()` (`src/lib/notifications/pushRegistration.ts`) solo devolvía `true` si
`EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER === 'true'`. Cualquier APK compilado sin esa variable (build
local, o un APK anterior a que `eas.json` la incluyera) quedaba con `backendRegisterEnabled: false`,
estado `flag_off` y el texto `account_push_flag_off` → **«Registro push remoto desactivado en este build.»**

Ahora el registro está **activado por defecto** y solo se apaga explícitamente:

| `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER` | Registro remoto |
| --- | --- |
| ausente / vacía | **activado** |
| `true` | activado |
| `false` | desactivado |
| `0` | desactivado |
| `off` | desactivado |

(La comparación ignora mayúsculas y espacios.)

Qué **no** cambia:

- Android sigue registrando token **FCM nativo** y iOS token **Expo** (`exp.host` bloqueado en Cuba).
- El `POST /api/notifications/push-token` sigue siendo PROPUESTA 05 §7.5: 404/red es **fail-soft**
  (`local_only`) y no rompe la app.
- El token nativo del teléfono se sigue leyendo siempre (también con el registro apagado) y se
  mantiene el `DELETE` al cerrar sesión.

Estados que puede mostrar el panel (`PushRegistrationStatus`):

| Estado | Significado |
| --- | --- |
| `registered` | El backend confirmó el token |
| `local_only` | Hay token local, el backend no confirmó (404/red) |
| `permission_denied` | El usuario no concedió notificaciones |
| `idle` | Sin token (p. ej. sin Google Play Services en el teléfono) |
| `flag_off` | Registro apagado explícitamente (`false`/`0`/`off`) |

Importante: el mensaje desaparece al instalar un APK construido con este cambio; un APK ya publicado
no cambia de comportamiento por sí solo.

## 5. Reintento de la OTA al iniciar sesión

`src/lib/updates/loginOta.ts` escribía la marca de sesión (`kmcero.ota.login`) **antes** de comprobar.
Si `applyAllPendingOtas` fallaba por red o timeout (6 s), la marca quedaba guardada y no se reintentaba
con la misma sesión.

Ahora:

- Se conserva la lectura de `previousRaw` y el early return `previousSession === session`.
- La marca **solo** se escribe si `result.applied` (`{ session, updateId: result.latestUpdateId }`).
- Si no se aplicó (red, timeout, cancelado o «ya al día»), no se escribe nada → el **próximo login
  vuelve a comprobar**.
- Se mantienen `AbortController`, el timeout de 6 s y `onBusy(false)` en `finally`.

## 6. Archivos modificados

| Archivo | Cambio |
| --- | --- |
| `src/components/account/UpdatesPanel.tsx` | Botón «Buscar actualizaciones», refresco de política APK y línea `OTA: <canal>` |
| `src/lib/notifications/pushRegistration.ts` | Registro push activado por defecto (`false`/`0`/`off` lo apagan) + comentarios |
| `src/lib/notifications/pushRegistration.test.ts` | El test de registro apagado fija `'false'` explícito |
| `src/api/endpoints.ts` | Comentario de `notificationsPushToken` acorde al nuevo default |
| `src/lib/updates/loginOta.ts` | Marca de sesión solo tras aplicar la OTA |
| `docs/feature/2026/12/16/boton-buscar-actualizaciones.md` | Este documento |

## 7. Validación automática

```
pnpm typecheck      # tsc --noEmit → sin errores
pnpm test -- --ci   # 70 suites / 469 tests en verde
```

## 8. Validación en dispositivo (checklist)

1. **Canal OTA**: instalar el APK de prueba → Ajustes → Actualizaciones. Debe verse
   `OTA: <canal>` (p. ej. `OTA: production-apk · …`). Anotar el canal.
2. **OTA**: publicar un cambio trivial con `eas update --branch <canal visible>` (mismo
   `runtimeVersion`, hoy `1.2.0`) → pulsar **Buscar actualizaciones** → toast «Hay una actualización
   lista…» y diálogo «Reiniciar ahora» → aceptar → la app reinicia y `updateId` de la línea cambia.
3. **Sin update**: pulsar el botón de nuevo → toast «Ya tienes la última versión.».
4. **Política APK**: cambiar `latestVersionCode`/`latestVersionName` en `GET /api/app/version` →
   pulsar el botón → la comparación «Actual/Última» se refresca y, si el código es mayor, aparece
   `ApkReleasePanel` con la descarga.
5. **Push**: instalar el APK nuevo e iniciar sesión → en Actualizaciones el estado ya no debe decir
   «Registro push remoto desactivado en este build». Esperado: `registered` o `local_only`
   (según el backend), con «Token del teléfono (FCM/APNs): disponible» cuando el teléfono tenga GMS.
6. **Reintento OTA al login**: iniciar sesión sin datos (o cortando la red a mitad) → cerrar sesión →
   volver a iniciar sesión **con red** → la OTA debe comprobarse y aplicarse si había una publicada
   (la marca `kmcero.ota.login` no se grabó en el intento fallido).
