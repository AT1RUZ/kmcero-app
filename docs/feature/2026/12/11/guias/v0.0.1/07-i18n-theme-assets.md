# i18n, tema y assets

[Índice](../../../../../../informacion/2026/12/11/guias/v0.0.1/README.md) · [Plan P3–P4](00-plan-implementacion.md) · [Checklist](../../../../../../informacion/2026/12/11/guias/v0.0.1/08-checklist-puntos.md)

---

## i18n (es / en)

### App

| Archivo | Rol |
| --- | --- |
| `src/i18n/es.ts` | Strings español |
| `src/i18n/en.ts` | Strings inglés |
| `src/i18n/index.ts` | `t()`, locale, helpers |
| `src/i18n/i18n.parity.test.ts` | **Paridad de claves** es↔en (P4) |
| `expo-localization` | Detección locale dispositivo |

**Punto 4** (+ claves del **1.5** modal captcha si aún no están):

1. Auditar hardcodes (VerifyEmail, “Volver atrás”, copy nueva de P1–P3 / 1.5).
2. Completar claves en ambos archivos hasta pasar parity test.
3. Convención: todo texto nuevo de P5+ entra por i18n (review de subagentes). Incluir strings del modal “Verificación de seguridad”.

### Web (paridad de producto, no de claves)

- Buyer UI usa textos propios + `SiteCopyString` admin (`valueEs` / `valueEn`) para zona pública.
- La app **no** consume SiteCopy por defecto en el plan; mantiene diccionario local.

---

## Tema claro / oscuro

### Web

- `next-themes`: light / dark / system.
- Tokens en CSS (`styles/globals.css`).

### App hoy

- `app.json` → `"userInterfaceStyle": "light"`.
- `src/theme/colors.ts` — tokens light; dark incompleto / toggle placeholder en auth.
- **Punto 3.3:** tokens dark, provider + persistencia (AsyncStorage o SecureStore no-secreto), toggle real, StatusBar dinámico, alinear `userInterfaceStyle` (p. ej. `automatic`).

Configuración en cuenta (P9.2) puede reexponer el toggle si no quedó solo en auth.

---

## Fuentes: Geist + Molgan

### Web (`styles/globals.css`)

```css
--font-sans: 'Geist', 'Geist Fallback';
/* Molgan cargada desde assets/fonts/MolganRegular-YqWj2.otf */
```

### App hoy (`src/theme/typography.ts`)

```ts
fonts: {
  regular: 'Exo_400Regular',
  // ...
  brand: 'Molgan_400Regular',
}
```

**Punto 3.2:**

1. Bundlear archivos Geist (`.ttf`/`.otf`) en assets/fonts.
2. Sustituir familias Exo → Geist en `typography.ts` y carga `expo-font` en `App.tsx`.
3. **Conservar Molgan** para brand title.
4. Verificar licencia/distribución de Geist (SIL u otra — usar fuente oficial).

---

## Iconos y logo

| Asset | Path app | Uso |
| --- | --- | --- |
| Icono | `assets/icon.png` | `app.json` `expo.icon` |
| Splash | `assets/splash-icon.png` | fondo `#1A1B2E` |
| Adaptive Android | `android-icon-foreground/background/monochrome.png` | `app.json` android.adaptiveIcon |
| Favicon web expo | `assets/favicon.png` | |
| Notificaciones | monochrome en plugin expo-notifications | |

**Punto 3.1:** regenerar alineados al logo web (`/km-cero-logo.png` / brand KM CERO). Nombre app: **KM CERO**.

Icono cuenta en tab Más (P2.4): avatar usuario o `person-outline` en círculo (como top-bar web), no otro glyph.

---

## `app.json` relevante

| Clave | Valor actual / nota |
| --- | --- |
| `name` | KM CERO |
| `scheme` | `kmcero` |
| `version` | 1.0.0 |
| `runtimeVersion.policy` | `appVersion` |
| `updates.url` | EAS `u.expo.dev/...` |
| `updates.checkAutomatically` | `ON_LOAD` (P9.2 añade botón manual) |
| `ios.bundleIdentifier` / `android.package` | `cu.cupet.isp.kmcerocliente` |
| Plugins seguridad | bootstrap HMAC, SSL pin, network config |

Deep links: verificar-email, product, reset-password (https + scheme).

---

## Checklist visual rápido (P3)

- [ ] Icono launcher reconoce KM CERO
- [ ] Splash coherente con brand
- [ ] Títulos brand en Molgan; UI en Geist
- [ ] Tema system cambia StatusBar y fondos
- [ ] Sin regresión de contraste (WCAG razonable en light y dark)
