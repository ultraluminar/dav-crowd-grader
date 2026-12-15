# DAV Crowd Grader

Eine schlanke, selbstgehostete Open-Source-WebApp für DAV-Sektionen zur gemeinschaftlichen Schwierigkeitsbewertung (UIAA) von Seilkletterrouten – **ohne Pflegeaufwand beim Umschrauben** und **ohne Klartext-Mitgliederdaten auf dem Server**.

## Das Problem

Nach einer Umschraubaktion an der Vereinskletterwand (Lead/Toprope) bleiben Routen oft wochen- oder monatelang unbewertet, weil Schrauber ihre Routen nicht selbst bewerten und einzelne Trainer erst nach und nach jede Route klettern können. Gleichzeitig führen Einzelbewertungen häufig zu Diskussionen, da Schwierigkeiten individuell unterschiedlich empfunden werden.

## Features

* **Bewertungen ansehen (ohne Login):** QR-Code am Routenschild scannen (oder Schild-Nummer eingeben) → sofort **Median**, **Durchschnitt**, **Stimmenanzahl**, **Vorläufig-Hinweis** und die **vollständige UIAA-Verteilung** sehen.
* **Einfacher Mitglieder-Login (Zero-PII):** Sektionsmitglieder melden sich einmalig mit den Endziffern ihrer DAV-Mitgliedsnummer und ihrem Nachnamen an. Die Eingabe wird **lokal im Browser per Web Crypto (SHA-256)** vorgehasht; Klartextdaten verlassen das Gerät nicht. Pro Route und Zyklus zählt genau eine (jederzeit änderbare oder zurückziehbare) Stimme.
* **Zero-Maintenance beim Umschrauben:** Bei einer Umschraubaktion startet ein Admin mit einem Klick einen neuen **Umschraub-Zyklus** (mit automatischem Jahreszeiten-Vorschlag und Eindeutigkeitsprüfung). Alle Schilder starten bei `0` Bewertungen; alte Zyklen bleiben als anonyme Wand-Statistik im Archiv und können bei Fehlklick sicher reaktiviert werden.
* **Notfall-Einzel-Reset:** Wird zwischendurch eine einzelne Route auf einem Schild ersetzt, lässt sich gezielt nur dieses eine Schild (inkl. abgesichertem Undo) zurücksetzen.
* **Integrierter Druck- & Aushang-Generator (`/admin/route-signs`, `/admin/wall-poster` & `/admin/qr-print`):** Druckfertige DIN-A6-Routenschilder (1 Schild pro Vektor-PDF-Seite, 105 × 148 mm) mit freiem Griffbereich oben, DAV-Logo, weißen Edding-Feldern (Einstieg, Schrauber, Schwierigkeit UIAA) und QR-Code (Stufe `H`), ein passender DIN-A4-Erkläraushang für die Kletterwand (inkl. illustriertem Beispielschild, 3-Schritte-Anleitung, Median-Grafik, Datenschutz-Hinweis & beiden QR-Codes) sowie A4-/Avery-Zweckform-QR-Sticker-Bögen.
* **Hallenlicht-optimiert & Barrierefrei:** WCAG-AA-geprüfter Hell- und Dunkelmodus (System-Automatik + manueller Umschalter im Header), große Touch-Targets (`≥ 44 px`), lokale Webfonts ohne externe CDNs und vollständige Tastaturnavigation.

## Bewusste Nicht-Ziele (Non-Goals)

Um die App im Vereinsalltag dauerhaft wartungsarm zu halten, verzichten wir bewusst auf:

* ❌ Routen-Metadaten (Routennamen, Grifffarben, Sektoren, Schrauber-Zuordnung)
* ❌ Hallen-Übersichtslisten oder Routen-Datenbanken
* ❌ Boulder-Bewertungen / fremde Bewertungsskalen (reiner Fokus auf UIAA-Seilrouten)
* ❌ Sternebewertungen, Kommentare, Tags oder soziale Feeds
* ❌ Trainer-Sonderrollen oder unterschiedliche Stimmengewichtung
* ❌ Mehrbenutzer-Admin-Verwaltung (ein zentrales, starkes Admin-Passwort genügt)
* ❌ Komplexe Offline-Synchronisation (setzt normalen Empfang/WLAN an der Wand voraus)

---

## Schnellstart (Self-Hosting mit Docker)

Fertige Multi-Arch-Images (`linux/amd64` und `linux/arm64` – z. B. für VPS, Vereinsserver oder Raspberry Pi) stehen über die GitHub Container Registry bereit:

```text
ghcr.io/ultraluminar/dav-crowd-grader:latest
```

### 1. Dateien vorbereiten

```bash
mkdir dav-crowd-grader && cd dav-crowd-grader
curl -fsSLO https://raw.githubusercontent.com/ultraluminar/dav-crowd-grader/main/compose.yaml
curl -fsSLO https://raw.githubusercontent.com/ultraluminar/dav-crowd-grader/main/.env.example
curl -fsSLO https://raw.githubusercontent.com/ultraluminar/dav-crowd-grader/main/Caddyfile.example
cp .env.example .env
cp Caddyfile.example Caddyfile
```

