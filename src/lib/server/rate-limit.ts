export interface RateLimitResult {
	allowed: boolean;
	remaining: number;
	retryAfterSeconds: number;
}

interface Bucket {
	count: number;
	resetAt: number;
}

/**
 * Memory-bounded fixed-window rate limiter designed for login brute-force and write flood protection.
 */
export class RateLimiter {
	private readonly buckets = new Map<string, Bucket>();
	private readonly maxAttempts: number;
	private readonly windowMs: number;
	private readonly maxEntries: number;

	constructor(options: { maxAttempts: number; windowMs: number; maxEntries?: number }) {
		this.maxAttempts = options.maxAttempts;
		this.windowMs = options.windowMs;
		this.maxEntries = options.maxEntries ?? 10_000;
	}

	private pruneIfNeeded(now: number): void {
		if (this.buckets.size < this.maxEntries) return;
		for (const [key, bucket] of this.buckets) {
			if (bucket.resetAt <= now) {
				this.buckets.delete(key);
			}
		}
		// If still full under flood, evict oldest entries
		if (this.buckets.size >= this.maxEntries) {
			const toEvict = Math.ceil(this.maxEntries * 0.1);
			let removed = 0;
			for (const key of this.buckets.keys()) {
				this.buckets.delete(key);
				removed++;
				if (removed >= toEvict) break;
			}
		}
	}

	check(key: string, now: number = Date.now()): RateLimitResult {
		const bucket = this.buckets.get(key);
		if (!bucket || bucket.resetAt <= now) {
			return {
				allowed: true,
				remaining: this.maxAttempts,
				retryAfterSeconds: 0
			};
		}

		if (bucket.count >= this.maxAttempts) {
			return {
				allowed: false,
				remaining: 0,
				retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
			};
		}

		return {
			allowed: true,
			remaining: this.maxAttempts - bucket.count,
			retryAfterSeconds: 0
		};
	}

	/**
	 * Records an attempt (e.g. a failed login or a write request) and returns updated quota state.
	 */
	record(key: string, now: number = Date.now()): RateLimitResult {
		this.pruneIfNeeded(now);
		const existing = this.buckets.get(key);

		if (!existing || existing.resetAt <= now) {
			this.buckets.set(key, {
				count: 1,
				resetAt: now + this.windowMs
			});
			return {
				allowed: true,
				remaining: Math.max(0, this.maxAttempts - 1),
				retryAfterSeconds: 0
			};
		}

		existing.count += 1;
		const allowed = existing.count <= this.maxAttempts;
		return {
			allowed,
			remaining: Math.max(0, this.maxAttempts - existing.count),
			retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((existing.resetAt - now) / 1000))
		};
	}

	reset(key: string): void {
		this.buckets.delete(key);
	}

	clear(): void {
		this.buckets.clear();
	}
}

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const ONE_MINUTE_MS = 60 * 1000;

/** Max 5 failed member login attempts per IP per 15 minutes */
export const memberLoginIpLimiter = new RateLimiter({
	maxAttempts: 5,
	windowMs: FIFTEEN_MINUTES_MS
});

/** Soft global cap against distributed member login brute-forcing */
export const memberLoginGlobalLimiter = new RateLimiter({
	maxAttempts: 60,
	windowMs: FIFTEEN_MINUTES_MS,
	maxEntries: 10
});

/** Max 3 failed admin login attempts per IP per 15 minutes */
export const adminLoginIpLimiter = new RateLimiter({
	maxAttempts: 3,
	windowMs: FIFTEEN_MINUTES_MS
});

/** Soft global cap against distributed admin login brute-forcing */
export const adminLoginGlobalLimiter = new RateLimiter({
	maxAttempts: 20,
	windowMs: FIFTEEN_MINUTES_MS,
	maxEntries: 10
});

/** Max 30 vote writes per minute per active session */
export const voteSessionLimiter = new RateLimiter({
	maxAttempts: 30,
	windowMs: ONE_MINUTE_MS
});
