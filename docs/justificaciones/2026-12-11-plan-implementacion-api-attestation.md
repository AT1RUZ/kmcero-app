# Plan de implementación — API / backend (attestation + device-pass)

**Fecha:** 2026-12-11  
**Repo:** `tienda-virutal`  
**Alcance:** solo servidor — reemisión de `x-dp`, verifier Key Attestation offline, nonce anti-replay, AppBuild, emisión de device-pass.  
**No incluye:** cambios en APK, pinning, ofuscación, ni interpretación de veredictos en cliente.

**Documento de diseño / amenaza / ámbito Cuba (solo lectura):**  
[`2026-12-11-endurecimiento-apk-api-server-attestation.md`](./2026-12-11-endurecimiento-apk-api-server-attestation.md)

---

## Decisiones fijadas (no reabrir)

| Decisión | Implicación para este plan |
|----------|----------------------------|
| Ámbito Cuba: sin VPN; API en servidor cubano; clientes mayormente locales | Hot path de enroll/renew **sin** llamadas obligatorias a Google / Play Integrity |
| APK **no** revierte renew | La API se adapta: register idempotente y/o `mode=renew` sin `x-dp` vigente |
| Control de confianza en servidor | Cliente solo produce cadena/nonce; el servidor decide deny/allow y emite `x-dp` |
| Primario: Key Attestation offline + AppBuild + nonce + device-pass | Play Integrity / App Check **no** en enforce ni en hot path |

Para modelo de amenaza, justificación Cuba offline vs online, y residual risk: ver plan grande §§Ámbito, A, C.1, G.

---

## Fuera de alcance de este plan (lado APK)

- Rebuild o cambio de contrato register→renew en `kmcero-app`.
- Pedir al cliente “confiar en sí mismo” o interpretar Integrity.
- Certificate pinning, R8/ofuscación, anti-tamper (Fase 3 del plan grande; repo APK).
- Activar Play Integrity / Firebase App Check en enforce.

Contrato que la APK **ya** cumple y este plan debe satisfacer: ver plan grande §F0.4 y el plan hermano [`2026-12-11-plan-implementacion-apk-attestation.md`](./2026-12-11-plan-implementacion-apk-attestation.md).

---

## Qué NO espera la API del APK (más allá del contrato)

La API **no** asume:

1. Que el cliente haya “verificado” integridad localmente.
2. Que haya pinning TLS activo.
3. Que envíe Play Integrity token en el hot path Cuba.
4. Que use `rotate` para dp muerto + mismo `jkt`.
5. Que cambie el orden register → fallback renew.

La API **sí** exige (según fase):

| Fase | Contrato mínimo del cliente |
|------|-----------------------------|
| Fase 0 | Payload app-key actual (`mode`, `nonce`, tupla build, SPKI, `jkt`, firmas enroll+bootstrap); challenge fresco; **sin** `x-dp` en renew |
| Fase 1+ | Lo anterior **más** cadena Key Attestation ligada al nonce (`attestationChain` / `platformAttestation`) |

---

## Referencias de código (API)

| Pieza | Ruta en `tienda-virutal` |
|-------|--------------------------|
| Enroll / AppBuild / `installation_key_reused` | `lib/attestation/app-installation.ts` |
| Corte `mode≠register` → `attest_app_key_mode` | `lib/fingerprint/attest-handlers.ts` |
| Emisión device-pass / TTL | `lib/fingerprint/server.ts` |
| Stub Play Integrity | `lib/attestation/play-integrity.ts` |
| Dispatcher attest | `lib/attestation/index.ts` |
| Rotate (no cubre dp muerto) | `app/api/client/installations/rotate/route.ts` |
| PoP | `lib/attestation/request-pop.ts` |

---

## Fase 0 — Reemisión de device-pass (prioridad inmediata)

**Objetivo:** con la APK en campo sin rebuild, tras TTL el camino register→renew obtiene `x-dp` nuevo (`t=4`).

**Dependencias:** ninguna de Google. Solo backend.

### F0.1 Contrato que la API debe cumplir

