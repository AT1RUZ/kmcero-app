# Endurecimiento APK↔API: control server-side con atestación de plataforma

**Fecha:** 2026-12-11  
**Alcance:** diseño de seguridad para el canal APK oficial (`kmcero-app`, producción con `channel=direct`) frente a la API (`tienda-virutal`).  
**Audiencia:** cliente (requisitos de alcance del despliegue), backend, seguridad de producto y coordinación de app móvil.  
**Decisión de producto ya fijada (Fase 0):** la APK **no cambia** — el contrato register → fallback `mode=renew` se congela. La **API se adapta**: reemisión de device-pass vía `register` idempotente y/o aceptación de `mode=renew` sin `x-dp` vigente. Este documento incorpora ese trabajo inmediato y lo extiende hacia confianza de plataforma (Key Attestation offline).  
**Seguridad documental:** sin secretos, tokens, HMAC, pins privados ni valores de `.env`. Solo nombres de variables, códigos de reason internos y fingerprints públicos de firma cuando haga falta como ejemplo de forma.

**Planes de implementación (mismo día):**

| Documento | Repo / rol |
|-----------|------------|
| [`2026-12-11-plan-implementacion-api-attestation.md`](./2026-12-11-plan-implementacion-api-attestation.md) | `tienda-virutal` — Fase 0–2 servidor |
| [`2026-12-11-plan-implementacion-apk-attestation.md`](./2026-12-11-plan-implementacion-apk-attestation.md) | `kmcero-app` — contrato cliente + Key Attestation |

Copia canónica en `tienda-virutal`: `docs/security/2026-12/11/` (mismos nombres de archivo).

---

## Ámbito de despliegue / restricciones del cliente

Estas condiciones son **requisito de alcance** del despliegue (no un aviso legal). El diseño de endurecimiento APK↔API debe poder operar bajo ellas; cualquier dependencia que las contradiga queda fuera del camino primario o se marca como riesgo / fase futura condicionada.

| Condición | Implicación de diseño |
|-----------|------------------------|
| **Sin VPNs** | Ni el servidor de la API ni el diseño de confianza deben depender de VPN (hacia Google Cloud, Play, Firebase u otros) para el hot path de enroll / renew / emisión de `x-dp`. |
| **API en servidor cubano** | La verificación de atestación, AppBuild, nonce y device-pass se ejecuta en infraestructura alojada en Cuba. |
| **Clientes mayormente desde Cuba** | La mayoría de APKs se conectan desde Cuba hacia esa API; el camino primario no puede asumir reachability fiable del cliente ni del servidor hacia endpoints de Google en el momento de cada petición. |

**Camino primario obligatorio en este ámbito:** Android Key Attestation + AppBuild + nonce + device-pass, con verificación **entera en el servidor cubano**, sin llamadas obligatorias a APIs externas en el hot path de enroll/renew. Play Integrity, Firebase App Check y `decodeIntegrityToken` (Google) se tratan más abajo como **secundarios / probablemente frágiles o inviables** aquí, salvo prueba explícita de reachability **sin VPN**.

Detalle offline vs online de la cadena Key Attestation: §C.1.1.

---

## A. Premisa de amenaza

### Modelo asumido

El atacante tiene la APK (o un build equivalente), puede descompilarla, instrumentarla (Frida / hooking), repackagearla y firmarla con otro certificado, ejecutarla en emulador o dispositivo rooted, y extraer el protocolo completo: endpoints de meta/attest, forma del challenge, campos `packageId` / `certSha256` / `versionCode` / `channel`, uso de Keystore, bootstrap HMAC (kid + mac), emisión y uso de `x-dp`, PoP por petición, captcha y login.

En ese modelo:

| Qué se asume comprometido | Implicación |
|---------------------------|-------------|
| Binario APK + strings + ofuscación | El protocolo es público de facto |
| Secretos embebidos (HMAC de transporte, kids, salts) | Un clon puede reproducir bootstrap si el servidor solo exige “sé el secreto del binario” |
| Challenge / firma en cliente sin ancla de plataforma | Un cliente clon puede pedir nonce y firmar con una clave software inventada |
| Certificate pinning en el APK | Se salta al repackagear o al hookear el TrustManager |
| Ofuscación R8 / anti-tamper (MASVS-R) | Sube el coste; no impide clonación del protocolo |

### Qué no se puede confiar

1. **Secretos en el APK** como frontera de acceso.  
2. **Ofuscación sola** o “seguridad por oscuridad” del challenge.  
3. **Declaraciones del cliente** (`certSha256`, `packageId`, `versionCode`) sin prueba criptográfica de plataforma que el servidor pueda verificar de forma independiente.  
4. **Pinning TLS** como fuente de confianza de identidad de app: mitiga MITM pasivo, no autentica al cliente ante la API.

### Meta

El servidor solo acepta enroll / renew de device-pass (`t=4`) y, en consecuencia, peticiones de negocio que dependan de `x-dp` + PoP, cuando exista **prueba criptográfica verificada en backend** de:

1. **App genuina** (o al menos: clave de instalación ligada a un build allowlisted y a hardware/TEE), y  
2. **Dispositivo / clave no forjable en software puro** (en la medida que **Key Attestation** lo permita en infraestructura cubana; Play Integrity no es ancla primaria en este ámbito), y  
3. **Binding a un nonce de un solo uso** emitido por el servidor (anti-replay).

Un clon de protocolo sin TEE genuino no debe poder forjar esa prueba. El residual risk (root avanzado, spoofing de atestación, dispositivos sin hardware attestation, status list desactualizada si no hay refresh) se declara en §G; no se niega.

Marco de referencia (no sustituyen controles concretos): resiliencia móvil OWASP MASVS-R; gestión de seguridad de apps NIST SP 800-163 / ISO/IEC 27034. La defensa es en profundidad; ninguna capa sola basta.

---

## B. Qué ya tienen vs qué falta

### Inventario del flujo actual (anclado en código)

