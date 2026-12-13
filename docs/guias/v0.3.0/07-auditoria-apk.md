# Auditoría v0.3.0 de kmcero-app — 2026-12-13

Alcance: únicamente este repositorio. Se contrastaron README y las guías 00–06
con el código de `dev-zurita` (base `0ef6063` y cambios locales de esta revisión).
No se inspeccionó el servidor, las credenciales remotas de Expo/Firebase ni un
teléfono. «Implementado» significa presente en código, no entrega E2E demostrada.

**Resultado: v0.3.0 todavía no está completamente verificada.** El cliente tiene
el flujo principal, pero quedan defectos de notificaciones y validación operativa.

## Plan 00 y cliente 02

| Punto | Resultado | Evidencia |
| --- | --- | --- |
| P1–P4: Prisma, endpoints, envío Expo, secrets y Nginx | Fuera del alcance de esta APK; no verificados | Son responsabilidades de `tienda-virutal`. Las afirmaciones de las guías 05/06 no prueban el despliegue actual. |
| P5.1: POST del token | Implementado | `pushRegistration.ts`: `pushToken`, `provider: EXPO`, `platform`, `installationId` cuando está disponible; JWT y device-pass vía `apiRequest`. |
| P5.2: fail-soft y estado persistente | Implementado; ajustado en esta revisión | Memoria + SecureStore + suscripción. Se limpia la confirmación al iniciar un intento para no conservar «registrado» si falla. El estado no consulta una fila remota: representa el último intento local. |
| P5.3: evitar doble banner SSE/remoto | Incompleto | El listener recibido es no-op, pero `sseClient.ts` configura el handler global con `shouldShowBanner: true` para cualquier notificación. Puede mostrar tanto la remota como la local del mismo evento. Falta distinguir origen o deduplicar. |
| P5.4: pruebas cliente | Parcial | Hay tests de rutas, IDs de canales y estados de registro. No cubren entrega real, deduplicación, rotación de token o aislamiento entre usuarios. |
| P6: estado del registro visible | Restaurado en esta revisión | El merge `79d612c` había eliminado la card de `AccountSettingsPanel`. Ahora `UpdatesPanel` incluye `PushRegistrationStatus`: último resultado del registro remoto y disponibilidad del token nativo FCM/APNs; español e inglés. |
| P7: pruebas en dispositivos | No verificado | Checklist 03 sin resultados de dispositivos ni evidencia E2E en esta revisión. |

El registro nativo se guarda localmente; el backend recibe el token **Expo**.
Esto cumple el diseño v1. FCM Admin directo y POST de `provider: FCM` son opcionales
posteriores, no pendientes obligatorios de esta versión.

## Matriz 04: SSE, navegación y ciclo de sesión

- `AuthContext` inicia SSE, registro y handlers cuando hay sesión autenticada.
- Logout intenta DELETE del registro antes de cerrar la sesión del API.
- `notificationRoute.ts` acepta `orderId`, `orderNumber` y enlaces de producto/inbox;
  `App.tsx` suscribe y consume la ruta pendiente. Existe lectura de la última
  respuesta para apertura desde una notificación.
- SSE mantiene invalidaciones de queries, ack personal y cursor `since`, además
  de reconexión al volver a primer plano si no tiene XHR.
- **Defecto adicional:** `sseClient.ts` pone `channelId` dentro de `content` y usa
  `trigger: null`. Expo espera `{ channelId: 'kmcero-alerts' }` como trigger para
  entrega inmediata en ese canal. Crear el canal HIGH no garantiza que se use.
- El registro corre al autenticar y al solicitar permiso desde Configuración.
  No hay suscripción `addPushTokenListener` ni reintento específico de registro
  al recuperar red. Mejoras de robustez, no implementadas por esta auditoría.

Referencia del canal inmediato y del handler de presentación:
[Expo Notifications SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/notifications/).

## Configuración 05 y puesta en marcha 06