| Modo | Comportamiento |
|------|----------------|
| `register` + `jkt` nuevo | Crear installation + key + emitir `dp` (como hoy) |
| `register` + `jkt` ACTIVE usable, firmas OK, AppBuild ACTIVE | **Idempotente:** reemitir `dp` (acción A); no `installation_key_reused` |
| `renew` + mismo `jkt` ACTIVE, firmas OK, AppBuild ACTIVE, **sin** `x-dp` | Aceptar y reemitir `dp` (acción B); no `attest_app_key_mode` |
| Firmas inválidas / build no ACTIVE / jkt desconocido (renew) / clave revocada | Deny 400 opaco; reasons claros en log |

Respuesta OK (ambos modos): `dp`, `installationId`, `keyId`, `buildId`, `jkt`, `assurance` (misma forma que register exitoso).

Canonical enroll: `KM-CERO-ENROLL/1` + `nonce`, `packageId`, `certSha256`, `versionCode`, `channel`, `jkt`.  
Bootstrap: HMAC sobre `KM-CERO-BOOTSTRAP/1` + kid + hash enroll + registrationSignature.  
Detalle sintomático / reasons: plan grande §F0.5.

### F0.2 Checklist de implementación — Acción A (register idempotente)

Archivo principal: `lib/attestation/app-installation.ts` (`registerAppInstallation`).

- [ ] Mantener orden: AppBuild → firmas enroll → bootstrap → consumir nonce (no reordenar a “emitir antes de validar”).
- [ ] Tras `findUnique` por `thumbprint = jkt`:
  - [ ] Si clave usable (ACTIVE / no revocada): **no** crear otra installation; llamar `issueAppDevicePass` con refs existentes; actualizar `lastUserAgent` / `lastIp` si aplica.
  - [ ] Si revocada / no usable: deny con reason en log.
  - [ ] Si no existe: crear como hoy.
- [ ] No devolver 400 por `installation_key_reused` en el caso ACTIVE usable.

### F0.3 Checklist de implementación — Acción B (`mode=renew`)

Archivos: `lib/fingerprint/attest-handlers.ts` + lógica compartida en `app-installation.ts`.

- [ ] Quitar / ampliar el corte `payload.mode !== 'register'`; aceptar `register` y `renew`.
- [ ] **No** exigir header `x-dp` ni PoP de device-pass en este POST.
- [ ] Reutilizar validaciones de enroll; resolver instalación por `jkt`.
- [ ] Si jkt desconocido → deny.
- [ ] Reemitir `dp` con los mismos campos que acción A.
- [ ] Consumir nonce como en enroll (el cliente pide challenge fresco antes de renew).

### F0.4 Tests de contrato (antes o junto al deploy)

- [ ] Register + jkt nuevo → 200 + `dp`.
- [ ] Register + jkt ACTIVE usable → 200 + `dp` (idempotente).
- [ ] Renew sin `x-dp` + jkt ACTIVE → 200 + `dp`.
- [ ] Renew + jkt desconocido → 400 opaco.
- [ ] Firma mala / AppBuild inactive → 400 opaco (register y renew).
- [ ] Clave revocada → deny.

### F0.5 Deploy y verificación operativa

- [ ] Desplegar API en servidor cubano.
- [ ] Verificar con **misma** APK en campo (sin rebuild): esperar > `DEVICE_PASS_TTL_SEC` o forzar refresh.
- [ ] Captcha / attest OK tras renovación.
- [ ] Logs: camino feliz **no** termina en `installation_key_reused` ni `attest_app_key_mode`.

### F0.6 Mitigación ops temporal (opcional, no sustituye A+B)

| Acción | Cuidado |
|--------|---------|
| Subir `DEVICE_PASS_TTL_SEC` solo durante ventana de deploy | Revertir tras fix; no como parche permanente |
| Limpieza puntual de `AppInstallationKey` (ops) | El Keystore del teléfono sigue con el mismo jkt; no masivo a ciegas |

### Criterio de éxito Fase 0