| Pieza | Dónde (referencia) | Rol hoy |
|-------|--------------------|---------|
| Challenge / nonce de enroll | API: consumo de nonce en enroll; APK: GET challenge antes de POST | Anti-replay básico del enroll |
| AppBuild ACTIVE | API: `lib/attestation/app-installation.ts` (`findUnique` por tupla) | Allowlist de builds oficiales: `(packageId, certSha256, versionCode, channel)` |
| app-key (`t=4`) | APK: `src/api/attest.ts` (`useAppKey`); API: handler app-key + `registerAppInstallation` | Identidad de instalación: clave P-256 en Android Keystore, SPKI + `jkt`, firma ECDSA del canonical enroll |
| Bootstrap HMAC | API: `verifyBootstrapHmac` / keyring | Prueba de que el binario conoce el material de bootstrap oficial |
| Device-pass `x-dp` | API: `issueAppDevicePass`; cliente lo guarda y lo envía | JWT de corta vida que clasifica al cliente como instalación app |
| PoP por petición | API: `lib/attestation/request-pop.ts` | Con `t=4` y modo instalación activo, firma por request con la clave enrollada |
| Renew de dp | APK: fallback register→`mode=renew` sin `x-dp` (`src/api/attest.ts`); API: hoy corta `mode≠register` (`attest_app_key_mode`) y `register` con jkt existente (`installation_key_reused`) | Continuidad tras TTL; **Fase 0** debe reemitir `x-dp` (acciones A/B) |
| Play Integrity | API: `lib/attestation/play-integrity.ts` **stub** (`play_integrity_not_implemented`) | Interfaz preparada; sin verificación real |
| Key Attestation | API: `APP_KEY_ATTESTATION_POLICY`; campo `attestationChain` aceptado pero **no verificado** | `optional` degrada a assurance `HMAC_BOOTSTRAP`; `required-hardware` falla cerrado (`hardware_attestation_not_verified`) sin verifier de cadena/status cache |

Canal de distribución productivamente relevante: **`channel=direct`** (sideload / distribución fuera de Play Store como camino principal de production-apk). Eso condiciona Play Integrity (§C.1). El **ámbito Cuba** (servidor cubano, sin VPN, clientes mayormente locales) condiciona además qué verificaciones online a Google son viables (§Ámbito de despliegue, §C.1.1–C.1.2).

### Qué mitiga hoy

1. **Identidad de build allowlisted:** sin fila AppBuild ACTIVE exacta, el enroll app-key se niega (`installation_build_not_active`).  
2. **PoP de instalación:** tras un enroll exitoso, el `jkt` queda en BD; las peticiones con `t=4` pueden exigir firma con esa clave (no basta copiar un `x-dp` ajeno si el PoP está en enforce).  
3. **Nonce de un solo uso** en enroll: reduce replay literal del mismo POST firmado.  
4. **Separación web vs APK:** el camino oficial no debe degradarse a `app-hmac` / web-attest solo para “hacer pasar” el captcha.

### Por qué RE + clon de protocolo aún puede atacar

Hoy el enroll fuerte se apoya en:

- Campos de build **declarados por el cliente** (cruzados con AppBuild, sí, pero el cliente elige qué declarar).  
- Una clave Keystore que **puede ser software** si no se verifica la cadena de Key Attestation.  
- Un bootstrap HMAC cuyo secreto **vive en (o se deriva del) binario**, reproducible tras RE.

Si el atacante clona el protocolo:

1. Genera (o reutiliza) un par P-256 en software.  
2. Declara `packageId` / `certSha256` / `versionCode` / `channel` iguales a un AppBuild ACTIVE (valores públicos del APK oficial o de la fila admin).  
3. Firma el canonical enroll y calcula el bootstrap HMAC con material extraído.  
4. Obtiene `x-dp` (`t=4`) y opera APIs de negocio como “instalación oficial”.

El AppBuild mitiga APKs con **otro** package/cert/versión no registrados; **no** mitiga un clon que **imita** exactamente la tupla allowlisted sin ancla de plataforma. El HMAC de bootstrap eleva el listón frente a scripts ingenuos; no resiste extracción del APK.

**Hueco central:** falta verificación server-side de **Key Attestation** (camino primario viable en Cuba) **antes** de emitir o renovar `x-dp`. El stub de Play Integrity y la política `required-hardware` sin verifier real lo confirman; Play Integrity no cierra ese hueco en este ámbito de red.

---

## C. Arquitectura propuesta (server-first)

Principio: el cliente **obtiene** tokens/cadenas de atestación; el servidor **decide**. Nada de “confiar en que el APK diga que es íntegro”.

### Capas y obligación

| Capa | Obligatoriedad | Quién decide |
|------|----------------|--------------|
| 1. Atestación de plataforma | **Obligatoria** para APK→API en enroll y renew de `t=4` (tras fase 1) | Servidor verifica; cliente solo produce el token/cadena |
| 2. Challenge-response + nonce TTL corto | **Obligatoria** | Servidor emite y consume |
| 3. Device-pass corta vida + renew con re-prueba | **Obligatoria** | Servidor emite solo tras verify |
| 4. Certificate pinning | Opcional / recomendada en cliente | Mitigación MITM; el servidor no depende de ella |
| 5. Ofuscación / anti-tamper (MASVS-R) | Opcional / defensa en profundidad | Coste de ataque; no control de acceso |
| 6. Autorización de negocio (login usuario) | Independiente | JWT de usuario / sesión ≠ device-pass |

### C.1 Atestación de plataforma (obligatoria para APK→API)

#### Contexto de distribución: `channel=direct`

Play Integrity distingue veredictos de **app recognition** (`PLAY_RECOGNIZED` vs `UNRECOGNIZED_VERSION`), **licensing** (`LICENSED` vs `UNLICENSED`) y **device integrity** (`MEETS_DEVICE_INTEGRITY`, etc.). Una instalación sideload / fuera de Play típicamente **no** obtiene `PLAY_RECOGNIZED` ni `LICENSED`. Además, en políticas recientes de señales opcionales, apps no licenciadas por Play reciben menos labels de integridad de dispositivo.

**Conclusión honesta:** para el canal `direct` actual, **no** se puede poner como gate único “solo aceptar `PLAY_RECOGNIZED` + `LICENSED`”. Eso bloquearía usuarios legítimos del APK de producción sideload.

#### Preferencia primaria para este producto: Android Key Attestation + AppBuild

Encaja con lo ya modelado (`attestationChain`, `APP_KEY_ATTESTATION_POLICY`, Keystore P-256, `jkt`) y con el **ámbito Cuba** (servidor local, sin VPN, sin APIs Google obligatorias en hot path):

