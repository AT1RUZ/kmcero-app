/** Claves de TanStack Query (auth + shop — guía 03/04). */
export const queryKeys = {
  me: ['me'] as const,
  registrationStatus: ['registrationStatus'] as const,
  shop: {
    root: ['shop'] as const,
    bootstrap: () => ['shop', 'bootstrap'] as const,
    products: (filters?: Record<string, unknown>) => ['shop', 'products', filters ?? {}] as const,
    product: (id: string) => ['shop', 'product', id] as const,
    /** Nombres de tienda (seller.name) para el sheet de filtros. */
    stores: () => ['shop', 'stores'] as const,
    cart: () => ['shop', 'cart'] as const,
    /** Carrito enriquecido (seller/shipping) para CheckoutScreen. */
    checkoutCart: () => ['shop', 'cart', 'checkout'] as const,
    addresses: () => ['shop', 'addresses'] as const,
    subscriptions: () => ['shop', 'subscriptions'] as const,
  },
  orders: {
    root: ['orders'] as const,
    list: () => ['orders', 'list'] as const,
    detail: (id: string) => ['orders', 'detail', id] as const,
    refundEligibility: (id: string) => ['orders', 'refundEligibility', id] as const,
  },
  notifications: {
    root: ['notifications'] as const,
    list: () => ['notifications', 'list'] as const,
    unread: () => ['notifications', 'unread'] as const,
  },
};

/** Datos ligados al usuario: se borran al cerrar sesión / 401 / ban (no deben verse con otra cuenta). */
export const USER_SCOPED_QUERY_KEYS = [
  queryKeys.me,
  queryKeys.shop.cart(),
  queryKeys.shop.addresses(),
  queryKeys.shop.subscriptions(),
  queryKeys.orders.root,
  queryKeys.notifications.root,
] as const;
