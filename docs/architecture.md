# Technische Architektur & Datenmodell

Dieses Dokument spezifiziert die Systemarchitektur, den Tech-Stack, das SQLite-Datenbankschema, die Normalisierungsregeln sowie die Schnittstellen und Konfigurationsparameter.

---

## 1. Systemübersicht

```mermaid
flowchart LR
    subgraph Client["Smartphone / Admin-Browser"]
        UI["Mobile Web-UI (SSR + leichtes JS)"]
        Norm["Geteiltes TS-Modul: Normalisierung & SHA-256 Pre-Hash"]
    end

    subgraph Proxy["Reverse Proxy (Caddy / Nginx)"]
        TLS["HTTPS / TLS Terminierung"]
    end

    subgraph Container["Docker-Container (Node.js / SvelteKit)"]
        App["Web-Server & API"]
        Rate["Rate Limiter"]
        Crypto["HMAC-SHA256 Peppering & Sessions"]
        SQLite[("SQLite DB (WAL-Modus, Volume)")]
    end

    UI --> Norm
    Norm -- "HTTPS (nur Pre-Hashes / Votes)" --> TLS
    TLS --> App
    App --> Rate
    App --> Crypto
    Crypto --> SQLite
```

### Warum TypeScript Full-Stack (Empfehlung: SvelteKit) + SQLite?

1. **Geteilter Normalisierungs- & Pre-Hash-Code:** Der kritischste technische Fehlerpunkt bei gehashten Mitglieder-Logins sind Abweichungen zwischen Import-Normalisierung (Admin-Browser) und Login-Normalisierung. Durch ein einziges geteiltes TypeScript-Modul (`src/lib/shared/member-hash.ts`) führen CSV-Import und Mitglieder-Login **garantiert denselben Code** aus.
2. **Ultraschnelle mobile Ladezeiten:** Mit Server-Side Rendering (SSR) lädt `/r/42` nach dem QR-Scan in einem einzigen Roundtrip ohne schweres SPA-Bundle.
3. **Wartungsarmer Single-Container-Betrieb:** SvelteKit (`adapter-node`) + `better-sqlite3` (oder `drizzle-orm` mit `better-sqlite3`) laufen in einem einzelnen Docker-Container mit ~50–80 MB RAM und genau einer persistenten SQLite-Datei.
4. *(Alternative)*: Falls später bewusst auf ein Framework verzichtet werden soll, lässt sich derselbe Entwurf auch mit **Hono + Node/Bun + schlankem Vanilla-TS/HTMX** umsetzen – das Datenmodell, die Endpunkte und die Kryptografie bleiben unverändert.

---

## 2. Datenmodell (SQLite)

SQLite wird mit `PRAGMA journal_mode = WAL;` und `PRAGMA foreign_keys = ON;` betrieben.

```mermaid
erDiagram
    cycles ||--o{ tag_epochs : "hat Einzel-Resets"
    cycles ||--o{ votes : "enthält"
    allowed_members ||..o{ member_sessions : "prüft bei Vote"

    cycles {
        INTEGER id PK
        TEXT label
        TEXT started_at
        TEXT archived_at
        INTEGER is_active
    }

    tag_epochs {
        INTEGER cycle_id PK,FK
        INTEGER tag_id PK
        INTEGER current_epoch
        TEXT updated_at
    }

    allowed_members {
        TEXT member_hash PK
        TEXT synced_at
    }

    votes {
        INTEGER id PK
        INTEGER cycle_id FK
        INTEGER tag_id
        INTEGER tag_epoch
        TEXT voter_key
        INTEGER grade_index
        TEXT created_at
        TEXT updated_at
    }

    member_sessions {
        TEXT session_id_hash PK
        TEXT member_hash
        TEXT created_at
        TEXT last_seen_at
        TEXT expires_at
    }

    admin_sessions {
        TEXT session_id_hash PK
        TEXT created_at
        TEXT expires_at
    }
```

### SQL-Schema-Entwurf

