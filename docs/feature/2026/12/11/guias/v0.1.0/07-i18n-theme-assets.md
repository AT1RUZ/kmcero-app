# i18n, tema y assets — v0.1.0

[Índice](../../../../../../informacion/2026/12/11/guias/v0.1.0/README.md) · [Plan P4 / P10](00-plan-implementacion.md) · [Checklist](../../../../../../informacion/2026/12/11/guias/v0.1.0/08-checklist-puntos.md)

---

## i18n (es / en)

| Archivo | Rol |
| --- | --- |
| `src/i18n/es.ts` | Strings español |
| `src/i18n/en.ts` | Strings inglés |
| `src/i18n/index.ts` | `t()`, locale |
| `src/i18n/i18n.parity.test.ts` | Paridad de claves |

**P10:** todo string nuevo de C1–C22 entra por i18n (hub Más, contactos, sort/filtros, updates, errores, placeholder desarrollador, etc.) hasta pasar parity test.

La app **no** consume `SiteCopyString` web por defecto; diccionario local.

---

## Tema: system / light / dark {#tema}

### Decisiones fijas (C10, C11)

| Regla | Valor |
| --- | --- |
| Default | **system** (sigue el SO) |
| Selector UI | tres opciones: System / Claro / Oscuro — **no** toggle binario |
| Alcance | Tokens en **toda** la app (auth, shop, pedidos, más, modales, drawers, tabs) |
| Persistencia | AsyncStorage (o equivalente no-secreto) |
| StatusBar | Dinámico según esquema efectivo |

Web: `next-themes` light/dark/system. App: `ThemeProvider` existente — ajustar default + selector + barrido pantallas que aún usen colores hardcodeados.

`app.json`: preferir `userInterfaceStyle: "automatic"`.

---

## Paleta oklch web → tokens RN {#paleta-oklch}

Fuente: `tienda-virutal/app/globals.css` (`:root` y `.dark`).

### Light (`:root`)

| Token CSS | oklch | Rol |
| --- | --- | --- |
| `--background` | `oklch(0.985 0.002 247)` | Fondo |
| `--foreground` | `oklch(0.13 0.02 265)` | Texto |
| `--card` | `oklch(1 0 0)` | Superficie |
| `--card-foreground` | `oklch(0.13 0.02 265)` | Texto card |
| `--primary` | `oklch(0.13 0.02 265)` | Primario (casi negro azulado) |
| `--primary-foreground` | `oklch(0.985 0.002 247)` | Texto sobre primary |
| `--secondary` | `oklch(0.96 0.005 247)` | Secundario |
| `--muted` | `oklch(0.94 0.005 247)` | Muted bg |
| `--muted-foreground` | `oklch(0.45 0.02 265)` | Texto muted |
| `--accent` | `oklch(0.769 0.188 70.08)` | **Acento dorado/ámbar** marca |
| `--accent-foreground` | `oklch(1 0 0)` | Texto sobre accent |
| `--destructive` | `oklch(0.577 0.245 27.325)` | Error / peligro |
| `--destructive-foreground` | `oklch(0.985 0 0)` | |
| `--border` / `--input` | `oklch(0.90 0.005 247)` | Bordes |
| `--ring` | `oklch(0.55 0.18 70.08)` | Focus ring (tono accent) |

### Dark (`.dark`)

| Token CSS | oklch |
| --- | --- |
| `--background` | `oklch(0.13 0.02 265)` |
| `--foreground` | `oklch(0.95 0.005 247)` |
| `--card` | `oklch(0.17 0.02 265)` |
| `--primary` | `oklch(0.95 0.005 247)` |
| `--muted` | `oklch(0.22 0.02 265)` |
| `--muted-foreground` | `oklch(0.65 0.01 265)` |
| `--accent` | `oklch(0.769 0.188 70.08)` (mismo accent) |
| `--accent-foreground` | `oklch(0.13 0.02 265)` |
| `--destructive` | `oklch(0.396 0.141 25.723)` |
| `--border` / `--input` | `oklch(0.25 0.02 265)` |
| `--ring` | `oklch(0.60 0.18 70.08)` |

### Mapeo a `src/theme/colors.ts` (C22)

RN no usa oklch nativo de forma universal: convertir a **hex aproximado** (o `colorjs.io` en build) y actualizar `lightColors` / `darkColors`.

Referencia actual app (aproximación histórica, **reemplazar** para acercar a oklch web):

| Token app | Light hoy (ejemplo) | Notas |
| --- | --- | --- |
| `accent` | `#FE6E00` | Debe alinearse al accent oklch ~ámbar/dorado web (`70.08`) |
| `background` | `#F8F9FB` | Alinear a oklch light background |
| `foreground` / `primary` | `#1A1B2E` | Cercano a oklch `0.13 0.02 265` |

Checklist visual: contraste WCAG razonable light y dark; accent visible en CTAs; sin pantallas “claras fijas” en modo dark.

---

## Fuentes: Geist + Molgan

Baseline v0.0.1: Geist (UI) + Molgan (brand). Mantener. Web: `styles/globals.css` / assets Molgan.

---

## Iconos y logo

| Asset | Path | Uso |
| --- | --- | --- |
| Icono | `assets/icon.png` | Launcher |
| Splash | `assets/splash-icon.png` | |
| Adaptive Android | `android-icon-*.png` | |
| Campana (C2) | Ionicons / vector | Header unread |

Nombre app: **KM CERO**. Scheme: `kmcero`.

---

## Updates UI (enlace C9)

En config / force update: mostrar **versión actual** vs **destino**. OTA (`expo-updates`) vs descarga APK — ver [06#updates](06-flujos-buyer.md#updates) y plan P9.

---

## Checklist rápido P4

- [ ] Default system
- [ ] Selector de 3 opciones
- [ ] Tokens oklch-mapped en light y dark
- [ ] Ninguna pantalla buyer con colores hardcodeados fuera del theme
- [ ] StatusBar coherente
