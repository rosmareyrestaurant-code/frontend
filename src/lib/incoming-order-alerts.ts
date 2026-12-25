export const ALERT_WINDOW_MINUTES = [0, 10, 20, 30] as const;
export const ALERT_RING_SECONDS = 15;
export const ALERT_TOTAL_MINUTES = 30;

export type AlertWindowIndex = 0 | 1 | 2 | 3;

export function alertWindowIndex(value: unknown): AlertWindowIndex | null {
  return value === 0 || value === 1 || value === 2 || value === 3 ? value : null;
}

export function alertDueAt(createdAt: Date, windowIndex: AlertWindowIndex): Date {
  return new Date(createdAt.getTime() + ALERT_WINDOW_MINUTES[windowIndex] * 60_000);
}

export function alertExpiresAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + ALERT_TOTAL_MINUTES * 60_000);
}

export function getWindowField(windowIndex: AlertWindowIndex) {
  return (["cashierAlert.window0At", "cashierAlert.window10At", "cashierAlert.window20At", "cashierAlert.window30At"] as const)[windowIndex];
}

export function getWindowAcked(alert: Record<string, unknown> | null | undefined, windowIndex: AlertWindowIndex): Date | null {
  const keys = ["window0At", "window10At", "window20At", "window30At"] as const;
  const value = alert?.[keys[windowIndex]];
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function isWindowAcked(alert: Record<string, unknown> | null | undefined, windowIndex: AlertWindowIndex): boolean {
  return !!getWindowAcked(alert, windowIndex);
}

/**
 * Current discoverable window bucket by elapsed time from createdAt.
 * 0-<10m => 0, 10-<20m => 1, 20-<30m => 2, 30m+ => null (no new ring).
 * This avoids losing a window because of small polling/network delay, while
 * preventing old backlog rings after reconnect (only the current bucket is eligible).
 */
export function currentAlertWindow(createdAt: Date, now: Date): AlertWindowIndex | null {
  const elapsedMs = now.getTime() - createdAt.getTime();
  if (elapsedMs < 0) return 0;
  if (elapsedMs < 10 * 60_000) return 0;
  if (elapsedMs < 20 * 60_000) return 1;
  if (elapsedMs < 30 * 60_000) return 2;
  return null; // 30+ minutes: no new ring
}

/**
 * Returns the window index that should ring now (if any).
 * - only the CURRENT time bucket is eligible (no backlog)
 * - same window cannot ring again once acked
 * - 30+ minutes: no ring
 */
export function currentRingWindow(
  createdAt: Date,
  alert: Record<string, unknown> | null | undefined,
  now: Date,
): AlertWindowIndex | null {
  const idx = currentAlertWindow(createdAt, now);
  if (idx === null) return null;
  if (isWindowAcked(alert, idx)) return null;
  return idx;
}

export function computeNextNotifyAt(
  createdAt: Date,
  alert: Record<string, unknown> | null | undefined,
  now: Date,
): Date | null {
  const current = currentAlertWindow(createdAt, now);
  if (current !== null && !isWindowAcked(alert, current)) return alertDueAt(createdAt, current);
  // Next future bucket start (if any) that is not acked and still < 30m.
  for (const idx of [0, 1, 2] as const) {
    const due = alertDueAt(createdAt, idx);
    if (due.getTime() <= now.getTime()) continue;
    if (isWindowAcked(alert, idx)) continue;
    return due;
  }
  return null;
}

export function hasUnansweredExpired(createdAt: Date, _alert: Record<string, unknown> | null | undefined, now: Date): boolean {
  // After 30 minutes from creation: no new ring attempts, order is unanswered-expired.
  return now.getTime() >= alertExpiresAt(createdAt).getTime();
}