1. En enroll/renew, el cliente genera (o reusa) la clave en Android Keystore pidiendo **attestation** con `attestationChallenge` = nonce (o derivado) emitido por el servidor.  
2. Envía la **cadena X.509** al servidor (además del payload app-key actual).  
3. El servidor cubano, **fuera del dispositivo** y **sin llamar a Google en cada request**:
   - Valida firmas de la cadena hasta raíces de atestación Google **embebidas / cacheadas** en el servidor (§C.1.1).  
   - Aplica status list de revocación **cacheada** (o acepta el gap documentado si el refresh no es alcanzable).  
   - Extrae la extensión de key attestation; exige `attestationChallenge` == nonce esperado.  
   - Exige nivel de seguridad `TrustedEnvironment` o `StrongBox` según política.  
   - Comprueba que la clave pública attestada coincide con `publicKeySpki` / `jkt`.  
   - Cruza `packageId` / `certSha256` / `versionCode` / `channel` con AppBuild ACTIVE (como hoy).  
4. Solo entonces emite `x-dp` (`t=4`) con assurance elevada (p. ej. hardware-backed).

Esto no requiere que la APK esté en Play Store. Sí requiere dispositivos con key attestation hardware-backed (Android 7+ en la práctica para cadenas con raíz Google; StrongBox donde exista).

#### C.1.1 Offline vs online: qué se puede verificar en Cuba sin VPN

