# Guías v0.2.0 — AppBuild / captcha APK (app-key)

Guías **ops** de captcha / AppBuild. El plan activo de notificaciones remotas (background/killed) pasó a **[v0.3.0](../../../12/guias/v0.3.0/README.md)**. No reabre el plan C1–C22 de [v0.1.0](../v0.1.0/README.md) (implementado / archivado).

**Propósito:** desbloquear captcha en APK **production-apk** cuando el síntoma es attest **app-key (`t=4`)**: típico **400 vacío** por falta de **`AppBuild` ACTIVE** alineado (`packageId` + `certSha256` + `versionCode` + `channel=direct`), o variante **500 / UNKNOWN** en `http=register` (excepción no mapeada / infra; ver §0b de la guía). Keys EAS / transporte quedan como checklist **secundario** (solo si `phase=meta` o `keys …=0`).

**No** recomendar bypass a `app-hmac` en producción.

Índice de versiones: [../README.md](../README.md).

---

## Cómo usar

1. Abre [00-eas-captcha-apk.md](../../../../../../seguridad/2026/12/11/guias/v0.2.0/00-eas-captcha-apk.md) — empieza por §0 (causa primaria) y §4 (registrar AppBuild).
2. Compara Expo vs APK en la tabla de esa guía (§1).
3. Solo si el Alert apunta a meta/keys: checklist EAS §5 + [`docs/informacion/2026/12/11/eas-production-env-checklist.md`](../../eas-production-env-checklist.md).
4. Contexto de seguridad/API del plan cerrado: **solo lectura** [v0.1.0/05-seguridad.md](../../../../../../seguridad/2026/12/11/guias/v0.1.0/05-seguridad.md).

**Seguridad:** nunca pegues HMAC, pins privados ni tokens en issues/commits/chat. El `certSha256` del APK sí se puede compartir con ops.

---

## Índice

| Doc | Contenido |
| --- | --- |
| [00-eas-captcha-apk.md](../../../../../../seguridad/2026/12/11/guias/v0.2.0/00-eas-captcha-apk.md) | Causa primaria AppBuild (400); variante 500/UNKNOWN en register; Expo vs APK; channel `direct`; certSha256; EAS secundario |
| [01-notificaciones-background.md](../../../12/guias/v0.2.0/01-notificaciones-background.md) | Diagnóstico gap foreground-only (SSE); plan de implementación → **[v0.3.0](../../../12/guias/v0.3.0/README.md)** |

---

## Relación con v0.1.0

- **v0.1.0** = plan C1–C22 + push-gateway + docs de paridad (archivado / implementado).
- **v0.2.0** = ops AppBuild / captcha en APK firmada; enlaces a v0.1.0 son referencia, no trabajo nuevo del plan C*.
