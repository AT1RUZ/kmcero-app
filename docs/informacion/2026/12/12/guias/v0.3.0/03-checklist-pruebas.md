# Checklist de pruebas — SSE + Expo Push / FCM

[Índice v0.3.0](README.md) · [Plan](../../../../../../feature/2026/12/12/guias/v0.3.0/00-plan-implementacion.md) · Matriz: [04-matriz-sse-vs-fcm.md](04-matriz-sse-vs-fcm.md)

Entorno: build APK/EAS con `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=true` **y** servidor con S2+S3 desplegados (salvo secciones marcadas “solo cliente”).

No pegar JWT, tokens Expo ni receipts en tickets.

---

## Preparación

- [ ] Buyer de prueba con sesión válida (email verificado según gates del entorno).
- [ ] Card Configuración visible (`Más` → Configuración).
- [ ] `GET /api/notifications/health` → `status: ok` (SSE gateway).
- [ ] Fila `DevicePushToken` tras login (ops / admin SQL) o card en estado «registrado».
- [ ] Forma de disparar evento: flujo real (pago / pedido) o `dispatchNotification` / script Redis **más** ruta Expo (no solo `PUBLISH` Redis si se prueba killed).

---

## A. Foreground (SSE — debe seguir igual)

- [ ] App abierta en primer plano, stream activo.
- [ ] Disparar notificación personal (`PAYMENT_RECEIVED` / `ORDER_UPDATED`).
- [ ] Banner local + badge inbox GraphQL.
- [ ] **No** doble banner absurdo (SSE local + remoto): aceptable uno; si hay dos, ajustar handler/server priority.
- [ ] Tap campana → inbox; mark-read.

**Esperado:** igual que v0.1.0 C3 / guía 10.

---

## B. Background breve (app no killed)

- [ ] Pasar app a segundo plano (home), sin force-stop.
- [ ] Disparar notificación personal en servidor (con despacho Expo activo).
- [ ] En dispositivo **con** GMS y red hacia Google/Expo: banner del SO.
- [ ] Tap → abre app en pedidos / producto / inbox según `data`.
- [ ] Volver sin tap: al reabrir, SSE `?since=` / inbox coherente (sin duplicar acks rotos).

**Nota:** en background corto el proceso JS puede seguir un instante; el criterio de éxito killed es la sección C.

---

## C. App cerrada / killed

- [ ] Force-stop / cerrar desde recientes.
- [ ] Disparar notificación personal (mismo tipo alto impacto).
- [ ] **Con** GMS + red OK: banner del SO sin abrir la app.
- [ ] Tap cold-start: navega vía `getLastNotificationResponseAsync` / pending route.
- [ ] **Sin** despacho Expo (flag servidor off): **no** llega banner → confirma que SSE solo no basta (regresión documentada v0.2.0).

---

## D. Sin Google Play Services (o FCM bloqueado)

- [ ] Dispositivo/ROM sin GMS, o FCM artificialmente bloqueado.
- [ ] Login: permiso + intento de token.
- [ ] Card Settings: puede mostrar Expo token / registro backend, o fallo device token — documentar lo observado.
- [ ] Foreground SSE: **sigue** mostrando locales.
- [ ] Killed: push remoto **puede fallar** — comportamiento esperado; no es bug de schema.
- [ ] Al reabrir: backlog SSE / GraphQL inbox recupera historial.

---

## E. VPN / red Cuba (documentación, no código)

- [ ] Misma prueba C con VPN que salga a Internet “completo” vs red que no alcanza `exp.host` / Google.
- [ ] Anotar: ¿el POST push-token al API KM CERO funciona? (suele sí, mismo origen).
- [ ] Anotar: ¿llega el push del SO? (depende de llegada a infraestructura Google/Expo).
- [ ] **No** exigir fix de código por bloqueo de red; mitigación ops: VPN usuario, o aceptar “solo foreground/SSE” en esos dispositivos.

---

## F. Seguridad / sesión

- [ ] Logout → DELETE push-token (o soft inactive); nuevo login otro usuario no recibe pushes del anterior en el mismo dispositivo tras re-registro.
- [ ] Request sin JWT a POST push-token → 401.
- [ ] Stream SSE de otro userId no recibe eventos ajenos (regresión).

---

## G. Card Configuración (único UI)

- [ ] Flag off: mensaje “desactivado en este build”.
- [ ] Flag on + 404 servidor: token local / no confirmado — app usable.
- [ ] Flag on + 200: “registrado … Expo Push → FCM”.
- [ ] Sin permiso: mensaje claro; resto de Configuración (OTA/tema) intacto.

---

## Registro de resultado (plantilla)

| Caso | Dispositivo | GMS | Red/VPN | Resultado | Notas |
| --- | --- | --- | --- | --- | --- |
| A Foreground | | | | PASS/FAIL | |
| B Background | | | | | |
| C Killed | | | | | |
| D Sin GMS | | | | | |
| E VPN/Cuba | | | | | |
| G Settings card | | | | | |
