# Plan de implementación — APK / cliente (attestation + device-pass)

**Fecha:** 2026-12-11  
**Repo:** `kmcero-app`  
**Alcance:** solo cliente — contrato register→renew congelado; obtención y envío de Key Attestation; pinning/ofuscación como complemento.  
**No incluye:** verifier server-side, emisión de `x-dp`, AppBuild admin, ni políticas de deny/allow.

**Documento de diseño / amenaza / ámbito Cuba (solo lectura):**  
[`2026-12-11-endurecimiento-apk-api-server-attestation.md`](./2026-12-11-endurecimiento-apk-api-server-attestation.md)

**Plan hermano (API debe aceptar primero):**  
[`2026-12-11-plan-implementacion-api-attestation.md`](./2026-12-11-plan-implementacion-api-attestation.md)

---

## Decisiones fijadas (no reabrir)

| Decisión | Implicación para este plan |
|----------|----------------------------|
| Ámbito Cuba: sin VPN; clientes mayormente desde Cuba hacia API cubana | No depender de Play Integrity / App Check en el hot path del cliente |
| APK **no** revierte renew | El fallback register → `mode=renew` **se congela**; no pedir rollback del contrato |
| Control de confianza en servidor | El cliente **obtiene** cadena/nonce; **no** decide si es “íntegro” |
| Primario: Key Attestation + AppBuild + nonce + device-pass | Cambios mínimos: pedir attestation en Keystore y adjuntar cadena al POST |

Para amenaza, por qué no confiar en el binario, y residual: ver plan grande §§A, B, G.

---

## Qué NO decide el cliente

El APK **nunca** debe:

1. Autorizarse a sí mismo tras “ver” un veredicto local (Integrity, root check, etc.).
2. Emitir, inventar o alargar `x-dp`.
3. Tratar pinning u ofuscación como prueba de identidad ante la API.
4. Degradar a `app-hmac` / web attest en builds oficiales de producción para “hacer pasar” captcha.
5. Usar `rotate` como sustituto de renew cuando el dp está muerto y el `jkt` es el mismo.

La API decide deny/allow y emite `x-dp`. El cliente solo produce pruebas y persiste la respuesta.

---

## Fuera de alcance de este plan (lado API)

- Register idempotente / aceptar `mode=renew` (Fase 0 API).
- Verifier Key Attestation, raíces embebidas, status list cache.
- Políticas `APP_KEY_ATTESTATION_POLICY`, shadow→enforce.
- Rate-limit server, revocación, emisión de JWT `t=4`.

Esas piezas viven en el plan API y en el plan grande §F.

---

## Dependencias: qué debe aceptar la API primero

| Orden | Dependencia API | Impacto en APK |
|-------|-----------------|----------------|
| 1 | **Fase 0 API** (register idempotente y/o `mode=renew` sin `x-dp`) | **Bloqueante para estabilidad actual.** Sin esto, no hace falta rebuild; la APK en campo ya habla el contrato. |
| 2 | API acepta / ignora en shadow el campo de cadena (`attestationChain` / `platformAttestation`) | Permite desplegar cliente que envía cadena sin cortar flota |
| 3 | API en enforce Key Attestation | Cliente **debe** enviar cadena válida; sin ella, enroll/renew fallan |

**Regla:** no exigir rebuild de seguridad de plataforma **antes** de que Fase 0 API esté desplegada y verificada con la APK actual.

---

## Contrato actual register→renew (congelado)

**Archivo:** `src/api/attest.ts` (`useAppKey`).

### Comportamiento congelado (no revertir)

1. `ensureSigningKey()` → mismo `jkt` si el alias Keystore no cambió.
2. Si `installationMeta.jkt` == jkt actual → `canRenew = true`.
3. `signAndPost('register', …)` con challenge del GET inicial.
4. Si error 400/404 opaco (`BAD_REQUEST_EMPTY` / `NOT_FOUND_EMPTY`) **y** `canRenew`:
   - GET challenge fresco → `signAndPost('renew', …)`.
