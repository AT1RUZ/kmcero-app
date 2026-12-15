/**
 * Bandeja GraphQL de notificaciones personales (P3 / C2).
 * Ops: myNotifications / unreadNotificationsCount / mark* / deleteNotification.
 * Los broadcasts SSE de stock no viven aquí.
 */

import { ApiError, createApiError } from './errors';
import type { MyNotificationsVariables } from './graphql';
import { graphqlRequest } from './graphqlClient';

export type BuyerNotification = {
  id: string;
  type: string | null;
  title: string;
  message: string;
  /** Payload de la notificación (productId, orderId, url…) para abrir el destino. */
  data?: Record<string, unknown> | null;
  read: boolean;
  createdAt: string | null;
};

const MY_NOTIFICATIONS_QUERY = `
  query MyNotifications($unreadOnly: Boolean, $limit: Int, $offset: Int) {
    myNotifications(unreadOnly: $unreadOnly, limit: $limit, offset: $offset) {
      id
      type
      title
      message
      data
      read
      createdAt
    }
    unreadNotificationsCount
  }
`;

const UNREAD_COUNT_QUERY = `
  query UnreadNotificationsCount {
    unreadNotificationsCount
  }
`;

/**
 * `markNotificationAsRead` en prod suele devolver `Notification` (objeto), no Boolean.
 * Sin selection set → GRAPHQL_VALIDATION_FAILED ("must have a selection of subfields"),
 * mismo patrón que cancelOrder. También hay variantes String! vs ID!.
 */
export const MARK_READ_MUTATION_VARIANTS = [
  `mutation MarkNotificationAsRead($id: ID!) {
    markNotificationAsRead(id: $id) { id read }
  }`,
  `mutation MarkNotificationAsRead($id: String!) {
    markNotificationAsRead(id: $id) { id read }
  }`,
  `mutation MarkNotificationAsRead($id: ID!) {
    markNotificationAsRead(id: $id)
  }`,
  `mutation MarkNotificationAsRead($id: String!) {
    markNotificationAsRead(id: $id)
  }`,
] as const;

const MARK_ALL_READ_MUTATION = `
  mutation MarkAllNotificationsAsRead {
    markAllNotificationsAsRead
  }
`;

/** Mismo riesgo de return type object vs Boolean que mark-read. */
export const DELETE_NOTIFICATION_MUTATION_VARIANTS = [
  `mutation DeleteNotification($id: ID!) {
    deleteNotification(id: $id) { id }
  }`,
  `mutation DeleteNotification($id: String!) {
    deleteNotification(id: $id) { id }
  }`,
  `mutation DeleteNotification($id: ID!) {
    deleteNotification(id: $id)
  }`,
  `mutation DeleteNotification($id: String!) {
    deleteNotification(id: $id)
  }`,
] as const;

function isGraphqlSchemaMismatch(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  if (err.serverCode === 'GRAPHQL_VALIDATION_FAILED') return true;
  return /Cannot query field|Unknown argument|must have a selection|Variable "\$id"/i.test(
    err.message,
  );
}

function mutationSucceeded(raw: unknown): boolean {
  if (raw == null) return false;
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'object') return true;
  return Boolean(raw);
}

export function normalizeBuyerNotification(raw: unknown): BuyerNotification | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id =
    typeof r.id === 'string'
      ? r.id
      : typeof r.id === 'number' && Number.isFinite(r.id)
        ? String(r.id)
        : '';
  if (!id) return null;
  return {
    id,
    type: typeof r.type === 'string' ? r.type : r.type == null ? null : String(r.type),
    title: typeof r.title === 'string' ? r.title : '',
    message: typeof r.message === 'string' ? r.message : '',
    ...(r.data && typeof r.data === 'object' && !Array.isArray(r.data)
      ? { data: r.data as Record<string, unknown> }
      : {}),
    read: Boolean(r.read),
    createdAt:
      typeof r.createdAt === 'string'
        ? r.createdAt
        : typeof r.createdAt === 'number'
          ? new Date(r.createdAt).toISOString()
          : null,
  };
}

