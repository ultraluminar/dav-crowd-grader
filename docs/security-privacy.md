# Sicherheits- & Datenschutzkonzept (DSGVO)

Obwohl die App nur Kletterrouten-Bewertungen verarbeitet, nutzt sie Vereinsmitgliedsdaten zur Zugangskontrolle. Dieses Dokument stellt sicher, dass dabei weder personenbezogene Klartextdaten auf dem Server landen noch triviale Missbrauchsangriffe funktionieren.

---

## 1. Bedrohungsmodell (Threat Model)

| Risiko / Szenario | Auswirkung | Gegenmaßnahme im Konzept |
| --- | --- | --- |
| **1. Datenbank-Leak (Backup/Server-Kompromittierung)** | Angreifer erbeutet die SQLite-Datei und versucht, über Wörterbücher deutscher Nachnamen + 4–6-stellige Nummern echte Mitglieder zu rekonstruieren. | **Server-seitiges HMAC-SHA256-Peppering (`MEMBER_PEPPER`)** außerhalb der Datenbank (nur in Umgebungsvariable). Ohne den Pepper ist ein Offline-Brute-Force gegen den DB-Dump praktisch unmöglich. |
| **2. „Lustiger Teenager“ im Jugendtraining (Online-Brute-Force)** | Jemand kennt Nachnamen von Vereinsmitgliedern und probiert fortlaufende Endziffern durch, um fremde Stimmen abzugeben oder eine Route zu trollen. | **Strenges Rate-Limiting** auf `/api/auth/login` (z. B. max. 5 Fehlversuche pro 15 Min. pro IP + Exponentieller Backoff), generische Fehlermeldung ohne Hinweis ob Nummer oder Name falsch war, sowie robuster **Median** statt bloßem Durchschnitt. |
| **3. Klartext-Mitgliederliste auf Webserver / in Logs** | Vereins-CSV mit tausenden Klartextdaten liegt versehentlich im `/tmp`-Ordner, in Nginx-Logs oder Backups. | **Client-seitiges Pre-Hashing im Admin-Browser:** Die CSV wird ausschließlich im Browser gelesen und in SHA-256-Pre-Hashes umgewandelt. Klartext verlässt den Vereins-PC nie. Auch beim regulären Login sendet der Browser nur den `preHash`. |
| **4. Profilbildung über Saisons hinweg** | Jemand mit DB-Zugriff könnte nachvollziehen, welche Routen ein bestimmter `member_hash` über Jahre hinweg geklettert ist. | **Zyklus-gebundener `voter_key`:** Stimmen speichern `HMAC-SHA256(VOTE_PEPPER, member_hash + ":" + cycle_id)`. Dadurch lassen sich Stimmen nicht einmal zwischen zwei Umschraub-Zyklen verknüpfen. |
| **5. Unbefugter Admin-Zugriff / versehentlicher Reset** | Dritte lösen Resets aus oder manipulieren Mitgliederlisten. | Starkes Admin-Passwort (Argon2id/scrypt-Hash in `.env`), strenges Login-Rate-Limiting, kurzlebige Admin-Session (z. B. 2 Stunden), CSRF-Schutz und Archivierung statt harter Löschung (Undo möglich). |
| **6. Ausgetretene Mitglieder mit altem Cookie** | Ehemaliges Mitglied hat noch ein 180-Tage-Cookie auf dem Handy. | Vor jeder Stimmabgabe (`PUT`/`DELETE`) prüft der Server, ob `member_hash` weiterhin in `allowed_members` enthalten ist. |

---

## 2. 2-Stufen-Hashing-Ablauf (Zero-PII-Server)

```mermaid
sequenceDiagram
    participant Admin as Admin-Browser (Vereins-PC)
    participant Member as Mitglied-Smartphone
    participant Server as WebApp-Server
    participant DB as SQLite DB

    Note over Admin,DB: 1. Mitglieder-Sync (Klartext bleibt lokal im Browser)
    Admin->>Admin: CSV einlesen, normalisieren & SHA-256 Pre-Hash berechnen
    Admin->>Server: PUT /api/admin/members/sync (nur Liste der preHashes über HTTPS)
    Server->>Server: memberHash = HMAC-SHA256(MEMBER_PEPPER, preHash)
    Server->>DB: Atomarer Austausch von allowed_members

    Note over Member,DB: 2. Mitglieder-Login & Bewertung
    Member->>Member: Eingabe normalisieren & SHA-256 Pre-Hash berechnen
    Member->>Server: POST /api/auth/login (nur preHash über HTTPS)
    Server->>Server: Rate-Limit prüfen + HMAC-SHA256(MEMBER_PEPPER, preHash)
    Server->>DB: Existiert memberHash in allowed_members?
    DB-->>Server: Ja
    Server->>DB: Session anlegen (SHA-256 des Session-Tokens)
    Server-->>Member: HttpOnly, Secure, SameSite=Lax Session-Cookie

    Member->>Server: PUT /api/routes/42/vote (gradeIndex)
    Server->>Server: Session & allowed_members prüfen
    Server->>Server: voterKey = HMAC-SHA256(VOTE_PEPPER, memberHash + ":" + cycleId)
    Server->>DB: UPSERT votes (cycle_id, tag_id, tag_epoch, voter_key, grade_index)
```

### Wichtige kryptografische Details

