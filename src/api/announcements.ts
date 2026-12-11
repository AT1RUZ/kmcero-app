/**
 * Avisos del sitio (P5.3): GET active + POST ack.
 * Paridad web `site-announcement-gate.tsx`.
 */

import { REST_ENDPOINTS } from './endpoints';
import { apiRequestJson } from './httpClient';
import { createApiError } from './errors';

export type SiteAnnouncementKind = 'NEWS' | 'WARNING' | 'ALERT' | (string & {});

export type SiteAnnouncement = {
  id: string;
  kind: SiteAnnouncementKind;
  title: string;
  body: string;
  /** Mayor = primero (tras el orden por kind). */
  priority: number;
  startsAt?: string | null;
  endsAt?: string | null;
};

type ActiveResponse = {
  ok?: boolean;
  items?: unknown;
  announcements?: unknown;
};

const KIND_RANK: Record<string, number> = {
  ALERT: 0,
  WARNING: 1,
  NEWS: 2,
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Normaliza un ítem del backend (campos opcionales / alias). */
export function normalizeSiteAnnouncement(raw: unknown): SiteAnnouncement | null {
  const o = asRecord(raw);
  if (!o) return null;
  const id = typeof o.id === 'string' ? o.id.trim() : '';
  if (!id) return null;
  const title = typeof o.title === 'string' ? o.title : '';
  const body =
    typeof o.body === 'string'
      ? o.body
      : typeof o.message === 'string'
        ? o.message
        : typeof o.content === 'string'
          ? o.content
          : '';
  const kindRaw = typeof o.kind === 'string' ? o.kind.toUpperCase() : 'NEWS';
  const priority =
    typeof o.priority === 'number' && Number.isFinite(o.priority)
      ? o.priority
      : typeof o.priority === 'string' && o.priority.trim() && Number.isFinite(Number(o.priority))
        ? Number(o.priority)
        : 0;
  return {
    id,
    kind: kindRaw,
    title: title.trim() || kindRaw,
    body: body.trim(),
    priority,
    startsAt: typeof o.startsAt === 'string' ? o.startsAt : null,
    endsAt: typeof o.endsAt === 'string' ? o.endsAt : null,
  };
}

/** ALERT → WARNING → NEWS; empate por `priority` desc, luego id. */
export function sortAnnouncementsByPriority(items: SiteAnnouncement[]): SiteAnnouncement[] {
  return [...items].sort((a, b) => {
    const ka = KIND_RANK[String(a.kind).toUpperCase()] ?? 9;
    const kb = KIND_RANK[String(b.kind).toUpperCase()] ?? 9;
    if (ka !== kb) return ka - kb;
    if (b.priority !== a.priority) return b.priority - a.priority;
    return a.id.localeCompare(b.id);
  });
}

function extractItems(body: ActiveResponse | unknown): unknown[] {
  const o = asRecord(body);
  if (!o) return [];
  if (Array.isArray(o.items)) return o.items;
  if (Array.isArray(o.announcements)) return o.announcements;
  return [];
}

/** `GET /api/announcements/active` (bearer opcional; con sesión filtra no-acked). */
export async function fetchActiveAnnouncements(opts?: {
  withAuth?: boolean;
}): Promise<SiteAnnouncement[]> {
  const withAuth = opts?.withAuth !== false;
  const body = await apiRequestJson<ActiveResponse>({
    method: 'GET',
    path: REST_ENDPOINTS.announcementsActive.path,
    withAuth,
    withDevicePass: true,
  });
  const items = extractItems(body)
    .map(normalizeSiteAnnouncement)
    .filter((x): x is SiteAnnouncement => Boolean(x));
  return sortAnnouncementsByPriority(items);
}

/** `POST /api/announcements/ack` — logueados persisten en BD. */
export async function ackAnnouncement(id: string): Promise<void> {
  const trimmed = id.trim();
  if (!trimmed) throw createApiError('BAD_USER_INPUT', 'Announcement id requerido');
  await apiRequestJson<{ ok?: boolean }>({
    method: 'POST',
    path: REST_ENDPOINTS.announcementsAck.path,
    body: JSON.stringify({ id: trimmed }),
    withAuth: true,
    withDevicePass: true,
  });
}
