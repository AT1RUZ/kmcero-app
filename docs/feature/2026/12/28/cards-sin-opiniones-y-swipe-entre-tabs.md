# Cards sin cantidad de opiniones y swipe entre Tienda / Pedidos / Más

Fecha: 2026-12-28 · Rama: `dev_zurita` · App: 1.2.0 (sin cambios en
`app.json`/`eas.json`/`.env`) · Repos: solo `kmcero-app`

## Contexto

1. En las cards de producto se mostraba `(24 opiniones)` junto a la valoración.
   Con precios grandes el texto podía salir de la card o invadir la card vecina.
2. Se pidió evaluar el cambio de pestaña deslizando el dedo a izquierda/derecha
   entre Tienda, Pedidos y Más.

## Cambios

### 1. Cards de producto sin cantidad de opiniones

- `src/components/shop/ProductCard.tsx`:
  - se elimina el texto de cantidad de opiniones; se conserva solo la estrella +
    la nota numérica (p. ej. `★ 4.5`);
  - `priceRatingRow` usa `flexWrap: 'wrap'` y `ratingRow` `flexShrink: 0`: si un
    precio muy largo no cabe junto a la valoración, la valoración pasa a la
    línea siguiente en vez de desbordarse fuera de la card.
- `src/screens/ShopScreen.tsx` (card destacada del carrusel): el meta ahora
  muestra solo `{rating} ⭐` (sin `opiniones`).
- `src/i18n/es.ts` y `src/i18n/en.ts`: `shop_reviews_rating` pasa a
  `'{rating} ⭐'`. `product_reviews` se conserva porque se usa dentro del modal
  del producto y en la sección de reseñas.

### 2. Swipe horizontal entre pestañas (Tienda → Pedidos → Más)

Implementado solo con JS/RN (`PanResponder`, sin dependencias nativas nuevas):

- `src/navigation/tabSwipe.ts`:
  - `swipeDirectionFromGesture(dx, dy, vx)` reconoce un deslizamiento
    horizontal dominante (`|dx| > |dy| * 1.5`, ≥ 56 px o flick corto ≥ 24 px
    con velocidad ≥ 0.35) y descarta gestos verticales/cortos;
  - `adjacentTab(active, direction)` devuelve la pestaña vecina en el orden
    `shop → pedidos → cuenta`; en los extremos devuelve `null` (no hace wrap).
- `src/navigation/BuyerTabShell.tsx`:
  - el contenedor de contenido usa `PanResponder` con
    `onMoveShouldSetPanResponder` (burbuja, no captura): un scroll vertical
    sigue funcionando normal; un swipe horizontal cambia a la pestaña vecina
    usando el mismo `goTab` de la pill (conserva params de cada tab);
  - el swipe se desactiva en hijas del hub Más (`sectionOpen`) y en el detalle
    de pedido (`pedidosParams.orderId`), para no salir sin querer de un
    formulario o detalle; también se desactiva si el gesto se rechaza o hay un
    bloqueo activo.
- `src/navigation/TabSwipeContext.tsx` + `src/screens/ShopScreen.tsx`:
  - el carrusel destacado de la tienda bloquea el swipe de pestañas mientras se
    toca (`onTouchStart`/`onTouchEnd`/`onTouchCancel`) para que su scroll
    horizontal y paginado siga funcionando; `ShopScreen` desbloquea al
    desmontarse;
  - los modales nativos (producto, carrito, filtros, captcha, etc.) viven en su
    propia ventana y no se ven afectados.

## Verificación

- `pnpm typecheck` ✓
- `pnpm test -- --ci --runInBand` ✓ (70 suites, 490 tests; se añadieron casos de
  `tabSwipe` a la suite existente `src/navigation/cuentaHub.test.ts`)
- `pnpm check:secrets` ✓
- `npx expo export --platform android` ✓
- Prueba manual pendiente en teléfono Android: card con precio largo, swipe
  Tienda↔Pedidos↔Más, scroll vertical normal, carrusel destacado, y que el
  swipe no cambie de tab dentro de una hija de Más ni en detalle de pedido.

## Despliegue

Solo OTA de la app (canal `production-apk`, runtime `1.2.0`). No requiere
backend ni cambios nativos nuevos.
