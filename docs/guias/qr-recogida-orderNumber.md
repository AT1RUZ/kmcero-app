# QR de recogida = `orderNumber` (no `pickupPin`)

Guía canónica (llamadas GraphQL exactas + reglas de UI, verificadas contra schema de `tienda-virutal`):

[`tienda-virutal/docs/security/2026-12/12/apk-buyer-qr-orderNumber-llamadas.md`](../../../tienda-virutal/docs/security/2026-12/12/apk-buyer-qr-orderNumber-llamadas.md)

Resumen: mostrar QR si hay ítem `PICKUP`; codificar `order.orderNumber`; PIN (`items.pickupPin`) aparte. `withPin: 0` no debe ocultar el QR.
