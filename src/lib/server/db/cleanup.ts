import type { CrowdGraderRepository } from './repository.js';

export const DEFAULT_CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours

let cleanupTimer: ReturnType<typeof setInterval> | null = null;

/**
 * Starts a single periodic background timer to purge expired member and admin sessions.
 * Calls `.unref()` so the interval never blocks graceful container shutdown (SIGTERM).
 */
export function ensureSessionCleanupStarted(
	repo: CrowdGraderRepository,
	intervalMs: number = DEFAULT_CLEANUP_INTERVAL_MS
): void {
	if (cleanupTimer !== null) return;

	const runCleanup = () => {
		try {
			repo.cleanupExpiredSessions();
		} catch {
			// Ignore transient SQLite busy errors; next tick will retry
		}
	};

	runCleanup();
	cleanupTimer = setInterval(runCleanup, intervalMs);
	cleanupTimer.unref();
}

export function stopSessionCleanupForTests(): void {
	if (cleanupTimer !== null) {
		clearInterval(cleanupTimer);
		cleanupTimer = null;
	}
}
