import { describe, expect, it } from 'vitest';
import { RateLimiter } from './rate-limit.js';

describe('RateLimiter', () => {
	it('blocks attempts after exceeding maxAttempts within window and recovers after window expiry', () => {
		const limiter = new RateLimiter({ maxAttempts: 3, windowMs: 10_000 });
		const t0 = 1_000_000;

		expect(limiter.check('ip1', t0).allowed).toBe(true);
		expect(limiter.record('ip1', t0).allowed).toBe(true); // 1
		expect(limiter.record('ip1', t0 + 1000).allowed).toBe(true); // 2
		expect(limiter.record('ip1', t0 + 2000).allowed).toBe(true); // 3 (limit reached)

		const blocked = limiter.check('ip1', t0 + 3000);
		expect(blocked.allowed).toBe(false);
		expect(blocked.retryAfterSeconds).toBe(7);

		// Different key remains unaffected
		expect(limiter.check('ip2', t0 + 3000).allowed).toBe(true);

		// After window passes, key is allowed again
		expect(limiter.check('ip1', t0 + 10_001).allowed).toBe(true);
	});

	it('resets a key explicitly on successful authentication', () => {
		const limiter = new RateLimiter({ maxAttempts: 2, windowMs: 60_000 });
		limiter.record('ip1', 1000);
		limiter.record('ip1', 2000);
		expect(limiter.check('ip1', 3000).allowed).toBe(false);

		limiter.reset('ip1');
		expect(limiter.check('ip1', 3000).allowed).toBe(true);
	});
});
