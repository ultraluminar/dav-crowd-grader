export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS cycles (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    label       TEXT NOT NULL,
    started_at  TEXT NOT NULL DEFAULT (datetime('now')),
    archived_at TEXT,
    is_active   INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cycles_single_active
    ON cycles(is_active) WHERE is_active = 1;

CREATE TABLE IF NOT EXISTS tag_epochs (
    cycle_id      INTEGER NOT NULL REFERENCES cycles(id) ON DELETE CASCADE,
    tag_id        INTEGER NOT NULL,
    current_epoch INTEGER NOT NULL DEFAULT 0,
    updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (cycle_id, tag_id)
);

CREATE TABLE IF NOT EXISTS allowed_members (
    member_hash TEXT PRIMARY KEY,
    synced_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS votes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    cycle_id    INTEGER NOT NULL REFERENCES cycles(id) ON DELETE CASCADE,
    tag_id      INTEGER NOT NULL,
    tag_epoch   INTEGER NOT NULL DEFAULT 0,
    voter_key   TEXT NOT NULL,
    grade_index INTEGER NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (cycle_id, tag_id, tag_epoch, voter_key)
);

CREATE INDEX IF NOT EXISTS idx_votes_lookup
    ON votes(cycle_id, tag_id, tag_epoch);

CREATE TABLE IF NOT EXISTS member_sessions (
    session_id_hash TEXT PRIMARY KEY,
    member_hash     TEXT NOT NULL,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    last_seen_at    TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_member_sessions_expires
    ON member_sessions(expires_at);

CREATE TABLE IF NOT EXISTS admin_sessions (
    session_id_hash TEXT PRIMARY KEY,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires
    ON admin_sessions(expires_at);
`;

export function buildDefaultCycleLabel(date: Date = new Date()): string {
	const month = String(date.getUTCMonth() + 1).padStart(2, '0');
	const year = date.getUTCFullYear();
	return `Umschrauben ${month}/${year}`;
}
