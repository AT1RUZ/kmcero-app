# Ocultar el navbar en las pantallas hijas del hub «Más»

Fecha: 2026-12-16 · Rama: `dev_zurita` · App: 1.2.0 (sin cambios en `app.json`/`eas.json`/`.env`)

En el tab **Más** (`cuenta`), la pill flotante de navegación se muestra también
dentro de las pantallas hijas (Perfil, Direcciones, Soporte, Comentarios,
Configuración, Actualizaciones, Notificaciones). Ahí no cumple ninguna función:
cada hija trae su propio botón **Atrás** y el navbar solo tapa contenido.

Ahora la pill se oculta mientras haya una `section` abierta y vuelve al hub.

## Qué cambia

| Antes | Ahora |
| --- | --- |
| Pill visible en el hub y en todas sus hijas | Pill visible en el hub; **oculta** en las hijas |
| En Soporte, el contenido reservaba espacio para la pill | Soporte usa el mismo aire final que los demás paneles |

No cambia nada en las tabs **Tienda** y **Pedidos**: ahí el navbar sigue siempre.

## Cómo se decide

`src/navigation/cuentaHub.ts` expone una única regla:

```ts
export function hidesTabBar(activeTab: BuyerTab, section: unknown): boolean {
  return activeTab === 'cuenta' && isCuentaSection(section);
}
```

Se apoya en `CUENTA_SECTIONS` (la misma lista que valida la ruta), así que una
hija nueva queda cubierta sin tocar la condición. `BuyerTabShell` la usa con los
params vigentes del tab `cuenta` y, si devuelve `true`, no renderiza el
`BottomPill`.

Detalles que se cuidaron:

- **Volver al hub** (Atrás del panel, gesto/back de Android o re-tap en «Más»):
  al desaparecer la `section`, la pill se vuelve a montar.
- **Pill oculta por scroll**: la pill se esconde al bajar y reaparece al subir
  (`TabBarVisibility`). Al abrir o cerrar una hija se llama a `reset()`, para que
  al volver al hub no herede el desplazamiento oculto y aparezca visible.
- **Cambio de idioma**: la pill sigue remontándose con `key={locale}` cuando está
  visible; oculta no se renderiza, y al volver toma los textos del idioma actual.
- **Otras tabs**: `hidesTabBar('shop' | 'pedidos', …)` siempre es `false`.

## Archivos

| Archivo | Cambio |
| --- | --- |
| `src/navigation/cuentaHub.ts` | Nuevo `hidesTabBar()` y comentario de la regla |
| `src/navigation/BuyerTabShell.tsx` | No renderiza `BottomPill` con una `section` abierta + `reset()` al abrir/cerrar |
| `src/screens/ContactsScreen.tsx` | Quita la reserva de la pill en el aire inferior (ya no la tapa nada) |
| `src/navigation/cuentaHub.test.ts` | Casos de `hidesTabBar` en el suite existente |

## Validación automática

```
pnpm typecheck      # tsc --noEmit → 0 errores
pnpm test -- --ci   # 70 suites / 470 tests en verde
npx expo export --platform android   # bundle OTA compila
```

## Validación en dispositivo (checklist)

1. Tab **Más** → hub: la pill se ve y funciona.
2. Entrar en **Perfil**, **Direcciones**, **Soporte**, **Comentarios**,
   **Configuración**: la pill desaparece y el contenido llega hasta abajo.
3. **Atrás** desde cualquiera de ellas (botón del panel y back de Android):
   vuelve el hub **con** la pill visible.
4. **Tienda** y **Pedidos**: la pill sigue oculta al bajar y visible al subir,
   como antes.
5. Abrir una hija después de haber ocultado la pill con scroll en el hub →
   volver atrás → la pill aparece visible (no hereda el estado oculto).

## OTA

Cambio solo de JS: no toca `version`/`runtimeVersion` (1.2.0), ni permisos, ni
módulos nativos. Se publica al canal que muestre la app en
**Ajustes → Actualizaciones** (`OTA: <canal> …`); para el APK directo es
`production-apk`.

```bash
npx eas-cli update --branch production-apk \
  --message "Ocultar navbar en pantallas hijas del hub Mas"
```

> **Bloqueo actual:** la cuenta con sesión en EAS (`at1ruz`) no tiene permiso
> sobre el proyecto `6d2a2721-0f5e-4e91-b6ed-a0f1da8cb06b` (owner:
> `ceaalmeida`). `eas update` (y hasta `eas branch:list`) responden
> `Entity Not Authorized`. Hay que publicar con la cuenta dueña, con `EXPO_TOKEN`
> del owner, o pedir acceso al proyecto. El cambio queda listo y pusheado en
> GitHub; falta solo ese paso.

Al aplicar la OTA, el bundle descargado exige abrir y cerrar la app (o usar
**Buscar actualizaciones** en el panel) para que el cambio se vea.
