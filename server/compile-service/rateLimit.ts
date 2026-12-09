export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
}

export class IpRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly now: () => number;

  constructor(opts: { windowMs?: number; maxRequests?: number; now?: () => number } = {}) {
    this.windowMs = opts.windowMs ?? 60_000;
    this.maxRequests = opts.maxRequests ?? 20;
    this.now = opts.now ?? (() => Date.now());
  }

  check(ip: string): RateLimitResult {
    const t = this.now();
    const cutoff = t - this.windowMs;
    const list = (this.hits.get(ip) ?? []).filter((ts) => ts > cutoff);

    if (list.length >= this.maxRequests) {
      const oldest = list[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - t) / 1000));
      this.hits.set(ip, list);
      return { allowed: false, retryAfterSec };
    }

    list.push(t);
    this.hits.set(ip, list);

    // Opportunistic prune to avoid unbounded map growth under many unique IPs.
    if (this.hits.size > 1000) {
      for (const [key, stamps] of this.hits) {
        if (stamps.every((ts) => ts <= cutoff)) this.hits.delete(key);
      }
    }

    return { allowed: true, retryAfterSec: 0 };
  }
}