```sql
-- Umschraub-Zyklen (genau ein Zyklus hat is_active = 1)
CREATE TABLE cycles (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    label       TEXT NOT NULL,                          -- z. B. "Umschrauben 10/2026"
    started_at  TEXT NOT NULL DEFAULT (datetime('now')),
    archived_at TEXT,                                   -- NULL solange aktiv
    is_active   INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1))
);
CREATE UNIQUE INDEX idx_cycles_single_active ON cycles(is_active) WHERE is_active = 1;

-- Notfall-Einzel-Resets pro Schild innerhalb eines Zyklus (Default-Epoche ohne Eintrag = 0)
CREATE TABLE tag_epochs (
    cycle_id      INTEGER NOT NULL REFERENCES cycles(id) ON DELETE CASCADE,
    tag_id        INTEGER NOT NULL,
    current_epoch INTEGER NOT NULL DEFAULT 0,
    updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (cycle_id, tag_id)
);

-- Erlaubte Vereinsmitglieder (ausschließlich zweifach gehasht – keine Klartext-PII!)
CREATE TABLE allowed_members (
    member_hash TEXT PRIMARY KEY,                       -- HMAC-SHA256(MEMBER_PEPPER, pre_hash)
    synced_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Abgegebene Bewertungen
CREATE TABLE votes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    cycle_id    INTEGER NOT NULL REFERENCES cycles(id) ON DELETE CASCADE,
    tag_id      INTEGER NOT NULL,
    tag_epoch   INTEGER NOT NULL DEFAULT 0,
    voter_key   TEXT NOT NULL,                          -- HMAC-SHA256(VOTE_PEPPER, member_hash + ":" + cycle_id)
    grade_index INTEGER NOT NULL,                       -- 0..N (Index auf konfigurierter UIAA-Skala)
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (cycle_id, tag_id, tag_epoch, voter_key)
);
CREATE INDEX idx_votes_lookup ON votes(cycle_id, tag_id, tag_epoch);

-- Langfristige Mitglieder-Sessions (Cookie speichert Klartext-Token, DB nur SHA-256-Hash)
CREATE TABLE member_sessions (
    session_id_hash TEXT PRIMARY KEY,
    member_hash     TEXT NOT NULL,                      -- absichtlich kein CASCADE, damit Re-Sync Sessions validierbar hält
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    last_seen_at    TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at      TEXT NOT NULL
);
CREATE INDEX idx_member_sessions_expires ON member_sessions(expires_at);

-- Kurzlebige Admin-Sessions
CREATE TABLE admin_sessions (
    session_id_hash TEXT PRIMARY KEY,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at      TEXT NOT NULL
);
```

### Design-Hinweise zum Schema

* **Stimmen-Eindeutigkeit:** Der `UNIQUE (cycle_id, tag_id, tag_epoch, voter_key)`-Constraint garantiert auf Datenbankebene, dass jedes Mitglied eine Route im aktuellen Zyklus (und aktueller Schild-Epoche) nur einmal bewerten kann. Ein erneutes Bewerten nutzt `INSERT ... ON CONFLICT DO UPDATE` (UPSERT).
* **Mitglieder-Austritt & Re-Sync:** Wird `allowed_members` bei einem CSV-Sync atomar in einer Transaktion ersetzt, bleiben bestehende Stimmen ausgetretener Mitglieder im laufenden Zyklus statistisch erhalten. Bei jeder neuen Stimmabgabe prüft der Server jedoch zusätzlich, ob `member_hash` weiterhin in `allowed_members` existiert – ausgetretene Mitglieder können also sofort keine neuen Stimmen mehr abgeben, auch falls ihr Cookie noch gültig wäre.
* **Notfall-Einzel-Reset:** Ein Einzel-Reset von Schild `#42` erhöht einfach `tag_epochs.current_epoch` für `(active_cycle_id, 42)` um `+1`. Alte Stimmen bleiben archiviert und die Route startet sofort bei `0`.

---

## 3. Normalisierungs-Spezifikation (DAV-Mitgliedsnummer & Nachname)

Um Frust durch abweichende Schreibweisen zwischen DAV-Mitgliederverwaltung und Smartphone-Eingabe auszuschließen, wird **sowohl beim CSV-Import als auch beim Login** exakt folgende Normalisierungs-Pipeline angewandt:

### 3.1 Mitgliedsnummer (`normalizeMemberNumber`)

