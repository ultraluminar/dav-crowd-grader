# Umsetzungs-Roadmap

Der Aufbau der Anwendung erfolgte in drei schlanken, klar abgrenzbaren Phasen. Jede Phase liefert ein testbares Zwischenergebnis.

---

## Phase 1: MVP – Kernfunktion & Sicherheit

Ziel: Lauffähige, sichere Grundversion für den ersten Einsatz an der Kletterwand.

* [x] **Projekt-Setup:** SvelteKit (`adapter-node`), TypeScript, SQLite (`better-sqlite3` + Migrationen), Dockerfile & `compose.yaml`.
* [x] **Geteiltes Kernmodul (`src/lib/shared/`):**
  * UIAA-Skalen-Konfiguration (`3` bis `10+`, konfigurierbar) + Statistik-Berechnung (Median, Durchschnitt, Histogramm, Cold-Start-Flag) mit Unit-Tests.
  * Normalisierungs-Pipeline für DAV-Mitgliedsnummern und deutsche Nachnamen + Web-Crypto-`preHash` mit umfassenden Edge-Case-Tests (`Müller`/`Mueller`, `Weiß`/`Weiss`, Doppelnamen, führende Nullen, `SSS-OO-NNNNNN`).
* [x] **Datenbank & Krypto-Layer:** SQLite-Schema (`cycles`, `tag_epochs`, `allowed_members`, `votes`, `member_sessions`, `admin_sessions`), HMAC-SHA256-Peppering (`MEMBER_PEPPER`, `VOTE_PEPPER`), Session-Handling & Rate-Limiting.
* [x] **Mitglieder-UI (Mobile-First):**
  * Startseite `/` mit Schild-Nummer-Direkteingabe & Status.
  * Routenseite `/r/:tagId` mit Median, Durchschnitt, Stimmenanzahl, Vorläufig-Badge, Histogramm.
  * Inline-Login (Endziffern + Nachname → Client-Pre-Hash) mit langfristigem Cookie.
  * Touch-optimierter UIAA-Grad-Picker zum Abgeben, Ändern und Zurückziehen der eigenen Bewertung.
* [x] **Basis-Admin (`/admin`):**
  * Passwort-Login + Rate-Limiting.
  * Drag-&-Drop CSV-Import mit lokalem Browser-Pre-Hashing, Spaltenauswahl & Vorschau.
  * Neuen Umschraub-Zyklus starten (Gesamt-Reset mit Archivierung).

**Akzeptanzkriterium Phase 1:** Ein Mitglied kann einen QR-Code scannen, Bewertungen ohne Login lesen, sich einmalig mit Mitgliedsnummer-Endziffern + Nachname anmelden, eine Route bewerten und die Bewertung ändern; ein Admin kann die Mitglieder-CSV lokal hashen/syncen und einen neuen Zyklus starten.

---

## Phase 2: Admin-Komfort & QR-Druck

Ziel: Vollständige Alltagstauglichkeit für die Vereinsverwaltung ohne externe Hilfstools.

* [x] **Notfall-Einzel-Reset:** Einzelne Schild-ID im aktiven Zyklus über `tag_epochs` zurücksetzen inkl. abgesichertem Undo.
* [x] **Zyklus-Archiv & Undo:** Übersicht archivierter Umschraub-Zyklen mit anonymen Kennzahlen (Gesamtbewertungen, bewertete Schilder, Gradverteilung der Wand) + Reaktivieren-Funktion bei Fehlklick.
* [x] **Integrierter QR-Sticker-Generator (`/admin/qr-print`):**
  * Erzeugung von QR-Codes mit Error Correction Level `H`, kurzer URL und großer Schild-Nummer `#01…#N`.
  * Konfigurierbares Druckraster (Zuschnitt 35×45 mm, 40×40 mm sowie 3 Avery-Zweckform-A4-Bögen) als saubere `@media print`-Ansicht (direkt als PDF speicherbar).
* [x] **Automatischer Session-Cleanup:** Periodisches Aufräumen abgelaufener Sessions in SQLite.

**Akzeptanzkriterium Phase 2:** Ein Ehrenamtlicher ohne Entwicklerkenntnisse kann QR-Bögen selbst ausdrucken, versehentliche Resets rückgängig machen und einzelne nachgeschraubte Routen gezielt zurücksetzen.

---

## Phase 3: Feinschliff & Open-Source-Release

Ziel: Reibungslose Wiederverwendbarkeit durch andere DAV-Sektionen.

* [x] **End-to-End- & Sicherheitstests:** Automatisierte HTTP-Sicherheits-Integrationstests (Vitest) und echte Browser-E2E-Tests (Playwright) für Auth-Rate-Limiting, CSRF-Schutz, UPSERT-Konkurrenz, Session-Widerruf, Zyklus-Wechsel/Undo, Einzel-Reset und CSV-Edge-Cases inkl. CI-Workflow.
* [x] **Barrierefreiheit & UX-Feinschliff:** Programmatische WCAG-2.1-AA-Kontrastprüfung für Hell- und Dunkelmodus, manueller Theme-Umschalter im Header (System/Hell/Dunkel), große Touch-Targets (`≥ 44 px`), WAI-ARIA-Tastaturnavigation (`GradePicker`, Admin-Tabs, Skip-Link) und hilfreiche Login-Fehlerhinweise.
* [x] **Deploy-Artefakte:** Vollständige `.env.example`, automatischer Multi-Arch-Docker-Build (`linux/amd64` + `linux/arm64` für Raspberry Pi) auf GHCR via GitHub Actions, Schnellstart-Anleitung in `README.md` und MIT-Lizenz (`LICENSE`).
