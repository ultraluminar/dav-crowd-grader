# Umsetzungs-Roadmap

Der Aufbau der Anwendung erfolgt in drei schlanken, klar abgrenzbaren Phasen. Jede Phase liefert ein testbares Zwischenergebnis.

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

* [ ] **Notfall-Einzel-Reset:** Einzelne Schild-ID im aktiven Zyklus über `tag_epochs` zurücksetzen.
* [ ] **Zyklus-Archiv & Undo:** Übersicht archivierter Umschraub-Zyklen mit anonymen Kennzahlen (Gesamtbewertungen, bewertete Schilder, Gradverteilung der Wand) + Reaktivieren-Funktion bei Fehlklick.
* [ ] **Integrierter QR-Sticker-Generator (`/admin/qr-print`):**
  * Erzeugung von QR-Codes mit Error Correction Level `H`, kurzer URL und großer Schild-Nummer `#01…#N`.
  * Konfigurierbares Druckraster (z. B. 35×45 mm, 40×40 mm, Standard-A4-Bögen) als saubere `@media print`-Ansicht (direkt als PDF speicherbar).
* [ ] **Automatischer Session-Cleanup:** Periodisches Aufräumen abgelaufener Sessions in SQLite.

**Akzeptanzkriterium Phase 2:** Ein Ehrenamtlicher ohne Entwicklerkenntnisse kann QR-Bögen selbst ausdrucken, versehentliche Resets rückgängig machen und einzelne nachgeschraubte Routen gezielt zurücksetzen.

---

## Phase 3: Feinschliff & Open-Source-Release

Ziel: Reibungslose Wiederverwendbarkeit durch andere DAV-Sektionen.

* [ ] **End-to-End- & Sicherheitstests:** Automatisierte Tests für Auth-Rate-Limiting, CSRF-Schutz, UPSERT-Konkurrenz, Zyklus-Wechsel und CSV-Edge-Cases.
* [ ] **Barrierefreiheit & UX-Feinschliff:** Kontrastprüfung für Hallenlicht (Hell-/Dunkelmodus), große Touch-Targets, verständliche Fehlermeldungen bei Login-Problemen.
* [ ] **Deploy-Artefakte:** `.env.example`, fertiges Multi-Arch-Docker-Image (`linux/amd64` + `linux/arm64` für Raspberry Pi), kurze Einrichtungsanleitung und offene Lizenz (z. B. MIT).
