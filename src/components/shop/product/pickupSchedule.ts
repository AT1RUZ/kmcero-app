import type { I18nKey } from '../../../i18n';

export type ScheduleLine = {
  /** Etiqueta del día (ya resuelta) o texto libre. */
  label: string;
  /** Franja horaria; vacío si el label ya incluye todo. */
  hours?: string;
};

const WEEKDAY_KEYS: I18nKey[] = [
  'product_modal_weekday_mon',
  'product_modal_weekday_tue',
  'product_modal_weekday_wed',
  'product_modal_weekday_thu',
  'product_modal_weekday_fri',
  'product_modal_weekday_sat',
  'product_modal_weekday_sun',
];

const DAY_ALIASES: Record<string, number> = {
  mon: 0,
  monday: 0,
  lunes: 0,
  lun: 0,
  tue: 1,
  tuesday: 1,
  martes: 1,
  mar: 1,
  wed: 2,
  wednesday: 2,
  miercoles: 2,
  miércoles: 2,
  mie: 2,
  thu: 3,
  thursday: 3,
  jueves: 3,
  jue: 3,
  fri: 4,
  friday: 4,
  viernes: 4,
  vie: 4,
  sat: 5,
  saturday: 5,
  sabado: 5,
  sábado: 5,
  sab: 5,
  sun: 6,
  sunday: 6,
  domingo: 6,
  dom: 6,
};

function normalizeDayKey(raw: string): number | null {
  const key = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!key) return null;
  if (key in DAY_ALIASES) return DAY_ALIASES[key];
  const n = Number(key);
  if (Number.isInteger(n) && n >= 0 && n <= 6) return n;
  if (Number.isInteger(n) && n >= 1 && n <= 7) return n === 7 ? 6 : n - 1;
  return null;
}

function formatHours(open: unknown, close: unknown): string | undefined {
  const a = typeof open === 'string' ? open.trim() : '';
  const b = typeof close === 'string' ? close.trim() : '';
  if (a && b) return `${a} – ${b}`;
  if (a) return a;
  return undefined;
}

function lineFromRecord(
  row: Record<string, unknown>,
  dayLabel: (index: number) => string,
): ScheduleLine | null {
  const dayRaw =
    (typeof row.day === 'string' && row.day) ||
    (typeof row.weekday === 'string' && row.weekday) ||
    (typeof row.name === 'string' && row.name) ||
    (typeof row.label === 'string' && row.label) ||
    '';
  const dayIndex = normalizeDayKey(dayRaw);
  const label = dayIndex != null ? dayLabel(dayIndex) : dayRaw.trim();
  const hours =
    formatHours(row.open, row.close) ||
    formatHours(row.from, row.to) ||
    formatHours(row.start, row.end) ||
    (typeof row.hours === 'string' ? row.hours.trim() : '') ||
    (typeof row.time === 'string' ? row.time.trim() : '') ||
    (typeof row.schedule === 'string' ? row.schedule.trim() : '');
  if (!label && !hours) return null;
  if (!hours) return { label: label || String(row.value ?? '').trim() };
  return { label: label || hours, hours: label ? hours : undefined };
}

/**
 * Interpreta `PickupBranch.schedule` (texto libre o JSON) sin inventar sedes.
 * Si no se puede estructurar, devuelve una sola línea con el texto crudo.
 */
export function parsePickupSchedule(
  schedule: string,
  dayLabel: (weekdayIndex: number) => string,
): ScheduleLine[] {
  const raw = schedule?.trim() ?? '';
  if (!raw) return [];

  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const lines: ScheduleLine[] = [];
      for (const item of parsed) {
        if (typeof item === 'string' && item.trim()) {
          lines.push({ label: item.trim() });
          continue;
        }
        if (item && typeof item === 'object') {
          const line = lineFromRecord(item as Record<string, unknown>, dayLabel);
          if (line) lines.push(line);
        }
      }
      if (lines.length) return lines;
    }
    if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      const lines: ScheduleLine[] = [];
      for (const [key, value] of Object.entries(obj)) {
        const dayIndex = normalizeDayKey(key);
        const label = dayIndex != null ? dayLabel(dayIndex) : key;
        if (typeof value === 'string' && value.trim()) {
          lines.push({ label, hours: value.trim() });
        } else if (value && typeof value === 'object') {
          const nested = lineFromRecord(
            { day: key, ...(value as Record<string, unknown>) },
            dayLabel,
          );
          if (nested) lines.push(nested);
        }
      }
      if (lines.length) return lines;
    }
  } catch {
    // texto libre
  }

  const split = raw
    .split(/\r?\n|;/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (split.length > 1) {
    return split.map((line) => {
      const m = line.match(/^([^:：]+)[:：]\s*(.+)$/);
      if (m) {
        const dayIndex = normalizeDayKey(m[1]);
        return {
          label: dayIndex != null ? dayLabel(dayIndex) : m[1].trim(),
          hours: m[2].trim(),
        };
      }
      return { label: line };
    });
  }

  return [{ label: raw }];
}

export function weekdayLabelKey(index: number): I18nKey {
  return WEEKDAY_KEYS[Math.max(0, Math.min(6, index))] ?? 'product_modal_weekday_mon';
}
