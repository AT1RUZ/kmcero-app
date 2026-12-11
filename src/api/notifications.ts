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

const MARK_READ_MUTATION = `
  mutation MarkNotificationAsRead($id: ID!) {
    markNotificationAsRead(id: $id)
  }
`;

const MARK_ALL_READ_MUTATION = `
  mutation MarkAllNotificationsAsRead {
    markAllNotificationsAsRead
  }
`;

const DELETE_NOTIFICATION_MUTATION = `
  mutation DeleteNotification($id: ID!) {
    deleteNotification(id: $id)
  }
`;

export function normalizeBuyerNotification(raw: unknown): BuyerNotification | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id) return null;
  return {
    id: r.id,
    type: typeof r.type === 'string' ? r.type : r.type == null ? null : String(r.type),
    title: typeof r.title === 'string' ? r.title : '',
    message: typeof r.message === 'string' ? r.message : '',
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
  try {
    const data = await graphqlRequest<{ markNotificationAsRead: unknown }, { id: string }>({
      query: MARK_READ_MUTATION,
      operationName: 'MarkNotificationAsRead',
      variables: { id },
      withAuth: true,
    });
    return Boolean(data.markNotificationAsRead);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw createApiError('UNKNOWN', 'No se pudo marcar como leída');
  }
}

export async function markAllNotificationsAsRead(): Promise<boolean> {
  const data = await graphqlRequest<{ markAllNotificationsAsRead: unknown }>({
    query: MARK_ALL_READ_MUTATION,
    operationName: 'MarkAllNotificationsAsRead',
    withAuth: true,
  });
  return Boolean(data.markAllNotificationsAsRead);
}

export async function deleteNotification(id: string): Promise<boolean> {
  if (!id) throw createApiError('BAD_USER_INPUT', 'Falta id de notificación');
  const data = await graphqlRequest<{ deleteNotification: unknown }, { id: string }>({
    query: DELETE_NOTIFICATION_MUTATION,
    operationName: 'DeleteNotification',
    variables: { id },
    withAuth: true,
  });
  return Boolean(data.deleteNotification);
}