### 2. Secrets & Admin-Passwort erzeugen

```bash
# Zwei unabhängige 32-Byte-Peppers erzeugen und in .env eintragen
openssl rand -hex 32   # -> MEMBER_PEPPER
openssl rand -hex 32   # -> VOTE_PEPPER

# Admin-Passwort-Hash erzeugen (ohne lokale Node-Installation direkt via Container)
docker run --rm -it ghcr.io/ultraluminar/dav-crowd-grader:latest npm run hash-password
```

### 3. `.env` & `Caddyfile` anpassen und starten

Trage deine Domain in `Caddyfile` sowie in `.env` (`PUBLIC_BASE_URL=https://grad.dav-beispiel.de`, `SECTION_NAME`, `SECTION_NUMBER`, `MEMBER_PEPPER`, `VOTE_PEPPER`, `ADMIN_PASSWORD_HASH`, `MAX_TAG_ID`, ggf. `IMPRINT_URL` und `PRIVACY_URL`) ein und starte die Container:

```bash
docker compose up -d
```

Danach unter `https://grad.dav-beispiel.de/admin` anmelden, die Mitglieder-CSV lokal im Browser hashen/synchronisieren und im Tab **QR-Sticker** den ersten Sticker-Bogen ausdrucken. Eine ausführliche Betriebsanleitung inkl. Online-Backups findest du in [`docs/operations.md`](./docs/operations.md).

---

## Lokale Entwicklung & Tests

Voraussetzung: Node.js 22+

```bash
npm ci
npm run dev          # Entwicklungsserver (Standard-Admin-Passwort im Dev-Modus: "dav-dev-admin")
```

Qualitäts- und Test-Skripte:

```bash
npm run check        # SvelteKit Sync & TypeScript-Prüfung
npm run lint         # Prettier & ESLint
npm test             # Unit-, Kontrast- (WCAG AA) & HTTP-Sicherheits-Integrationstests (Vitest)
npm run build        # Production-Build (@sveltejs/adapter-node)
npm run test:e2e     # Echte Browser-E2E-Tests gegen den Production-Build (Playwright)
```

## Tech-Stack

| Bereich | Auswahl | Warum? |
| --- | --- | --- |
| **Full-Stack** | SvelteKit 3 (Svelte 5) + TypeScript (`adapter-node`) | Winzige mobile Payloads, SSR für schnelles Laden nach QR-Scan, identischer TS-Code für Normalisierung & Pre-Hashing in Browser und Server |
| **Datenbank** | SQLite (`better-sqlite3`, WAL-Modus) | Keine externe DB-Wartung, ideal für Vereins-Traffic, Backup = eine Datei |
| **Deployment** | Multi-Arch Docker (`amd64` + `arm64`) + Caddy (HTTPS) | Läuft auf jedem günstigen VPS, Vereinsserver oder Raspberry Pi |
| **Konfiguration** | `.env` (Multi-Sektions-fähig) | Jede DAV-Sektion kann Sektionsname, UIAA-Spanne, Nummern-Parsing und Rechtstext-Links ohne Code-Änderung anpassen |

## Dokumentation

Das Gesamtkonzept und die Betriebsdokumentation liegen in [`docs/`](./docs/):

1. [**Fachkonzept & UX (`docs/concept.md`)**](./docs/concept.md) – User Journeys, UIAA-Statistik (Median/Durchschnitt/Cold-Start), physisches QR-Sticker-Konzept und Screen-Skizzen.
2. [**Architektur & Datenmodell (`docs/architecture.md`)**](./docs/architecture.md) – Systemarchitektur, SQLite-Schema, Endpunkte, Normalisierungsregeln für DAV-Mitgliedsnummern & Nachnamen sowie `.env`-Konfiguration.
3. [**Sicherheit & Datenschutz (`docs/security-privacy.md`)**](./docs/security-privacy.md) – Bedrohungsmodell, 2-Stufen-Hashing (Client-Pre-Hash + Server-HMAC-Pepper), Rate-Limiting, Session-Design und DSGVO-Einordnung.
4. [**Betrieb & Vereins-Workflows (`docs/operations.md`)**](./docs/operations.md) – Docker-Deployment, Online-Backups und Checklisten für Ersteinrichtung, Umschrauben und Mitglieder-Sync.
5. [**Umsetzungs-Roadmap (`docs/roadmap.md`)**](./docs/roadmap.md) – Abgeschlossene Meilensteine von Phase 1 bis zum Open-Source-Release (Phase 3).

## Lizenz

Dieses Projekt steht unter der [**MIT-Lizenz**](./LICENSE) – frei nutzbar, anpassbar und selbst hostbar für alle DAV-Sektionen und Klettervereine.