Según la documentación oficial de Android Key Attestation ([security-key-attestation](https://developer.android.com/privacy-and-security/security-key-attestation)): el servidor de confianza valida la cadena X.509, ancla en raíces Google publicadas y comprueba revocación contra la status list en `https://android.googleapis.com/attestation/status`. El header `Cache-Control` de esa respuesta indica cada cuánto refrescar; **no** hace falta un request a Google por cada certificado si se cachea la lista.

| Parte de la verificación | ¿Hot path sin salida a Google? | Notas operativas (ámbito Cuba) |
|--------------------------|--------------------------------|--------------------------------|
| Firmas de la cadena hoja → … → raíz | **Sí (offline)** | Criptografía local en el servidor cubano. |
| Ancla en raíces Google Hardware Attestation | **Sí (offline)** | Embebidas / versionadas en el repo o en config del servidor (las raíces públicas están publicadas en la doc de Android; renovar cuando Google publique raíces nuevas, p. ej. la ECDSA efectiva 2026-02-01). |
| Extensión KeyDescription (challenge, TEE/StrongBox, SPKI) | **Sí (offline)** | ASN.1/CBOR local; binding al nonce del servidor. |
| Status list / “CRL” de attestation (`android.googleapis.com/attestation/status`) | **No en tiempo real obligatorio** | Ideal: job de refresh que descarga y cachea la JSON según `Cache-Control`, **sin VPN**, cuando haya reachability. Si desde el servidor cubano esa URL **no** es alcanzable sin VPN: operar con snapshot cacheado embebido/actualizado fuera de banda y **declarar el residual** (certs revocados tras el snapshot no se detectan hasta el próximo refresh). El hot path **nunca** debe bloquearse esperando Google ni depender de VPN. |
| Play Integrity `decodeIntegrityToken` / Firebase App Check | **No viable como primario** | Requieren llamada online a APIs Google desde el servidor (y a menudo Play services en el dispositivo). Ver §C.1.2. |

**Diseño viable:** el verifier de Fase 1 debe ser correcto **con raíces + status list locales**. El refresh de status list es mejora de defensa en profundidad, no un gate que asuma conectividad permanente a Google.

#### C.1.2 Play Integrity y Firebase App Check: riesgo / probablemente inviables en este ámbito

Mantener el stub `verifyPlayIntegrityAttestation` como código muerto o camino **explícitamente no enforce** hasta prueba de reachability:

| Escenario | Uso de Play Integrity / App Check |
|-----------|-----------------------------------|
| Ámbito Cuba actual (servidor cubano, sin VPN, canal `direct`) | **Riesgo alto / probablemente frágil o inviable.** `decodeIntegrityToken` y la verificación de App Check exigen salida del servidor hacia Google Cloud / Play Integrity API. Eso **no** es requisito de alcance y **no** debe estar en el hot path. No activar en enforce. |
| Distribución solo `direct` (hoy) | Aun con reachability, **no** como gate de `PLAY_RECOGNIZED` (sideload). |
| Fase futura condicionada | Solo si se demuestra reachability **sin VPN** desde el servidor cubano hacia las APIs de decode, y con política laxa como señal adicional — nunca como único gate. |
| Publicación futura en Play + servidor con salida fiable a Google | Gate fuerte posible entonces: `PLAY_RECOGNIZED` + device labels; AppBuild sigue como allowlist. Fuera del alcance operativo actual. |

El cliente **nunca** “interpreta” el veredicto para autorizarse a sí mismo. Firebase App Check: mismo problema de dependencia online a Google; **no** es requisito si Key Attestation + AppBuild cubren el camino primario. Evitar tres proveedores de atestación.

### C.2 Challenge-response atado a nonce de un solo uso

1. Cliente: `GET challenge` (purpose enrollment / renew).  
2. Servidor: nonce aleatorio, TTL corto (orden de minutos), almacenado hasta consumo.  
3. Cliente: incluye el nonce en:
   - Canonical enroll (como hoy), y  
   - `attestationChallenge` de Keystore (camino primario Cuba).  
4. Servidor cubano: verifica igualdad challenge↔attest de forma local; **después** consume nonce (orden actual de “validar firmas antes de consumir” se mantiene; no reutilizar firmas de nonce gastado).

### C.3 Device-pass de corta vida

- Emitir `x-dp` solo tras verify de plataforma + AppBuild + firmas enroll/bootstrap (bootstrap puede quedar como capa de transición; a largo plazo la atestación de plataforma pesa más que el secreto del binario).  
- TTL ya existente (`DEVICE_PASS_TTL_SEC`, tip. 600 s); no alargar como “solución de seguridad” (solo mitigación ops temporal en Fase 0).  
- **Renew / re-attest (contrato APK congelado):** el cliente intenta `mode=register` con el mismo `jkt`; si 400/404 opaco y conoce el jkt en meta, pide challenge fresco y POST `mode=renew` **sin** header `x-dp`. La API debe reemitir (register idempotente = acción A; aceptar renew = acción B). Detalle operativo completo: §F Fase 0.  
- Tras Fase 1, renew exige la **misma barra** de Key Attestation (challenge fresco + cadena) que el enroll.  
- Rotate (`POST …/installations/rotate`) exige `x-dp` vigente + **clave nueva**; **no** cubre “dp muerto + mismo jkt”. La APK no usa rotate en ese escenario.

### C.4 Certificate pinning (cliente)

Mitigación MITM frente a CA comprometidas o proxies locales. OWASP MASTG lo documenta como endurecimiento de red; un atacante con RE + repackage puede quitar pins. **El servidor no debe asumir que el canal está pinneado.**

### C.5 Ofuscación / anti-tamper (MASVS-R)

R8/ProGuard, checks de integridad runtime, detección de hooking: aumentan coste y retrasan clonaciones. **No** son condición de aceptación en API.

### C.6 Autorización de negocio vs autorización de cliente

| Concepto | Artefacto | Pregunta que responde |
|----------|-----------|------------------------|
| Autorización de **cliente** | `x-dp` + PoP + (futuro) platform attest | ¿Es una instalación/app/dispositivo aceptable? |
| Autorización de **negocio** | Login usuario (JWT / sesión / Google, etc.) | ¿Quién es el usuario y qué puede hacer? |

Ambas son necesarias en flujos sensibles (captcha → login → compra). Un `x-dp` válido **no** sustituye login; un usuario logueado **sin** cliente attestado no debe abrir el carril “app oficial” si la política de producto es app-only para ciertas acciones.

---

## D. Flujo paso a paso (APK → API) propuesto

### D.1 Primer enroll (register)

```
[APK]  GET challenge (purpose: installation-enrollment)
         ← nonce, TTL corto

[APK]  Keystore: ensure/create key con attestationChallenge = nonce
         → certificate chain (Key Attestation)
       (NO en hot path Cuba) Play Integrity / App Check — solo fase futura si reachability sin VPN

[APK]  POST app-key
         mode=register
         payload actual (packageId, certSha256, versionCode, channel,
                         publicKeySpki, jkt, registrationSignature, bootstrap)
         + platformAttestation { type: key-attestation, chain }

[API]  1. Validar campos + thumbprint jkt
       2. AppBuild ACTIVE exacto
       3. Verificar firma enroll ECDSA
       4. *** Verificar Key Attestation en servidor cubano (offline + status cache) ***
           - challenge/nonce match
           - raíces Google embebidas/cacheadas / status list local / TEE|StrongBox
           - clave attestada == SPKI/jkt
           - sin llamada obligatoria a Google en este paso
       5. Bootstrap HMAC (fase de transición; ver plan)
       6. Consumir nonce
       7. Crear AppInstallation + AppInstallationKey (assurance hardware)
       8. Emitir x-dp (t=4) + installationId/keyId/buildId/jkt

[APK]  Persistir dp + installationMeta
       → APIs de negocio con x-dp (+ PoP si enforce)
```

### D.2 Renew / re-attest (dp caducado o margen)

**Contrato APK actual (congelado; no pedir cambios):**

```
[APK]  TTL / margen (~120 s antes de exp) → necesita x-dp nuevo
       Keystore reusa alias → mismo jkt

[APK]  GET challenge → POST app-key mode=register
         (mismo shape: packageId, certSha256, versionCode, channel,
          publicKeySpki, jkt, registrationSignature, bootstrap)
         SIN x-dp

[API hoy]  jkt ya en AppInstallationKey → installation_key_reused → 400 opaco

[APK]  Si 400/404 opaco y canRenew (meta.jkt == jkt actual):
         GET challenge fresco → POST app-key mode=renew
         mismo payload shape; SIN x-dp
         Alert httpStep=renew → síntoma http=renew

[API hoy]  mode ≠ register → attest_app_key_mode → 400 opaco
```

**Comportamiento API objetivo (Fase 0; luego + platform attest en Fase 1):**

```
[API]  Validar AppBuild + firmas enroll/bootstrap + consumir nonce
       (+ Key Attestation offline tras Fase 1)
       register + jkt ACTIVE usable → reemitir dp (idempotente, acción A)
       renew  + jkt ACTIVE conocido  → reemitir dp (acción B; sin exigir x-dp)
       jkt desconocido / revocado / firma mala / build inactive / attest inválida
         → 400 opaco (reasons claros en log)
```

Respuesta de éxito (ambos modos): misma forma que register OK — `dp` (`t=4`), `installationId`, `keyId`, `buildId`, `jkt`, `assurance`. La APK **no** se revierte; el servidor se adapta y, al endurecer (Fase 1+), exige prueba de plataforma en **ambos** modos.

### D.3 Diagrama textual compacto

```
challenge(nonce) → key-attest(chain,nonce) → POST app-key(+attest)
       → server cubano verify offline (AppBuild + crypto + Key Attestation + status cache)
       → emit x-dp → business APIs (x-dp [+ PoP])
       → [TTL] → challenge → re-attest → renew/register → emit x-dp
```

---

## E. Qué validar exactamente en el servidor (checklist implementable)

### E.1 Siempre (app-key / AppBuild)

- [ ] `packageId` ∈ allowlist operativa y coincide con AppBuild.  
- [ ] `certSha256` formato 64 hex; coincide con fila ACTIVE.  
- [ ] `versionCode` entero positivo; coincide.  
- [ ] `channel` (p. ej. `direct`); coincide.  
- [ ] `jkt` = SHA-256(SPKI) en base64url; coincide con clave presentada.  
- [ ] Firma `registrationSignature` sobre canonical `KM-CERO-ENROLL/1` + nonce + tupla + jkt.  
- [ ] Nonce: formato, no expirado, no reusado; consumir tras validaciones criptográficas.  
- [ ] Anti-replay: mismo integrity token / misma cadena+challenge no reaceptados tras consumo.  
- [ ] Binding: installationId / keyId / jkt persistidos; renew solo si clave usable (no revocada).

### E.2 Key Attestation (camino primario `direct` / ámbito Cuba)

Verificación **local** en el servidor cubano (sin llamada obligatoria a Google por request):

- [ ] Cadena presente; firmas válidas hoja → … → raíz.  
- [ ] Raíz ∈ conjunto de raíces de hardware attestation publicadas por Google/Android **embebidas o cacheadas** en el servidor (actualizar cuando Google publique raíces nuevas).  
- [ ] Ningún cert de la cadena en estado revocado según **status list cacheada** (`android.googleapis.com/attestation/status` cuando el refresh sea alcanzable **sin VPN**; si no, snapshot embebido/out-of-band y residual documentado).  
- [ ] Extensión de attestation: usar la **primera** ocurrencia confiable en la cadena (no confiar extensiones añadidas después).  
- [ ] `attestationChallenge` == nonce (o bytes derivados canónicos del nonce).  
- [ ] `attestationSecurityLevel` ∈ {TrustedEnvironment, StrongBox} según política.  
- [ ] Clave pública de la hoja / key description == `publicKeySpki` del enroll.  
- [ ] (Opcional) restricciones de propósito de clave (sign only, no exportable) según KeyGenParameterSpec esperado.  
- [ ] Marcar assurance en BD (`verified: true`); no persistir solo `{ supplied: true, verified: false }` como éxito.  
- [ ] El hot path de enroll/renew **no** hace `fetch` síncrono a Google ni requiere VPN.

### E.3 Play Integrity / App Check (no primario en ámbito Cuba)

**No enforce** mientras el servidor dependa de salida a Google sin VPN demostrada. Checklist solo para una fase futura condicionada:

- [ ] Reachability **sin VPN** desde el servidor cubano a Play Integrity / Firebase verificada y monitoreada.  
- [ ] Tras `decodeIntegrityToken` en Google (si aplica): `requestPackageName`, `nonce`/`requestHash`, ventana `timestampMillis`.  
- [ ] Política por canal: Play → `PLAY_RECOGNIZED` (+ licensing si aplica); Direct → **no** exigir PLAY_RECOGNIZED; Integrity solo como señal adicional detrás de Key Attestation.  
- [ ] Reuso de token / veredictos vacíos / UNEVALUATED → deny.  
- [ ] Hasta entonces: stub apagado; no bloquear renew/enroll por ausencia de Integrity.

### E.4 Device-pass emitido

- [ ] Solo si checklist anterior OK.  
- [ ] Claims mínimos: tipo `t=4`, refs a installation/key/build, exp corto, clasificación app.  
- [ ] Renew no baja el assurance sin nueva prueba de plataforma.

---

## F. Plan de implementación por fases

### Fase 0 — Reemisión de device-pass (API se adapta; APK congelada)

**Objetivo:** desbloquear renew tras TTL con la APK ya en campo; reducir ventana de abuso trivial. Sin rebuild de seguridad de plataforma y **sin** cambios de contrato en la APK.

**Dependencias:** ninguna de Google Play / Cloud. Solo backend `tienda-virutal`. Ámbito Cuba intacto (sin VPN; hot path local).

#### F0.1 Cronología del incidente (contexto operativo)

1. **Fallo inicial de captcha (AppBuild):** en `production-apk`, el login abría el modal de captcha y fallaba al registrar dispositivo / cargar el SVG. Con `APP_INSTALLATION_MODE` en `shadow` o `enforce`, el enroll app-key exige `AppBuild` ACTIVE con tupla exacta; mismatch → `installation_build_not_active` → HTTP 400 vacío → sin `x-dp`. Expo Go / `npx expo start` no reproducían el bloqueo (usan otro camino: `app-hmac` / web).  
2. **AppBuild ACTIVE alineado** en admin (`/dashboard/admin/security` → App builds) → **primer enroll OK** y captcha cargó.  
3. **Segundo fallo post-TTL:** tras ~`DEVICE_PASS_TTL_SEC` (tip. 600 s) o margen de re-attest (~120 s antes de `exp`), hace falta un `x-dp` nuevo. Keystore reusa el mismo alias → mismo `jkt` ya en `AppInstallationKey.thumbprint`.  
4. **APK con fallback register→renew:** el cliente intenta `mode=register` → 400 (`installation_key_reused`); luego challenge fresco + `mode=renew` → 400 (`attest_app_key_mode`). El Alert muestra `http=renew` / `mode=t4` / `BAD_REQUEST_EMPTY`.  
5. **Decisión fija:** **APK no cambia** (register→renew se queda). **API se adapta** (`mode=renew` y/o register idempotente).

Tupla AppBuild de referencia (valores públicos de build; no secretos): `packageId=cu.cupet.isp.kmcerocliente`, `channel=direct` (= `EXPO_PUBLIC_APP_CHANNEL` del perfil production / production-apk), `versionCode` del APK instalado, `certSha256` = SHA-256 del cert de firma (64 hex), `status=ACTIVE`.

**No confundir canales:** el canal EAS Update del perfil (`production-apk` en `eas.json`) **no** es `AppBuild.channel`. La app envía `APP_CHANNEL` / `EXPO_PUBLIC_APP_CHANNEL` (heredado: `direct`). Unique Prisma: `(packageId, certSha256, versionCode, channel)`.

#### F0.2 Qué ya funciona (no reabrir)

| Tema | Estado |
|------|--------|
| AppBuild ACTIVE alineado | OK — primer enroll y captcha OK |
| Camino app-key (`t=4`) | OK en el primer enroll |
| Keys transporte / salt / HMAC en binario | OK (`keys transport=1 salt=1 hmac=1` en Alert) |
| Fallback renew en APK | Implementado y visible (`http=renew`) |

El trabajo pendiente de Fase 0 es **solo** reemisión de device-pass en backend.

#### F0.3 Distinciones que evitan soluciones incorrectas

| Distinción | Implicación |
|------------|-------------|
| APK oficial (`a.type=app-key`, `t=4`, exige AppBuild) vs web / Expo Go (`app-hmac` / webProof, tip. `t=3`) | **No** clonar attest web desde la APK oficial; degradaría el modelo de identidad instalacional. |
| `AppBuild.channel=direct` vs EAS Update `production-apk` | Typo de channel en admin → otra fila o enroll sin match ACTIVE. |
| Rotate (`/installations/rotate`) vs renew | Rotate exige `x-dp` vigente + clave **nueva**; **no** cubre dp muerto + mismo `jkt`. La APK no llama rotate en ese escenario. |

#### F0.4 Contrato APK actual (congelado; la API debe cumplirlo)

Archivo cliente: `kmcero-app/src/api/attest.ts` (`useAppKey`).

1. `ensureSigningKey()` → mismo `jkt` si el alias Keystore no cambió.  
2. Si `installationMeta.jkt` == jkt actual → `canRenew = true`.  
3. `signAndPost('register', …)` con challenge del GET inicial.  
4. Si error 400/404 opaco (`BAD_REQUEST_EMPTY` / `NOT_FOUND_EMPTY`) **y** `canRenew`: GET challenge fresco → `signAndPost('renew', …)` con el **mismo** shape de payload (`mode`, `nonce`, `packageId`, `certSha256`, `versionCode`, `channel`, `publicKeySpki`, `jkt`, `registrationSignature`, `bootstrap`).  
5. **No** adjunta `x-dp` en ese POST (dp ya caducó).  
6. Espera `dp` (+ `installationId` / `keyId` / `buildId` / `jkt`) y lo persiste. El Alert usa `httpStep` → `http=renew` cuando falla el segundo POST.

Canonical enroll (referencia API): `KM-CERO-ENROLL/1` + líneas `nonce`, `packageId`, `certSha256`, `versionCode`, `channel`, `jkt`. Bootstrap: HMAC sobre `KM-CERO-BOOTSTRAP/1` + kid + hash enroll + registrationSignature.

**Semántica que la API debe cumplir:**

| Modo | Comportamiento esperado |
|------|-------------------------|
| `register` + `jkt` nuevo | Como hoy: crear installation + key + emitir `dp`. |
| `register` + `jkt` ya ACTIVE, firmas OK, AppBuild ACTIVE | **Idempotente:** no 400; reemitir `dp` (acción A). |
| `renew` + mismo `jkt` ACTIVE, firmas OK, AppBuild ACTIVE, **sin** `x-dp` | Aceptar; verificar firmas enroll+bootstrap; reemitir `dp` (acción B). |
| Firmas inválidas / build no ACTIVE / jkt desconocido (renew) / clave revocada | Seguir denegando (400 opaco); no abrir agujeros. |

Idempotencia de nonce: el cliente pide challenge fresco antes de renew; la API consume nonce como en enroll.

#### F0.5 Síntomas y códigos (diagnóstico)

Alert típico del caso actual (campos públicos / seguros):

```
BAD_REQUEST_EMPTY/400 phase=attest step=attest mode=t4 http=renew
channel=direct vc=… cert=… keys transport=1 salt=1 hmac=1
```

| Campo / reason (log) | Lectura |
|----------------------|---------|
| `http=renew` | El POST que falló fue `mode=renew` (fallback ya activo) |
| `mode=t4` | Camino app-key oficial |
| `keys …=1` | **No** es fallo de keys EAS / transporte |
| `attest_app_key_mode` | POST app-key con `mode ≠ register` (hoy: todo `renew`) — corte en `attest-handlers.ts` |
| `installation_key_reused` | `register` con `jkt` ya en `AppInstallationKey` — `registerAppInstallation` |
| `attest_app_key_denied` | Wrapper opaco cuando `registerAppInstallation` retorna `ok: false` |
| `installation_build_not_active` | AppBuild ausente/no ACTIVE (incidente **previo**; ya resuelto si el primer enroll OK) |

El cliente **no** ve los reason strings; solo el 400 vacío. Ops: logs `[client-attest] app-key denied …` / `attest_app_key_mode`.

**Comportamiento API hoy (evidencia en código):**

- `register` + jkt existente: tras validar AppBuild/firmas/bootstrap y consumir nonce, `findUnique` por thumbprint → `throw installation_key_reused` → deny opaco. No hay rama “misma clave ACTIVE → reemitir dp”.  
- `mode=renew`: en `attest-handlers.ts`, `if (payload.mode !== 'register')` → `opaqueEmptyResponse('attest_app_key_mode', …, 400)` **antes** de llamar a `registerAppInstallation`.

#### F0.6 Acciones backend (preferido: A + B)

Con una sola también se desbloquea el flujo de la APK actual; ambas cubren el contrato completo.

**Acción A — register idempotente** (`lib/attestation/app-installation.ts`, `registerAppInstallation`):

1. Tras validar AppBuild + firmas + bootstrap + consumir nonce (mismo orden de seguridad que hoy).  
2. Si `findUnique` por `thumbprint = jkt` encuentra clave usable (ACTIVE / no revocada): **no** crear otra installation; `issueAppDevicePass` con refs existentes; actualizar `lastUserAgent` / `lastIp` si aplica.  
3. Si revocada / no usable: deny con reason claro en log.  
4. Si no existe: crear como hoy.  

Efecto: el primer POST (`register`) ya obtiene `dp`; el fallback renew deja de dispararse en el caso feliz.

**Acción B — aceptar `mode=renew`** (`lib/fingerprint/attest-handlers.ts` + lógica en `app-installation.ts`):

1. Quitar el corte `payload.mode !== 'register'`; aceptar `renew` y `register`.  
2. **No** exigir header `x-dp` ni PoP de device-pass para este POST.  
3. Reutilizar validaciones de enroll; resolver instalación por `jkt`; si no hay clave conocida → deny.  
4. Reemitir `dp` con los mismos campos que A.  

Efecto: aunque register siga devolviendo 400 por reused, el segundo POST (`renew`) cierra el flujo que el cliente **ya** hace.

**Qué no alcanza / no sustituye A+B:** rotate con dp vigente; forzar `app-hmac` (`t=3`) en prod; solo subir TTL (mitigación ops temporal).

**Orden de implementación:** (1) tests de contrato — register idempotente; renew sin `x-dp`; deny con firma mala / build inactive / jkt desconocido; (2) implementar A y B; (3) desplegar API; (4) verificar con la **misma** APK en campo (sin rebuild): esperar > TTL o forzar refresh → captcha/attest OK; (5) confirmar en logs que el camino feliz ya no termina en `installation_key_reused` / `attest_app_key_mode`.

#### F0.7 Mitigación ops temporal (mientras se despliega la API)

Puente operativo; **no** sustituye A/B. No alargar TTL como parche permanente.

| Acción | Efecto | Riesgo / cuidado |
|--------|--------|------------------|
| Subir `DEVICE_PASS_TTL_SEC` | Menos caducidades en la ventana de despliegue | Ventana de reuso de dp más larga; **revertir** tras el fix |
| Retirar / limpiar `AppInstallationKey` del device (ops controlada) | Permite un `register` “fresco” solo si el servidor deja de ver el jkt; el Keystore del teléfono **sigue** emitiendo el mismo jkt | Vuelve a fallar al próximo TTL si la API aún no reemite; no hacerlo a ciegas en masa; documentar device/usuario y confirmar AppBuild intacto |
| No distribuir otra APK “sin renew” | Evita rollback del contrato congelado | — |

#### F0.8 Criterio de éxito (renew)

Con la **APK actual sin cambios** (la que ya muestra `http=renew` al fallar):

1. Primer enroll + captcha (AppBuild ACTIVE) se mantiene igual.  
2. Tras esperar más del TTL (o forzar renovación), register → renew **deja de devolver 400** y emite `x-dp` nuevo (`t=4`).  
3. El Alert `BAD_REQUEST_EMPTY` / `http=renew` deja de aparecer en renovación normal.  
4. En logs, el camino feliz de renovación no registra `attest_app_key_mode` ni `installation_key_reused` como deny terminal.  
5. Captcha SVG vuelve a cargar cuando el flujo depende de un `x-dp` recién renovado.

#### F0.9 Fuera de alcance de Fase 0 (qué NO hacer)

- Pedir cambios a la APK (revertir renew, desactivar fallback, “adaptar cliente a la API”).  
- Forzar attest web o `app-hmac` (`t=3`) desde la APK oficial de producción.  
- Rebuild de APK “por keys” de transporte/HMAC: el Alert ya muestra `keys …=1`.  
- Tocar o recrear `AppBuild` si ya está ACTIVE y alineado (el primer enroll lo demostró).  
- Apagar `APP_INSTALLATION_MODE` o bajar a `off` solo para “hacer pasar” el captcha.  
- Tratar rotate con dp vigente como solución al caso dp muerto + mismo jkt.  
- Pegar secretos, HMAC, pins privados o valores de `.env` en issues / commits / chat.

### Fase 1 — Verificación server-side de atestación de plataforma (viable en Cuba)

**Objetivo:** cerrar el hueco “clon de protocolo con clave software + AppBuild imitado”, con el hot path **enteramente en infraestructura cubana**.

1. Implementar verifier de **Android Key Attestation** en `tienda-virutal` (reemplazar el fail-closed vacío de `required-hardware` por verify real **offline**: raíces embebidas + parseo ASN.1/CBOR + challenge/TEE/SPKI).  
2. Extender contrato app-key: campo `platformAttestation` / uso real de `attestationChain`.  
3. Política: `APP_KEY_ATTESTATION_POLICY=required-hardware` en enforce gradual (shadow → enforce).  
4. Status list: cache local + job de refresh **si** `android.googleapis.com/attestation/status` es alcanzable **sin VPN**; si no, snapshot embebido/out-of-band y residual explícito en ops (§G).  
5. Play Integrity / App Check: **no** activar en enforce en esta fase; dejar stub o flag off. Solo reabrir como fase futura si hay reachability demostrada sin VPN.  
6. Cambios **mínimos** en APK: al generar la clave, pedir attestation con el nonce del challenge y enviar la cadena. La decisión deny/allow sigue 100 % en servidor.

**Dependencias:**

| Camino | Dependencias en ámbito Cuba |
|--------|-----------------------------|
| Key Attestation (primario) | Ninguna cuenta Play ni llamada Google en hot path; raíces Google embebidas/cacheadas; status list cacheada (refresh best-effort sin VPN); librería ASN.1/CBOR; dispositivos con TEE |
| Play Integrity / App Check | Service account + salida a Google Cloud desde el servidor → **fuera del primario**; riesgo / probablemente inviable sin VPN |

Para `channel=direct` y despliegue Cuba, **Fase 1 = solo Key Attestation + AppBuild + nonce**. Play Integrity no desbloquea `PLAY_RECOGNIZED` en sideload y además choca con el ámbito de red.

### Fase 2 — Endurecer renew + binding

- Cada renew exige re-attestation (challenge nuevo en `attestationChallenge`).  
- Rate-limit y telemetría por `jkt` / installationId / IP.  
- Revocación de installation/key propaga a deny de renew y a PoP.  
- No emitir `t=4` por caminos legacy (`app-hmac`) en builds que deban ser oficiales.  
- Asegurar que rotate y renew no se confundan en ops.

### Fase 3 — Pinning + ofuscación (cliente, complemento)

- Certificate pinning (Network Security Config u equivalente del stack Expo/RN) hacia hosts de la API.  
- R8/ProGuard / ofuscación de capas nativas de attest.  
- Checks runtime de integridad (MASVS-R) como coste de ataque.  
- **No** tratar esta fase como control de acceso: si Fase 1 no está, Fase 3 no sustituye.

---

## G. Limitaciones honestas (riesgo residual)

| Amenaza | Qué queda |
|---------|-----------|
| Dispositivos rooted / bootloader unlocked | Key Attestation puede reportar niveles inferiores o fallar; política deny puede excluir usuarios legítimos en fleets “abiertas”. Hay que decidir producto: deny estricto vs degradar a shadow. |
| Emuladores | Sin TEE genuino no deberían pasar Key Attestation hardware; emuladores avanzados / imágenes modificadas son carrera armamentista. |
| Spoofing avanzado de attestation | Ataques a TEE, certs filtrados, o bugs en el verifier: por eso status list (cacheada) y verificación solo en servidor de confianza, no en el dispositivo. |
| Sideload sin Play | Play Integrity no da `PLAY_RECOGNIZED`/`LICENSED`; Key Attestation + AppBuild es el ancla real. |
| Servidor cubano sin VPN / sin salida fiable a Google | `decodeIntegrityToken`, App Check y refresh en vivo de status list pueden fallar o ser inalcanzables. El diseño asume verifier offline + status cache; no asume Play Integrity en enforce. |
| Status list desactualizada | Si el refresh a `android.googleapis.com/attestation/status` no es posible, certs revocados tras el snapshot no se detectan hasta actualizar out-of-band. Residual aceptado y documentado; no se “resuelve” con VPN. |
| Extracción de HMAC bootstrap | Sigue siendo posible; por eso Fase 1 debe hacer que el bootstrap **solo** no baste. A largo plazo se puede degradar bootstrap a telemetría. |
| Usuario legítimo en hardware viejo sin attestation usable | Necesario plan de excepción controlada (allowlist temporal, canal soporte), no “apagar attest en prod”. |
| Web pública en paralelo | Mientras la web complete los mismos flujos de negocio sin app-key, un atacante puede imitar **web**, no APK. La política de producto (¿compra solo desde app attestada?) delimita el techo de este diseño. |

Ningún diseño elimina por completo a un atacante con control total del dispositivo y exploits de hardware. El objetivo es: **el clon de protocolo en software puro deja de ser suficiente**.

---

## H. Recomendación ejecutiva

1. **Respetar el ámbito Cuba:** sin VPN; API en servidor cubano; clientes mayormente desde Cuba. El hot path de confianza debe vivir ahí.  
2. **No invertir en “esconder” el protocolo en el APK.** Asumir RE. El control vive en `tienda-virutal`.  
3. **Completar ya Fase 0** (acciones A+B: register idempotente + aceptar `mode=renew` sin `x-dp`) para estabilidad operativa del captcha y del `x-dp` post-TTL. La APK **no** se toca; el criterio de éxito está en §F0.8.  
4. **Priorizar Fase 1 con Android Key Attestation offline-capable** como gate obligatorio de enroll/renew en canal `direct`: raíces + status list locales; encaja con Keystore/`jkt`/`attestationChain` y no depende de Play ni de Google en cada request.  
5. **No poner Play Integrity / Firebase App Check / `decodeIntegrityToken` en el camino crítico** mientras no se demuestre reachability **sin VPN** desde el servidor cubano; hoy son riesgo / probablemente inviables o frágiles. El stub no debe activarse en enforce.  
6. **Cambios de APK (solo Fase 1+):** los inevitables para *obtener* la cadena de Key Attestation y adjuntarla al POST app-key; la decisión deny/allow y la emisión de `x-dp` permanecen en servidor. Fase 0 no pide rebuild.  
7. **Pinning y ofuscación (Fase 3)** después del verifier server-side: complemento MITM/coste, no sustituto.  
8. **Separar mentalmente** device-pass (cliente) de login (usuario); endurecer ambos sin confundirlos.  
9. **Medir residual risk** (root, sin TEE, status list stale, web paralela) y documentar política de producto explícita: qué flujos exigen app attestada vs qué sigue abierto en web.

### Orden sugerido de trabajo en repos

| Orden | Repo | Trabajo |
|-------|------|---------|
| 1 | `tienda-virutal` | Fase 0: acción A (register idempotente) + B (`mode=renew` sin `x-dp`); tests de contrato; deploy; verificar con APK en campo |
| 2 | `tienda-virutal` | Verifier Key Attestation offline (raíces + status cache) + política shadow→enforce |
| 3 | `kmcero-app` | Enviar `attestationChain` / challenge en Keystore (mínimo; **después** de Fase 0 estable) |
| 4 | `tienda-virutal` | Binding renew + telemetría + revocación (Fase 2) |
| 5 | `kmcero-app` | Pinning + ofuscación (Fase 3) |
| 6 | Solo si reachability sin VPN | Play Integrity / App Check como señal adicional (no gate único) |

---

## Fuentes (oficiales / estándar; máx. 10)

1. Android Key Attestation — verificación en servidor de confianza, raíces públicas y certificate revocation status list (`android.googleapis.com/attestation/status`, cache vía `Cache-Control`): https://developer.android.com/privacy-and-security/security-key-attestation  
2. Play Integrity — veredictos: https://developer.android.com/google/play/integrity/verdicts  
3. Play Integrity — request estándar y verificación server-side (`decodeIntegrityToken`): https://developer.android.com/google/play/integrity/standard  
4. Play Integrity — request classic (nonce en token): https://developer.android.com/google/play/integrity/classic  
5. OWASP MASTG — Certificate Pinning: https://mas.owasp.org/MASTG/knowledge/android/MASVS-NETWORK/MASTG-KNOW-0015/  
6. OWASP MASVS (resiliencia / modelo de requisitos móviles): https://mas.owasp.org/MASVS/  
7. NIST SP 800-163 Rev. 1 — *Vetting the Security of Mobile Applications*: https://csrc.nist.gov/pubs/sp/800/163/r1/final  
8. ISO/IEC 27034 (seguridad de aplicaciones; marco de proceso): referencia normativa de gestión, no receta de implementación de attest.

Nota: las entradas de Play Integrity se listan como referencia técnica; en el **ámbito Cuba** no son el camino enforce (§C.1.2).

---

## Referencias de código existentes (solo rutas)

| Pieza | Ruta |
|-------|------|
| Enroll app-key / AppBuild / `installation_key_reused` / política attestation | `tienda-virutal/lib/attestation/app-installation.ts` |
| Stub Play Integrity | `tienda-virutal/lib/attestation/play-integrity.ts` |
| Dispatcher attest tipos | `tienda-virutal/lib/attestation/index.ts` |
| Handler app-key / corte `mode≠register` → `attest_app_key_mode` | `tienda-virutal/lib/fingerprint/attest-handlers.ts` |
| Emisión device-pass / `DEVICE_PASS_TTL_SEC` | `tienda-virutal/lib/fingerprint/server.ts` |
| Rotate (exige `x-dp` vigente; no cubre dp muerto) | `tienda-virutal/app/api/client/installations/rotate/route.ts` |
| PoP | `tienda-virutal/lib/attestation/request-pop.ts` |
| Cliente attest / fallback register→renew / `httpStep` Alert | `kmcero-app/src/api/attest.ts` |

---

*Fin del documento. Autocontenido: incluye la cronología, el contrato APK congelado, las acciones A/B, la mitigación ops y el criterio de éxito del renew (§F Fase 0); no hace falta abrir otro markdown para implementar o revisar reemisión de device-pass. El ámbito Cuba (sin VPN, API en servidor cubano, clientes mayormente locales) es requisito de alcance explícito al inicio.*