DAV-Mitgliedsnummern haben häufig Formate wie `123-00-012345`, `123/00/12345` oder nur die interne Endnummer `012345` / `12345`.

1. Whitespace entfernen (`trim`).
2. Falls konfiguriertes Modus-Verhalten `last_segment` (Standard):
   * Enthält der String Trennzeichen (`-`, `/`, `.`, Leerzeichen), wird das **letzte Segment** verwendet (z. B. `123-00-012345` → `012345`).
   * Andernfalls werden nur Ziffern extrahiert und – falls die Ziffernfolge länger als `MEMBER_ID_DIGITS` (Standard: `6`) ist – die **letzten `MEMBER_ID_DIGITS` Ziffern** genommen (z. B. `12300012345` → `012345`).
3. Alle Nicht-Ziffern entfernen (`[^0-9]`).
4. **Führende Nullen entfernen** (`^0+`), sofern danach mindestens eine Ziffer bleibt (`00042` → `42`, `0000` → `0`).
5. Validierung: Muss mindestens 1 Ziffer enthalten.

> **Effekt:** Egal ob in der CSV `123-00-004512` steht und das Mitglied `4512`, `004512` oder `123-00-004512` eintippt – alle Eingaben ergeben identisch **`4512`**.

### 3.2 Nachname (`normalizeLastName`)

1. Unicode-Normalisierung auf **NFC**, `trim()`, Umwandlung in **Kleinschreibung** (`toLocaleLowerCase('de-DE')`).
2. Deutsche Sonderzeichen eindeutig umschreiben:
   * `ä` → `ae`, `ö` → `oe`, `ü` → `ue`, `ß` → `ss`
3. Übrige Diakritika/Akzente über Unicode-NFD-Dekomposition entfernen (z. B. `é` → `e`, `č` → `c`, `ł` → `l`).
4. Alle Zeichen außer ASCII-Buchstaben `a-z` entfernen (entfernt Leerzeichen, Bindestriche, Punkte, Apostrophe).

| Eingabe (CSV oder Login) | Normalisiert |
| --- | --- |
| `Müller` / `Mueller` / `MÜLLER` | `mueller` |
| `Weiß` / `Weiss` | `weiss` |
| `Meier-Schmidt` / `Meier Schmidt` | `meierschmidt` |
| `von der Heide` / `Von der Heide` | `vonderheide` |
| `André` / `Andre` | `andre` |

### 3.3 Pre-Hash-Berechnung (Client & Server identisch)

```ts
const canonicalInput = `dav-cg:v1:${normalizedNumber}:${normalizedLastName}`;
const preHashHex = sha256Hex(canonicalInput); // via Web Crypto API (crypto.subtle.digest)
```

> **Kollisionsprüfung beim CSV-Import:** Der Admin-Browser prüft vor dem Upload automatisch, ob zwei unterschiedliche Zeilen der CSV denselben `preHashHex` erzeugen (extrem selten, z. B. falls eine Sektion identische Endnummern in zwei verschiedenen Ortsgruppen mit demselben Nachnamen hätte). Falls ja, wird eine klare Warnung angezeigt und `MEMBER_ID_DIGITS` bzw. das Parsing-Format kann angepasst werden.

---

## 4. Routen & API-Übersicht

### Öffentliche & Mitglieder-Routen

| Methode & Pfad | Zugriff | Beschreibung |
| --- | --- | --- |
| `GET /` | Öffentlich | Startseite mit Schild-Nummer-Eingabe, aktuellem Zyklus & Login-Status |
| `GET /r/:tagId` | Öffentlich | Routenseite mit Median, Durchschnitt, Histogramm + Bewertungs-/Login-Block |
| `POST /api/auth/login` | Öffentlich (Rate-Limited) | Nimmt `preHash` entgegen, prüft `HMAC(preHash)` gegen `allowed_members`, setzt Session-Cookie |
| `POST /api/auth/logout` | Mitglied | Löscht Session in DB und Cookie |
| `PUT /api/routes/:tagId/vote` | Mitglied | Speichert oder aktualisiert eigene UIAA-Bewertung (`gradeIndex`) für den aktiven Zyklus |
| `DELETE /api/routes/:tagId/vote` | Mitglied | Zieht eigene Bewertung für diese Route im aktiven Zyklus zurück |
| `GET /health` | Öffentlich | Healthcheck für Docker / Monitoring (prüft SQLite-Zugriff) |

