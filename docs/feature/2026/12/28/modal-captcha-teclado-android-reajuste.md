# Modal de captcha con teclado en Android — reajuste del marco

Fecha: 2026-12-28 · Rama: `dev_zurita` · App: 1.2.0 (sin cambios en
`app.json`/`eas.json`/`.env`) · Repos: solo `kmcero-app`

## Contexto

El 2026-12-24 (`6d16c7b`) el captcha de login/registro, la renovación de `x-cs`
(`HumanPassRenewModal`) y el relogin automático pasaron a un marco compartido
(`KeyboardAwareModalFrame`) que en Android se dibuja como overlay en la raíz de
la app (`ModalOverlayProvider`/`ModalOverlayHost`) en lugar de un `Modal`
nativo. El reporte en teléfono real fue que el problema continuaba: al enfocar
el campo del captcha, el teclado no subía bien el cartel; quedaba detrás o se
encogía con un scroll demasiado largo.

## Causas encontradas en el marco

1. **Teclado heredado al abrir el modal.** Si el usuario pulsaba «Entrar» con el
   teclado del formulario de login todavía abierto, el modal nacía con el
   teclado visible. La altura inicial se tomaba con
   `Keyboard.metrics()`, pero el alto del contenedor podía medirse ya encogido
   y la referencia sin teclado quedaba contaminada; después el mismo teclado se
   descontaba dos veces (tarjeta pequeña + scroll largo).
2. **Scroll anidado con altura máxima.** La tarjeta tenía `maxHeight` numérico
   y dentro un `ScrollView` con `flexGrow: 0`/`flexShrink: 1`. En Android, con
   un contenedor ya acotado, el cálculo de alto del `ScrollView` interior es
   sensible al orden de medidas y produce saltos de tamaño al abrir el teclado.
3. **Eventos con altura 0 o incompleta en algunas ROMs.** `keyboardDidShow`
   podía llegar sin altura útil y el marco se quedaba con el estado anterior.
4. **Pantallas bajas.** Cuando la tarjeta no cabe por encima del teclado, el
   campo enfocado y los botones podían quedar fuera del área visible sin que el
   scroll los acercara.

Además, la única OTA previa publicada el 2026-12-25 en la rama
`production-apk` (runtime `1.2.0`) figura con commit `a5710dc`, anterior a
`6d16c7b`, y árbol de trabajo sucio; no hay evidencia de que incluyera el
`KeyboardAwareModalFrame` con overlay. Es probable que el teléfono siguiera
ejecutando el bundle anterior con `Modal` nativo y `KeyboardAvoidingView`.
La publicación se hace ahora desde WSL con la cuenta `ceaalmeida`.

## Cambios

- `src/components/ui/KeyboardAwareModalFrame.tsx`:
  - al abrir el modal con un teclado visible, se cierra con `Keyboard.dismiss()`
    y se parte de `keyboardHeight = 0`; el `keyboardDidShow` del campo del
    captcha se recibe limpio;
  - si `keyboardDidShow` llega con altura 0, se usa `Keyboard.metrics().height`
    como respaldo;
  - la referencia sin teclado es la mayor altura observada del backdrop
    (`baselineHeight`) y se reinicia al cerrar el modal; el cálculo sigue
    restando lo que la ventana ya se encogió por `adjustResize`, así no se
    descuenta dos veces el teclado;
  - se elimina el `ScrollView` interior con `maxHeight`: la tarjeta se dibuja
    dentro de un único `ScrollView` exterior que ocupa el área visible entre el
    borde superior seguro y el teclado. Si cabe, la tarjeta queda centrada; si
    no, ese mismo scroll la desplaza sin contenedores anidados;
  - al abrirse el teclado, si hay overflow, se hace `scrollToEnd` una vez por
    apertura para dejar visibles el campo y los botones; al ocultarse el
    teclado se restablece el scroll.
- Sin cambios en `CaptchaVerifyModal`, `HumanPassRenewModal`,
  `SessionReloginModal`, `app.json`, `eas.json` ni `.env`.

## Verificación

- `pnpm typecheck` ✓
- `pnpm test -- --ci --runInBand` ✓ (70 suites, 488 tests)
- `pnpm check:secrets` ✓
- `npx expo export --platform android` ✓
- Prueba manual pendiente en teléfono Android: login/registro, renovación de
  `x-cs` y relogin, con teclado abierto y cerrado, en pantalla normal y baja.

## Despliegue

Solo OTA de la app (canal `production-apk`, runtime `1.2.0`). No requiere
backend ni cambios nativos nuevos.

- Publicada el 2026-12-28 desde WSL (Ubuntu) con cuenta EAS `ceaalmeida`
  (`EXPO_TOKEN` en `~/.config/kmcero/expo-token`, cargado en `~/.bashrc`).
- Branch: `production-apk` · Platform: `android` · Runtime: `1.2.0`
- Commit: `d8c85a2` (incluye también las correcciones de notificaciones de
  `1892ea5`)
- Update group ID: `3deab016-9b52-46ab-a92d-b43ab8f625ff`
- Android update ID: `01a2be18-9202-7df5-a586-0f47e26fca30`
- Dashboard:
  https://expo.dev/accounts/ceaalmeida/projects/kmcero-app/updates/3deab016-9b52-46ab-a92d-b43ab8f625ff
- La OTA anterior del 2026-12-25 tenía commit `a5710dc`; esta es la primera
  OTA confirmada que contiene el marco de modal rediseñado (`d8c85a2`).

Nota de entorno WSL: el DNS autogenerado (`10.255.255.254`) no resolvía con
la VPN activa; se fijó `/etc/resolv.conf` con `10.255.255.1` y `8.8.8.8` y
`generateResolvConf=false` en `/etc/wsl.conf`.
