# Modal de captcha con teclado en Android (login y renovación)

Fecha: 2026-12-24 · Rama: `dev_zurita` · App: 1.2.0 (sin cambios en `app.json`/`eas.json`/`.env`)
Repos: solo `kmcero-app`

## Problema

En algunos teléfonos Android, al enfocar el campo de respuesta del captcha en
`CaptchaVerifyModal` (login/registro) y en `HumanPassRenewModal` (renovación de
`x-cs`), el teclado hace que el modal no suba correctamente: la tarjeta queda
detrás del teclado, se encoge de forma despareja o aparece scroll excesivo.

Causas observadas en el layout actual:

- Ambos modales usan `KeyboardAvoidingView` con `behavior="height"` en Android
  dentro de un backdrop centrado, sin `flex: 1` ni altura de referencia. Al
  abrirse el teclado, `height` recorta la vista desde ambos lados y no garantiza
  que el campo/acción quede por encima del teclado.
- En Android 15+/edge-to-edge, el `Modal` es una ventana de diálogo que no
  siempre se redimensiona con `adjustResize`; el cálculo por `screenY` del
  `KeyboardAvoidingView` deja de coincidir y no aplica desplazamiento.
- La tarjeta tiene `maxHeight: '92%'` sobre un contenedor sin altura acotada y
  el `ScrollView` no queda correctamente limitado, produciendo saltos o scroll
  excesivo al enfocar.

## Plan

1. Crear un frame compartido de teclado para modales
   (`src/components/ui/KeyboardAwareModalFrame.tsx`) que:
   - En Android dibuje el modal como overlay dentro de la ventana principal de
     la app (`ModalOverlayProvider`/`ModalOverlayHost`) en lugar de un `Modal`
     de React Native: el `Dialog` del `Modal` no emite
     `keyboardDidShow`/`keyboardDidHide` a la ventana principal y, con
     edge-to-edge (targetSdk 35+), además no se redimensiona con
     `adjustResize`, así que el teclado quedaba por encima sin aviso.
   - En iOS conserve el `Modal` nativo y escuche `keyboardWillShow/Hide`.
   - En ambos casos escuche la altura real del teclado
     (`endCoordinates.height`) sin depender de `screenY`, y en Android cierre
     con el botón atrás (`BackHandler`) mientras el overlay está visible.
   - Mida la altura del contenedor con `onLayout` y guarde una referencia sin
     teclado (se reinicia al cerrar el modal y no se contamina si se abre con
     el teclado ya visible); compare esa referencia con la ventana para
     detectar si `adjustResize` ya encogió la vista y aplique como padding
     inferior solo la parte del teclado que aún se superpone.
   - Mantenga el backdrop a pantalla completa y centre la tarjeta en el área
     visible sobre el teclado, con `maxHeight` numérica calculada para que el
     `ScrollView` interior haga scroll solo cuando de verdad hace falta.

2. Aplicar el frame en `CaptchaVerifyModal.tsx` y `HumanPassRenewModal.tsx`
   (mismo comportamiento en login, registro, renovación y relogin automático).
   Montar el host de overlays en la raíz de `App.tsx` y mantener los testID,
   textos, carga/recarga del SVG y acciones existentes.

3. Ajustar tests existentes si algún mock de `react-native` necesita el nuevo
   componente/hook; sin crear suites nuevas.

## Verificación

- En teléfono Android con teclado abierto (incluido edge-to-edge/Android 15):
  - Login/registro: al enfocar el código del captcha la tarjeta sube y queda
    visible por encima del teclado; el botón Continuar es alcanzable; el scroll
    solo aparece si la pantalla es demasiado baja.
  - Renovación (`HumanPassRenewModal` en tienda, cuenta y checkout): mismo
    comportamiento sin tapar el campo ni los botones.
  - Al cerrar el teclado, la tarjeta vuelve a centrarse sin saltos ni huecos.
  - En iOS se conserva el ajuste con animación (`keyboardWillShow/Hide`).
- `pnpm typecheck`, `pnpm test -- --ci` y `npx expo export --platform android`.

## Despliegue

Solo OTA de la app (`production-apk`). No requiere backend ni cambios nativos
nuevos.