### Admin-Routen

| Methode & Pfad | Zugriff | Beschreibung |
| --- | --- | --- |
| `GET /admin` | Admin | Admin-Dashboard (oder Admin-Login-Maske) |
| `POST /api/admin/login` | Öffentlich (Rate-Limited) | Prüft zentrales Admin-Passwort, setzt kurzlebiges Admin-Session-Cookie |
| `POST /api/admin/logout` | Admin | Beendet Admin-Session |
| `POST /api/admin/cycles` | Admin | Archiviert aktiven Zyklus und startet neuen Umschraub-Zyklus |
| `POST /api/admin/cycles/:id/reactivate` | Admin | Reaktiviert einen archivierten Zyklus (Notfall-Undo) |
| `GET /api/admin/cycles/stats` | Admin | Aggregierte, anonyme Statistiken aller Zyklen |
| `POST /api/admin/tags/:tagId/reset` | Admin | Erhöht `tag_epoch` für eine einzelne Schild-ID im aktiven Zyklus |
| `PUT /api/admin/members/sync` | Admin | Empfängt Liste von `preHashes`, berechnet `HMAC(MEMBER_PEPPER, preHash)` und ersetzt `allowed_members` atomar |
| `GET /admin/qr-print` | Admin | Druckfertige QR-Code-Sticker-Ansicht (`?from=1&to=100&size=40`) |

---

## 5. Konfigurationsparameter (`.env`)

Alle sektionsspezifischen Einstellungen werden per Umgebungsvariablen gesteuert:

| Variable | Pflicht | Beispiel / Default | Beschreibung |
| --- | :---: | --- | --- |
| `PUBLIC_BASE_URL` | Ja | `https://grad.dav-beispiel.de` | Basis-URL für QR-Code-Generierung & Origin-Checks |
| `SECTION_NAME` | Ja | `DAV Sektion Musterstadt` | Anzeigename im Header |
| `SECTION_NUMBER` | Nein | `123` | 3-stellige DAV-Sektionsnummer (für Eingabehinweise im Login-Formular) |
| `MEMBER_PEPPER` | Ja | *(64-Zeichen Zufalls-Hex)* | Geheimer HMAC-Key für `allowed_members` (niemals ändern ohne Re-Sync!) |
| `VOTE_PEPPER` | Ja | *(64-Zeichen Zufalls-Hex)* | Geheimer HMAC-Key für `voter_key` in `votes` |
| `ADMIN_PASSWORD_HASH` | Ja | *(Argon2id/scrypt-Hash)* | Hash des zentralen Admin-Passworts |
| `DATABASE_PATH` | Nein | `/data/crowd-grader.sqlite` | Pfad zur SQLite-Datenbankdatei im Docker-Volume |
| `MAX_TAG_ID` | Nein | `150` | Höchste zulässige Schild-Nummer (`1..MAX_TAG_ID`) |
| `UIAA_MIN_GRADE` | Nein | `3` | Unterster auswählbarer UIAA-Grad |
| `UIAA_MAX_GRADE` | Nein | `10+` | Oberster auswählbarer UIAA-Grad |
| `MIN_CONFIDENCE_VOTES` | Nein | `3` | Ab dieser Stimmenzahl verschwindet das „Vorläufig“-Badge |
| `MEMBER_ID_DIGITS` | Nein | `6` | Anzahl relevanter Endziffern (falls ohne Trennzeichen eingegeben) |
| `MEMBER_ID_MODE` | Nein | `last_segment` | `last_segment` (Standard für `SSS-OO-NNNNNN`) oder `last_digits` |
| `SESSION_TTL_DAYS` | Nein | `180` | Gültigkeitsdauer der Mitglieder-Session in Tagen |
| `IMPRINT_URL` | Nein | `https://dav-beispiel.de/impressum` | Link zum Vereins-Impressum im Footer |
| `PRIVACY_URL` | Nein | `https://dav-beispiel.de/datenschutz` | Link zur Datenschutzerklärung im Footer |