1. Primer enroll + AppBuild ACTIVE se mantiene.
2. Tras TTL, register y/o renew reemiten `x-dp` (`t=4`) sin 400 vacío.
3. Alert cliente `BAD_REQUEST_EMPTY` / `http=renew` deja de aparecer en renovación normal.
4. Logs sin deny terminal `attest_app_key_mode` / `installation_key_reused` en camino feliz.
5. Captcha SVG vuelve a cargar cuando depende de `x-dp` recién renovado.

### Fuera de alcance Fase 0

- Pedir cambios a la APK.
- Forzar `app-hmac` / web attest desde APK oficial.
- Apagar `APP_INSTALLATION_MODE` o tocar AppBuild ya ACTIVE alineado.
- Tratar rotate como solución a dp muerto + mismo jkt.
- Verifier Key Attestation (eso es Fase 1).

---

## Fase 1 — Verifier Key Attestation (servidor cubano, offline hot path)

**Objetivo:** cerrar el hueco “clon de protocolo con clave software + AppBuild imitado”. Emitir/renovar `x-dp` solo tras verify real de cadena.

**Diseño detallado:** plan grande §C.1, §C.1.1, §E.2.

### F1.1 Artefactos a implementar

- [ ] Módulo verifier (p. ej. bajo `lib/attestation/`) que:
  - [ ] Valide firmas de la cadena X.509 hoja → … → raíz.
  - [ ] Ancle en raíces Google Hardware Attestation **embebidas/versionadas** en repo o config del servidor.
  - [ ] Parseé extensión KeyDescription (ASN.1/CBOR).
  - [ ] Exija `attestationChallenge` == nonce (o bytes derivados canónicos).
  - [ ] Exija `attestationSecurityLevel` ∈ {TrustedEnvironment, StrongBox} según política.
  - [ ] Compruebe clave pública attestada == `publicKeySpki` / `jkt` del enroll.
  - [ ] Consulte status list **solo desde cache local** (nunca `fetch` síncrono a Google en hot path).
- [ ] Sustituir fail-closed vacío de `required-hardware` / “no verificado” por este verifier.
- [ ] Extender contrato: usar `attestationChain` / `platformAttestation` de forma real.
- [ ] Política: `APP_KEY_ATTESTATION_POLICY` en **shadow → enforce** gradual.
- [ ] Marcar assurance en BD con `verified: true` solo si verify OK; no tratar `{ supplied: true, verified: false }` como éxito.
- [ ] Aplicar la **misma barra** a `register` y `renew` (ambos modos).

### F1.2 Status list (cache, sin VPN en hot path)

- [ ] Snapshot embebido o cargado out-of-band al arranque.
- [ ] Job de refresh best-effort a `android.googleapis.com/attestation/status` **solo si** reachability **sin VPN**; respetar `Cache-Control`.
- [ ] Si no hay reachability: operar con snapshot; documentar residual (certs revocados post-snapshot no detectados).
- [ ] Hot path **nunca** bloquea esperando Google ni requiere VPN.

### F1.3 Play Integrity / App Check

- [ ] Mantener stub / flag **off**; **no** enforce.
- [ ] No bloquear enroll/renew por ausencia de Integrity.
- [ ] Reabrir solo como fase futura condicionada (plan grande §C.1.2).

### Criterio de éxito Fase 1

1. Enroll/renew con cadena hardware válida + AppBuild + firmas → `x-dp` con assurance elevada.
2. Cadena ausente / challenge mismatch / raíz no anclada / TEE no cumplido → deny (en enforce).
3. Clave software + AppBuild imitado **sin** attestation válida → deny.
4. Ninguna petición de enroll/renew hace llamada obligatoria a Google en el hot path.
5. Shadow primero: telemetría de would-deny sin cortar flota; luego enforce.

**Dependencia de cliente:** la APK debe enviar la cadena (plan APK Fase 1). La API puede desplegar verifier en shadow antes; enforce solo cuando el contrato de cadena esté en campo o haya política de excepción documentada.

---

## Fase 2 — Endurecer renew + binding (API)