export type MyNotificationsResult = {
  items: BuyerNotification[];
  unreadCount: number;
};

/** Normaliza contador unread (badge C2); exportado para tests. */
export function normalizeUnreadCount(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.floor(raw));
  }
  return fallback;
}

export async function fetchMyNotifications(
  vars: MyNotificationsVariables = {},
): Promise<MyNotificationsResult> {
  const data = await graphqlRequest<
    { myNotifications: unknown; unreadNotificationsCount: unknown },
    MyNotificationsVariables
  >({
    query: MY_NOTIFICATIONS_QUERY,
    operationName: 'MyNotifications',
    variables: {
      unreadOnly: vars.unreadOnly,
      limit: vars.limit ?? 50,
      offset: vars.offset ?? 0,
    },
    withAuth: true,
  });
  const list = Array.isArray(data.myNotifications) ? data.myNotifications : [];
  const items = list
    .map(normalizeBuyerNotification)
    .filter((n): n is BuyerNotification => n !== null);
  const unreadCount = normalizeUnreadCount(
    data.unreadNotificationsCount,
    items.filter((n) => !n.read).length,
  );
  return { items, unreadCount };
}

/** Contador ligero para badge de campana (C2). */
export async function fetchUnreadNotificationsCount(): Promise<number> {
  const data = await graphqlRequest<{ unreadNotificationsCount: unknown }>({
    query: UNREAD_COUNT_QUERY,
    operationName: 'UnreadNotificationsCount',
    withAuth: true,
  });
  return normalizeUnreadCount(data.unreadNotificationsCount);
}

export async function markNotificationAsRead(id: string): Promise<boolean> {
  if (!id) throw createApiError('BAD_USER_INPUT', 'Falta id de notificación');
  let lastErr: unknown;
  for (let i = 0; i < MARK_READ_MUTATION_VARIANTS.length; i++) {
    try {
      const data = await graphqlRequest<{ markNotificationAsRead: unknown }, { id: string }>({
        query: MARK_READ_MUTATION_VARIANTS[i],
        operationName: 'MarkNotificationAsRead',
        variables: { id },
        withAuth: true,
      });
      return mutationSucceeded(data.markNotificationAsRead);
    } catch (err) {
      lastErr = err;
      if (isGraphqlSchemaMismatch(err) && i < MARK_READ_MUTATION_VARIANTS.length - 1) {
        continue;
      }
      if (err instanceof ApiError) throw err;
      throw createApiError('UNKNOWN', 'No se pudo marcar como leída');
    }
  }
  if (lastErr instanceof ApiError) throw lastErr;
  throw createApiError('UNKNOWN', 'No se pudo marcar como leída');
}

export async function markAllNotificationsAsRead(): Promise<boolean> {
  const data = await graphqlRequest<{ markAllNotificationsAsRead: unknown }>({
    query: MARK_ALL_READ_MUTATION,
    operationName: 'MarkAllNotificationsAsRead',
    withAuth: true,
  });
  return mutationSucceeded(data.markAllNotificationsAsRead);
}

export async function deleteNotification(id: string): Promise<boolean> {
  if (!id) throw createApiError('BAD_USER_INPUT', 'Falta id de notificación');
  let lastErr: unknown;
  for (let i = 0; i < DELETE_NOTIFICATION_MUTATION_VARIANTS.length; i++) {
    try {
      const data = await graphqlRequest<{ deleteNotification: unknown }, { id: string }>({
        query: DELETE_NOTIFICATION_MUTATION_VARIANTS[i],
        operationName: 'DeleteNotification',
        variables: { id },
        withAuth: true,
      });
      return mutationSucceeded(data.deleteNotification);
    } catch (err) {
      lastErr = err;
      if (isGraphqlSchemaMismatch(err) && i < DELETE_NOTIFICATION_MUTATION_VARIANTS.length - 1) {
        continue;
      }
      if (err instanceof ApiError) throw err;
      throw createApiError('UNKNOWN', 'No se pudo eliminar la notificación');
    }
  }
  if (lastErr instanceof ApiError) throw lastErr;
  throw createApiError('UNKNOWN', 'No se pudo eliminar la notificación');
}
