/**
 * Local calendar date helpers (YYYY-MM-DD) free from UTC midnight drift.
 */

export function formatLocalDateKey(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getTodayDateKey(): string {
  return formatLocalDateKey(new Date());
}

export function getTodayLocalKey(date = new Date()): string {
  return formatLocalDateKey(date);
}

export function parseLocalDateKey(dateKey: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) {
    const parsed = new Date(dateKey);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  return new Date(year, month, day);
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const d = parseLocalDateKey(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return formatLocalDateKey(d);
}

export function isValidDateKey(dateKey: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const parsed = parseLocalDateKey(dateKey);
  return formatLocalDateKey(parsed) === dateKey;
}

export function formatDateLabel(dateKey: string, todayKey = getTodayDateKey()): string {
  if (dateKey === todayKey) return 'Today';
  if (dateKey === shiftDateKey(todayKey, -1)) return 'Yesterday';
  const d = parseLocalDateKey(dateKey);
  const currentYear = parseLocalDateKey(todayKey).getFullYear();
  if (d.getFullYear() !== currentYear) {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function formatFullDateLabel(dateKey: string, todayKey = getTodayDateKey()): string {
  const d = parseLocalDateKey(dateKey);
  const formatted = d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  if (dateKey === todayKey) return `Today · ${formatted}`;
  if (dateKey === shiftDateKey(todayKey, -1)) return `Yesterday · ${formatted}`;
  return formatted;
}
