# Betrieb, Self-Hosting & Vereins-Workflows

Dieses Dokument beschreibt das Docker-Deployment, Backups sowie die wiederkehrenden Abläufe für Ehrenamtliche im Vereinsalltag.

---

## 1. Deployment mit Docker Compose

Die Anwendung wird als einzelner leichtgewichtiger Docker-Container betrieben. Die SQLite-Datenbank liegt auf einem persistenten Volume. Ein vorgeschalteter Reverse Proxy (z. B. **Caddy** mit automatischem Let's-Encrypt-Zertifikat) sorgt für HTTPS.

### Beispiel `compose.yaml`

```yaml
services:
  crowd-grader:
    image: ghcr.io/ultraluminar/dav-crowd-grader:latest
    restart: unless-stopped
    env_file:
      - .env
    environment:
      - NODE_ENV=production
      - DATABASE_PATH=/data/crowd-grader.sqlite
      - TRUST_PROXY=true
      - PROTOCOL_HEADER=x-forwarded-proto
      - HOST_HEADER=x-forwarded-host
      - ADDRESS_HEADER=x-forwarded-for
      - BODY_SIZE_LIMIT=10M
    volumes:
      - grader-data:/data
    expose:
      - "3000"

  caddy:
    image: caddy:2-alpine
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy-data:/data
      - caddy-config:/config
    depends_on:
      - crowd-grader

volumes:
  grader-data:
  caddy-data:
  caddy-config:
```

> Der Container bringt bereits einen integrierten `HEALTHCHECK` gegen `/health` mit (`Dockerfile`), sodass im Compose-File kein separates `wget`-Kommando nötig ist.

### Beispiel `Caddyfile`

```caddyfile
grad.dav-beispiel.de {
    reverse_proxy crowd-grader:3000
}
```

> **Voraussetzung HTTPS:** Die Web Crypto API (`crypto.subtle`) im Browser, über die das lokale Pre-Hashing läuft, funktioniert ausschließlich über HTTPS (oder `localhost` in der Entwicklung). Deshalb muss im Produktivbetrieb zwingend TLS aktiv sein.

---

## 2. Backup & Wiederherstellung

Da der gesamte Zustand in einer einzigen SQLite-Datei liegt (`/data/crowd-grader.sqlite`), ist das Backup extrem simpel. Im WAL-Modus sollte die Datei **nicht** einfach per `cp` im laufenden Schreibbetrieb kopiert werden, sondern sauber per SQLite-Backup-Befehl:

```bash
# Konsistentes Online-Backup (z. B. täglich per Cronjob im Compose-Verzeichnis)
docker compose exec -T crowd-grader sqlite3 /data/crowd-grader.sqlite \
  "VACUUM INTO '/data/backup-$(date +%F).sqlite';"
```

**Wichtig:** Zusätzlich zur Datenbank muss die **`.env`-Datei** (insbesondere `MEMBER_PEPPER` und `VOTE_PEPPER`) sicher – aber **getrennt vom Datenbank-Backup** – aufbewahrt werden!
* Geht `MEMBER_PEPPER` verloren, müssen Admins lediglich einmalig die Mitglieder-CSV neu synchronisieren und Mitglieder sich einmal neu anmelden.
* Durch die getrennte Aufbewahrung von DB-Backup und `.env` bleibt ein kompromittiertes Backup-Archiv kryptografisch geschützt.

---

## 3. Checklisten für den Vereinsalltag

### 3.1 Erstinbetriebnahme (einmalig)

1. **Secrets generieren:**
   * Zwei zufällige 32-Byte-Hex-Strings für `MEMBER_PEPPER` und `VOTE_PEPPER` erzeugen (`openssl rand -hex 32`).
   * Starkes Admin-Passwort wählen und Hash für `ADMIN_PASSWORD_HASH` erzeugen (`docker run --rm -it ghcr.io/ultraluminar/dav-crowd-grader:latest npm run hash-password` oder lokal `npm run hash-password`).
2. **Konfiguration ausfüllen:** `.env` mit `PUBLIC_BASE_URL`, `SECTION_NAME`, `SECTION_NUMBER` (optional, 3-stellig, Standard `123`), `MAX_TAG_ID`, `IMPRINT_URL`, `PRIVACY_URL` befüllen und Container starten (`docker compose up -d`).
3. **Ersten Mitglieder-Sync durchführen:** Unter `/admin` anmelden und den CSV-Export aus der Vereinsverwaltung per Drag & Drop einspielen (siehe Abschnitt 3.3).
4. **QR-Sticker drucken & kleben:**
   * Im Admin-Tab **QR-Sticker-Generator** den benötigten Bereich eingeben (z. B. `1` bis `120`).
   * Auf wetter-/abriebfeste Etiketten drucken (oder laminieren) und sauber auf die Routenschilder kleben.
   * Testscan an 2–3 Schildern direkt an der Wand mit verschiedenen Smartphones (iOS + Android).

### 3.2 Umschraubaktion (ca. 1–2× pro Jahr)

**Zeitaufwand: ~30 Sekunden**

1. Alle alten Routen werden ab- und neue Routen angeschraubt; bestehende Routenschilder mit QR-Stickern werden einfach wieder hinter die Startgriffe geklemmt.
2. Admin öffnet `/admin` → Tab **Umschrauben & Zyklen**.
3. Klick auf **„Neuen Umschraub-Zyklus starten“**, optional kurzes Label vergeben (z. B. *„Frühjahr 2027“*), Sicherheitsabfrage bestätigen.
4. Fertig! Alle Schilder zeigen ab sofort `0` Bewertungen. Der alte Zyklus liegt sicher im Archiv.

> **Wenn zwischendurch eine einzelne Route neu geschraubt wird:**
> * **Neue Route mit unbenutztem Schild aus der Kiste:** Gar nichts tun – das Schild hat im aktuellen Zyklus ohnehin `0` Bewertungen.
> * **Bestehende Route auf demselben Schild ersetzt:** Im Admin-Tab unter *„Notfall-Einzel-Reset“* die Schild-Nummer (z. B. `42`) eingeben und zurücksetzen.

> **Falls aus Versehen zu früh auf „Neuer Zyklus“ geklickt wurde:**
> Im Archiv des Admin-Panels den vorherigen Zyklus einfach per *„Wieder aktivieren“* zurückholen – es gehen keine Stimmen verloren.

### 3.3 Mitgliederliste aktualisieren (z. B. 2–4× pro Jahr)

**Zeitaufwand: ~2 Minuten**

1. In der DAV-Mitgliederverwaltung (z. B. DAV-MV / easyVerein) alle aktiven Mitglieder als **CSV** exportieren (benötigt werden nur die Spalten *Mitgliedsnummer* und *Nachname*; weitere Spalten werden ignoriert).
2. `/admin` öffnen → Tab **Mitglieder-Sync**.
3. CSV-Datei in das Browserfenster ziehen (die Datei wird **nicht** hochgeladen, sondern lokal im Browser verarbeitet).
4. Die Spalten für *Mitgliedsnummer* und *Nachname* zuordnen und die lokale Vorschau prüfen (Anzahl gültiger Hashes, ggf. übersprungene leere Zeilen, Kollisionsprüfung = `0`).
5. Auf **„Hashes synchronisieren“** klicken.
6. Exportierte Klartext-CSV anschließend lokal vom Rechner löschen.
