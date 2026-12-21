/**
 * Sanitizes player display names for safe UI rendering and compact network payloads.
 */
export function sanitizeName(raw: unknown, fallback = 'Thief'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/[<>&"'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Validates and normalizes an input movement vector sent by a client.
 * Returns null when invalid or zero-length.
 */
export function normalizeInputVector(dx: unknown, dy: unknown): { x: number; y: number } | null {
  if (typeof dx !== 'number' || typeof dy !== 'number') return null;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  const mag = Math.hypot(dx, dy);
  if (mag < 0.05) return null;
  return { x: dx / mag, y: dy / mag };
}

/**
 * Per-session sliding-window rate limiter to protect the server from input spam.
 */
export class InputRateLimiter {
  private timestamps = new Map<string, number[]>();

  constructor(private readonly maxPerWindow = 45, private readonly windowMs = 1000) {}

  allow(sessionId: string, now = Date.now()): boolean {
    let list = this.timestamps.get(sessionId);
    if (!list) {
      list = [];
      this.timestamps.set(sessionId, list);
    }
    const cutoff = now - this.windowMs;
    while (list.length > 0 && list[0] < cutoff) {
      list.shift();
    }
    if (list.length >= this.maxPerWindow) {
      return false;
    }
    list.push(now);
    return true;
  }

  remove(sessionId: string): void {
    this.timestamps.delete(sessionId);
  }
}