5. Mismo shape de payload en ambos modos: `mode`, `nonce`, `packageId`, `certSha256`, `versionCode`, `channel`, `publicKeySpki`, `jkt`, `registrationSignature`, `bootstrap`.
6. **No** adjunta `x-dp` en ese POST (dp ya caducó).
7. Persiste `dp` + meta (`installationId` / `keyId` / `buildId` / `jkt`).
8. Alert: `httpStep` → `http=renew` cuando falla el segundo POST.

### Qué espera de la API (sin cambiar cliente en Fase 0)

| Modo | Expectativa |
|------|-------------|
| `register` + jkt nuevo | `dp` + refs |
| `register` + jkt ya ACTIVE | Reemitir `dp` (idempotente) **o** 400 que dispare fallback renew |
| `renew` sin `x-dp` + jkt conocido ACTIVE | Reemitir `dp` |
| Deny legítimo | 400 opaco; no exponer reasons en UI |

Detalle y semántica completa: plan grande §F0.4; implementación servidor: plan API Fase 0.

### Checklist Fase 0 cliente (solo verificación; sin cambios de contrato)

- [x] Confirmar que el binario en campo mantiene register→renew (no distribuir APK “sin renew”).
  - **Verificado 2026-12-11 en código:** `src/api/attest.ts` — `canRenew` + fallback `register` → challenge fresco → `mode=renew` ante 400/404 opaco; sin `x-dp` en ese POST; sin rotate / app-hmac como parche. Contrato congelado; no revertir.
- [ ] Tras deploy API Fase 0: probar TTL / refresh; captcha OK; Alert `http=renew` no aparece en renovación normal.
  - **Estado:** pendiente de deploy/verificación en API (plan hermano Fase 0). Cliente no cambia contrato mientras tanto.
- [x] No abrir PR que revierta el fallback “para adaptar el cliente a la API”.
- [x] No cambiar a rotate / app-hmac como parche.

### Criterio de éxito Fase 0 (APK)

Con la **misma** APK y API Fase 0 desplegada:

1. Tras TTL, se obtiene `x-dp` nuevo sin Alert de renovación fallida. *(pendiente deploy API)*
2. El contrato register→renew permanece intacto en código. *(OK en repo 2026-12-11)*

---

## Fase 1 — Cambios mínimos: Key Attestation en cliente

**Objetivo:** producir y enviar la cadena que el servidor verifica. La decisión sigue 100 % en API.

**Prerrequisito:** Fase 0 API estable. Coordinar shadow en API antes de enforce.

### F1.1 Checklist de implementación

- [x] Al crear/asegurar la clave en Android Keystore, pedir **attestation** con `attestationChallenge` = nonce del challenge del servidor (o bytes derivados canónicos acordados con API).
  - `KmceroKeystoreModule.ensureSigningKey(attestationChallenge)`; UTF-8 del nonce. Claves sin cadena hardware se migran (nuevo jkt → register).
- [x] Obtener la **cadena X.509** (certificados) asociada a esa clave.
  - `getAttestationChain()` → base64url(DER) hoja→….
- [x] Incluir la cadena en el POST app-key (`attestationChain` y/o `platformAttestation` según contrato que fije la API; alinear nombres con backend).
  - Ambos: `attestationChain` + `platformAttestation: { type: 'key-attestation', chain }` (API ya lee `attestationChain`).
- [x] Reusar el mismo mecanismo en `register` y `renew` (ambos con challenge fresco).
- [x] Mantener payload actual (tupla build, SPKI, jkt, firmas, bootstrap); la cadena es **aditiva**.
- [x] Persistir `dp` solo si la API responde OK; no inventar assurance local.
- [x] Manejo de error: si el dispositivo no puede emitir attestation hardware, fallar de forma clara / reportable; **no** fingir cadena ni bajar a web attest en prod oficial.
- [x] **No** interpretar ni cachear “veredicto de integridad” como autorización.
  - Nota: re-attest con nonce fresco en **cada** renew (sin reusar challenge del cert de creación) queda para **Fase 2** — Android no re-atesta la misma clave; hoy se reusa la cadena hardware de la clave y se envía en ambos modos.

### F1.2 Qué no incluir en Fase 1 cliente

- [x] Play Integrity token en hot path Cuba. *(confirmado: no añadido; `getPlatformAttestationToken` sigue opcional/no hot path)*
- [x] Firebase App Check como gate. *(confirmado: no añadido)*
- [x] Lógica de “si Integrity OK, entonces llamar API sin cadena”. *(confirmado: no añadido)*
- [x] Cambios al orden register→renew. *(confirmado: fallback register→renew intacto)*