| Elemento | Resultado |
| --- | --- |
| Plugin `expo-notifications` | Presente, con icono y color en `app.json`. |
| `google-services.json` y `android.googleServicesFile` | Presentes desde `62245c8`; el package del JSON coincide con `cu.cupet.isp.kmcerocliente`. No se publican aquí sus valores. |
| Project ID de EAS y URL de updates | Configurados en `app.json`; los perfiles/canales existen en `eas.json`. |
| Flag `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER` | El código exige `true`. No está fijado en los perfiles de `eas.json` y no se encontró activado en el `.env` local revisado. Las variables remotas EAS y los APK ya construidos no se verificaron. |
| API FCM habilitada y credencial FCM V1 subida a EAS | No verificable desde estos archivos. |
| APK construido después de añadir Firebase | No verificado. Una actualización JS no demuestra que el binario incluya esa configuración nativa. |
| Migración, Nginx, flag servidor, salida a Expo y revocación de tokens | No verificados: requieren el servidor y/o pruebas autenticadas. |

Las guías 00/01/02 aún hablan de piezas propuestas que ya tienen implementación;
05/06 afirman que la card existe y que no hay google-services. Son estados
históricos contradictorios. Usar esta auditoría como estado de la APK, no marcar
los pasos operativos como hechos por la sola existencia del código.

## Checklist 03: corrección del criterio killed

Las guías 03/04/06 mezclan «proceso terminado/cerrar desde recientes» con
«forzar detención desde Ajustes». No son el mismo caso. En Android, después de
forzar la detención desde Ajustes hay que abrir manualmente la app para volver a
recibir notificaciones. La prueba de entrega con proceso terminado debe excluir
ese estado; probarlo por separado como limitación esperada.

Fuente: [Expo: estados de la app y notificaciones](https://docs.expo.dev/push-notifications/what-you-need-to-know/).

## Correcciones del merge incluidas en el trabajo local

- `shareOrder.ts` tenía 135 líneas obsoletas añadidas después de la implementación
  válida, con funciones/tipos duplicados y una llamada a `orderHasPickupPin`
  inexistente. Se eliminó ese bloque: el archivo coincide con el de `62245c8`.
- `AccountSettingsPanel.tsx` usaba `colors` antes de declarar `useTheme`. Se movió
  la declaración antes de construir los estilos.
- No se revirtió la rama ni se eliminaron las implementaciones SSE/push.

## Pendientes para declarar v0.3.0 completa

1. Corregir la política de presentación para evitar banners duplicados y el
   `channelId` de las notificaciones locales SSE.
2. Confirmar FCM V1/EAS, flag cliente del build, nuevo APK nativo y backend.
3. Ejecutar y registrar A–G de la guía 03, separando proceso terminado de
   forzar detención desde Ajustes; incluir logout/cambio de usuario y sin GMS.
4. Resolver los fallos de TypeScript y de la suite que impidan pasar los checks
   globales. Ninguna verificación estática sustituye el ensayo en dispositivo.

## Validación realizada en esta revisión

- 273 archivos de código analizados con Babel: sin errores de sintaxis.
- 6 suites seleccionadas, 81 tests aprobados: registro/estado push (incluye fallo
  después de un registro exitoso), rutas de notificaciones, IDs de canales,
  recibos/QR, API de pedidos e i18n.
- `git diff --check` y `check-forbidden-secrets`: correctos.
- `npm run typecheck`: sigue fallando en `auth.captcha.test.ts`,
  `AppConfirmDialog.tsx`, `ProductReviewsSection.tsx`, `shareOrder.test.ts`
  y `otaUpdates.ts`. Ya no reporta las funciones duplicadas de `shareOrder.ts`
  ni el uso de `colors` antes de su declaración.
- Dependencias Windows reparadas: se sustituyó la instalación que mezclaba
  enlaces WSL/Linux y junctions Windows por una instalación limpia con
  `nodeLinker: hoisted`. El lockfile no cambió. Jest incluye el módulo local
  `kmcero-keystore` entre las dependencias que transforma.
- `pnpm expo start --port 8099`: Metro arrancó con watcher normal y respondió
  `packager-status:running` en `/status`, sin reparse/EACCES. Se detuvo el
  servidor de prueba. Esto no equivale a compilar una APK ni a probar FCM.