* **Warum zwei getrennte Pepper (`MEMBER_PEPPER` und `VOTE_PEPPER`)?** Trennung der Aufgabenbereiche: Selbst wenn `member_hash` geleakt würde, lässt sich ohne `VOTE_PEPPER` kein `voter_key` in `votes` ableiten.
* **Domain-Separation im Pre-Hash:** Das feste Präfix `dav-cg:v1:` verhindert Kollisionen mit etwaigen anderen SHA-256-Hashes und erlaubt spätere Versionierung (`v2`).
* **Kein Klartext im Netzwerk:** Da auch das Mitglieds-Smartphone den `preHash` clientseitig über die Web Crypto API berechnet (HTTPS ist dafür zwingend, da `crypto.subtle` einen Secure Context erfordert), tauchen Nachname und Mitgliedsnummer weder in Reverse-Proxy-Logs noch im Server-RAM auf. *(Falls ein extrem alter Browser ohne `crypto.subtle` genutzt würde, zeigt die UI einen klaren Hinweis, dass ein aktueller Browser über HTTPS benötigt wird.)*
* **Session-Token-Speicherung:** Das Session-Cookie enthält einen kryptografisch zufälligen 256-Bit-Token (`32 Bytes`). In der SQLite-Tabelle `member_sessions` wird **nur der SHA-256-Hash** dieses Tokens gespeichert – ein DB-Dump ermöglicht also kein Session-Hijacking.

---

## 3. Web-Sicherheit & Härtung

* **Cookies:** `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`.
* **CSRF-Schutz:** Kombination aus `SameSite=Lax` + serverseitiger Prüfung von `Origin` / `Referer`-Header gegen `PUBLIC_BASE_URL` bei allen schreibenden Anfragen (`POST`, `PUT`, `DELETE`).
* **Rate Limiting:**
  * `/api/auth/login`: max. 5 Fehlversuche pro 15 Minuten pro Client-IP (zusätzlich weiches globales Limit gegen verteilte Scans).
  * `/api/admin/login`: max. 3 Fehlversuche pro 15 Minuten pro Client-IP.
  * `/api/routes/:tagId/vote`: max. 30 Schreibvorgänge pro Minute pro Session (verhindert unnötigen DB-Spam).
  * *Reverse-Proxy-Hinweis:* `X-Forwarded-For` darf nur vom vertrauenswürdigen lokalen Reverse Proxy akzeptiert werden, um IP-Spoofing zu verhindern.
* **Security Headers:** `Content-Security-Policy` (streng, keine externen Skripte/Tracker/Fonts!), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`.
* **Eingabevalidierung:** Strikte Typ- und Bereichsprüfung für `tagId` (`1..MAX_TAG_ID`) und `gradeIndex` (`0..grades.length - 1`). Parametrisierte SQL-Queries ohne String-Konkatenation.

---

## 4. DSGVO-Einordnung & Vereins-Datenschutz

### Ehrliche rechtliche Bewertung: Pseudonymisierung statt „100 % anonym“

Auch wenn auf dem Server **keinerlei Klartextdaten** liegen, gilt ein Hash aus Mitgliedsnummer + Nachname im Sinne der DSGVO (Art. 4 Nr. 5) rechtlich als **pseudonymisiertes Datum**, solange die DAV-Sektion die ursprüngliche Mitgliederliste besitzt und theoretisch eine Zuordnung herstellen könnte.

Gleichzeitig setzt dieses Design den DSGVO-Grundsatz der **Datenminimierung und Privacy by Design (Art. 5 & Art. 25 DSGVO)** vorbildlich um:

* **Keine Drittanbieter / kein Tracking:** Keine externen Fonts, keine Analytics-Skripte, keine Werbe-Cookies.
* **Notwendiges Session-Cookie:** Das Login-Cookie ist technisch unbedingt erforderlich für die angeforderte Funktion „Bewertung abgeben“ (§ 25 Abs. 2 Nr. 2 TDDDG) – ein nerviger Cookie-Banner ist damit nicht erforderlich.
* **Zweckbindung & Rechtsgrundlage:**
  * Bereitstellung des Mitglieder-Abgleichs für das vereinsinterne Routenbewertungssystem auf Basis des **berechtigten Interesses des Vereins (Art. 6 Abs. 1 lit. f DSGVO)** (Verhinderung von Missbrauch und Mehrfachbewertungen im Vereinsbetrieb) sowie freiwillige Nutzung durch das Mitglied beim aktiven Login.
  * *Praxis-Tipp für den Vorstand:* Einen kurzen Absatz zur Routenbewertungs-WebApp in die bestehende Vereins-Datenschutzerklärung aufnehmen und über `PRIVACY_URL` verlinken.
* **Speicherbegrenzung & Löschung:**
  * Abgelaufene Sessions werden automatisch (z. B. täglich per Cleanup-Job) gelöscht.
  * Beim nächsten Mitglieder-CSV-Sync werden Hashes ausgetretener Mitglieder automatisch entfernt.
  * Die Stimmen selbst sind rein aggregiert sichtbar (öffentlich nur Zählwerte pro Grad) und über den zyklusgebundenen `voter_key` vom Mitgliederbestand entkoppelt.
* **Kein AVV nötig bei eigenem Betrieb:** Läuft die App auf dem eigenen Vereinsserver, entsteht kein zusätzlicher Auftragsverarbeiter; bei externem VPS-Hoster (z. B. Hetzner/Netcup) genügt der reguläre Standard-AVV des Hosters.