### Criterio de éxito Fase 1 (APK)

1. Enroll y renew envían cadena ligada al nonce del challenge.
2. Con API en shadow: telemetría server recibe cadenas; app sigue operable.
3. Con API en enforce: dispositivos TEE válidos completan captcha/attest; software-only sin cadena válida no obtiene `x-dp`.
4. El cliente no contiene rama que “apruebe” acceso sin respuesta OK del servidor.

Flujo objetivo (referencia): plan grande §D.1–D.2.

---

## Fase 2 — Alineación con binding renew (cliente)

Cuando la API endurezca renew (plan API Fase 2 / plan grande §F Fase 2):

- [ ] Asegurar challenge **nuevo** en cada renew (ya requerido).
- [ ] Asegurar que `attestationChallenge` del Keystore usa ese nonce fresco (re-attest, no reenviar cadena vieja de otro nonce).
- [ ] No reutilizar respuestas de attest cacheadas entre challenges.
- [ ] Confirmar que rotate sigue siendo camino aparte (clave nueva + `x-dp` vigente) y no se mezcla en UI/ops con renew.

### Criterio de éxito Fase 2 (APK)

1. Cada renew envía prueba atada al challenge actual.
2. No hay reuso de cadena de un nonce anterior en el cliente.

---

## Fase 3 — Pinning + ofuscación (complemento; no control de acceso)

**Solo después** de verifier server-side en camino (plan grande §F Fase 3, §C.4–C.5).

- [ ] Certificate pinning hacia hosts de la API (Network Security Config u equivalente Expo/RN).
- [ ] R8/ProGuard / ofuscación de capas de attest.
- [ ] Checks runtime (MASVS-R) como coste de ataque, no como gate de API.
- [ ] Documentar: si se quita el pin vía RE/repackage, el servidor **sigue** exigiendo Key Attestation.

### Criterio de éxito Fase 3

1. Pinning activo en builds de producción sin romper conectividad legítima a la API cubana.
2. Ofuscación no rompe el flujo attest.
3. Ningún comentario/docs del equipo trata Fase 3 como sustituto de Fase 1 server.

---

## Referencias de código (cliente)

| Pieza | Ruta en `kmcero-app` |
|-------|----------------------|
| Attest / fallback register→renew / Alert `httpStep` | `src/api/attest.ts` |

Rutas API relacionadas (solo lectura / coordinación): ver plan API y plan grande §Referencias de código.

---

## Orden de trabajo sugerido (solo APK)

| Orden | Trabajo | Bloqueado por |
|-------|---------|---------------|
| 0 | Verificar contrato congelado + validar renew tras API Fase 0 | Deploy API Fase 0 |
| 1 | Enviar `attestationChain` / challenge en Keystore | API shadow lista para campo |
| 2 | Re-attest en cada renew con nonce fresco | API Fase 2 si aplica |
| 3 | Pinning + ofuscación | Verifier API en enforce (o al menos estable) |

---

## Ampliar contexto

Plan grande (diseño / amenaza / ámbito Cuba): [`2026-12-11-endurecimiento-apk-api-server-attestation.md`](./2026-12-11-endurecimiento-apk-api-server-attestation.md).  
Plan hermano API: [`2026-12-11-plan-implementacion-api-attestation.md`](./2026-12-11-plan-implementacion-api-attestation.md).

| Tema | Dónde en el plan grande |
|------|-------------------------|
| Ámbito Cuba | §Ámbito de despliegue |
| Por qué no confiar en el APK | §A, §B |
| Arquitectura server-first | §C |
| Flujo APK→API | §D |
| Contrato congelado y cronología renew | §F0 |
| Pinning / ofuscación | §C.4, §C.5, §F Fase 3 |
| Residual (root, sin TEE, web paralela) | §G |
| Orden repos | §H |

Ubicación en este repo (`kmcero-app`): `docs/justificaciones/`.  
Espejo en `tienda-virutal`: `docs/security/2026-12/11/`.

---

*Plan de ejecución APK. No modifica el plan grande. Sin secretos ni valores de `.env`.*