- [ ] Cada renew exige challenge fresco + re-attestation (misma barra que enroll).
- [ ] Rate-limit / telemetría por `jkt`, `installationId`, IP.
- [ ] Revocación de installation/key → deny renew y PoP.
- [ ] No emitir `t=4` por caminos legacy (`app-hmac`) para builds oficiales.
- [ ] Documentar ops: rotate ≠ renew (rotate exige `x-dp` vigente + clave nueva).

### Criterio de éxito Fase 2

1. Replay de cadena/nonce gastado → deny.
2. Key revocada → no reemite `x-dp` ni acepta PoP.
3. Métricas/alerts útiles sin filtrar secretos.

---

## Checklist de validación server-side (implementable)

### Siempre (app-key / AppBuild) — §E.1 plan grande

- [ ] `packageId` coincide con AppBuild ACTIVE.
- [ ] `certSha256` 64 hex; coincide.
- [ ] `versionCode` entero positivo; coincide.
- [ ] `channel` (p. ej. `direct`); coincide.
- [ ] `jkt` = SHA-256(SPKI) base64url; coincide.
- [ ] Firma `registrationSignature` sobre canonical enroll + nonce.
- [ ] Nonce: formato OK, no expirado, no reusado; consumir **después** de validaciones criptográficas.
- [ ] Anti-replay: misma cadena+challenge no reaceptada tras consumo.
- [ ] Renew solo si clave usable (no revocada).

### Key Attestation (Fase 1+) — §E.2 plan grande

- [ ] Cadena presente; firmas válidas hasta raíz embebida.
- [ ] Status list cacheada (sin fetch hot-path).
- [ ] Primera extensión de attestation confiable.
- [ ] Challenge == nonce.
- [ ] TEE / StrongBox según política.
- [ ] SPKI attestada == enroll.
- [ ] Assurance `verified: true` solo si OK.

### Device-pass emitido

- [ ] Solo si checklist anterior OK (según fase).
- [ ] Claims: `t=4`, refs installation/key/build, exp corto.
- [ ] Renew no baja assurance sin nueva prueba de plataforma (Fase 1+).

### Challenge nonce (anti-replay)

- [ ] Emisión: aleatorio, TTL corto (orden de minutos), purpose enrollment/renew.
- [ ] Un solo uso: marcar consumido tras verify exitoso de firmas (+ attest en Fase 1).
- [ ] No reutilizar firmas de nonce gastado.
- [ ] Renew del cliente: exige challenge **fresco** (ya lo hace la APK).

---

## Orden de trabajo sugerido (solo API)

| Orden | Trabajo |
|-------|---------|
| 1 | Fase 0: tests contrato → A + B → deploy → verificar con APK en campo |
| 2 | Fase 1: verifier offline + status cache + shadow → enforce |
| 3 | Fase 2: binding renew, rate-limit, revocación |

Coordinación con APK (enviar cadena): **después** de Fase 0 estable; ver plan APK y plan grande §H orden 3.

---

## Ampliar contexto

Plan grande (diseño / amenaza / ámbito Cuba): [`2026-12-11-endurecimiento-apk-api-server-attestation.md`](./2026-12-11-endurecimiento-apk-api-server-attestation.md).  
Plan hermano APK: [`2026-12-11-plan-implementacion-apk-attestation.md`](./2026-12-11-plan-implementacion-apk-attestation.md).

| Tema | Dónde en el plan grande |
|------|-------------------------|
| Ámbito Cuba / sin VPN | §Ámbito de despliegue |
| Amenaza y meta | §A |
| Inventario flujo actual | §B |
| Arquitectura server-first | §C |
| Flujos register/renew | §D |
| Checklists E.* | §E |
| Cronología incidente renew | §F0.1–F0.5 |
| Residual risk | §G |
| Recomendación ejecutiva | §H |

Ubicación en este repo (`kmcero-app`): `docs/justificaciones/`.  
Copia canónica de ejecución API en `tienda-virutal`: `docs/security/2026-12/11/`.

---

*Plan de ejecución API. No modifica el plan grande. Sin secretos ni valores de `.env`.*
