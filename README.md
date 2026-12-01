# DAV Crowd Grader

Eine schlanke, selbstgehostete WebApp für DAV-Sektionen zur gemeinschaftlichen Schwierigkeitsbewertung (UIAA) von Seilkletterrouten – **ohne Pflegeaufwand beim Umschrauben** und **ohne Klartext-Mitgliederdaten auf dem Server**.

## Das Problem

Nach einer Umschraubaktion an der Vereinskletterwand (Lead/Toprope) bleiben Routen oft wochen- oder monatelang unbewertet, weil Schrauber ihre Routen nicht selbst bewerten und einzelne Trainer erst nach und nach jede Route klettern können. Gleichzeitig führen Einzelbewertungen häufig zu Diskussionen, da Schwierigkeiten individuell unterschiedlich empfunden werden.

## Die Lösung

Jedes bestehende Routenschild erhält einmalig einen robusten **QR-Code-Sticker** mit kurzer URL und aufgedruckter Schild-Nummer (z. B. `#42`).

* **Bewertungen ansehen (ohne Login):** QR-Code scannen (oder Nummer eingeben) → sofort **Median**, **Durchschnitt**, **Stimmenanzahl** und die **vollständige Verteilung** aller abgegebenen UIAA-Grade sehen.
* **Eigene Bewertung abgeben (mit einfachem Mitglieder-Login):** Sektionsmitglieder melden sich einmalig mit den relevanten Endziffern ihrer DAV-Mitgliedsnummer und ihrem Nachnamen an. Der Login bleibt langfristig im Browser gespeichert. Pro Route und Umschraub-Zyklus zählt genau **eine** (jederzeit anpassbare) Stimme – alle Mitgliederstimmen sind gleichwertig.
* **Zero-Maintenance beim Umschrauben:** Bei der nächsten kompletten Umschraubaktion startet ein Admin mit einem Klick einen neuen **Umschraub-Zyklus**. Alle Schilder werden unverändert wieder angeschraubt und starten automatisch sauber bei `0` Bewertungen. Alte Zyklen werden archiviert.
* **Zero-PII auf dem Server:** Die Mitgliederliste (CSV-Export aus der Vereinsverwaltung) wird beim Import **lokal im Admin-Browser** normalisiert und vorgehasht. Klartext-Namen oder Mitgliedsnummern verlassen den Vereins-PC beim Import nie und werden niemals auf dem Server gespeichert.

## Bewusste Nicht-Ziele (Non-Goals)

Um das Projekt im Vereinsalltag langfristig wartungsarm zu halten, verzichten wir bewusst auf:

* ❌ Routen-Metadaten (Routennamen, Grifffarben, Sektoren, Schrauber-Zuordnung)
* ❌ Hallen-Übersichtslisten oder Routen-Datenbanken
* ❌ Boulder-Bewertungen / fremde Bewertungsskalen (reiner Fokus auf UIAA-Seilrouten)
* ❌ Sternebewertungen, Kommentare, Tags oder soziale Feeds
* ❌ Trainer-Sonderrollen oder unterschiedliche Stimmengewichtung
* ❌ Mehrbenutzer-Admin-Verwaltung (ein zentrales, starkes Admin-Passwort genügt)
* ❌ Komplexe Offline-Synchronisation (setzt normalen Empfang/WLAN an der Wand voraus)

## Geplanter Tech-Stack

| Bereich | Auswahl | Warum? |
| --- | --- | --- |
| **Full-Stack** | TypeScript (Empfehlung: SvelteKit `adapter-node`) | Winzige mobile Payloads, SSR für schnelles Laden nach QR-Scan, **identischer TS-Code** für Normalisierung & Pre-Hashing in Browser und Server |
| **Datenbank** | SQLite (WAL-Modus) | Keine externe DB-Wartung, ideal für Vereins-Traffic, Backup = eine Datei |
| **Deployment** | Single-Container Docker + Reverse Proxy (HTTPS) | Läuft auf jedem günstigen VPS, Vereinsserver oder Raspberry Pi |
| **Konfiguration** | `.env` (Multi-Sektions-fähig) | Jede DAV-Sektion kann Sektionsname, UIAA-Spanne, Nummern-Parsing und Rechtstext-Links ohne Code-Änderung anpassen |

## Dokumentation

Das ausgearbeitete Gesamtkonzept ist modular in [`docs/`](./docs/) gegliedert:

1. [**Fachkonzept & UX (`docs/concept.md`)**](./docs/concept.md) – User Journeys, UIAA-Statistik (Median/Durchschnitt/Cold-Start), physisches QR-Sticker-Konzept und Screen-Skizzen.
2. [**Architektur & Datenmodell (`docs/architecture.md`)**](./docs/architecture.md) – Systemarchitektur, SQLite-Schema, Endpunkte, Normalisierungsregeln für DAV-Mitgliedsnummern & Nachnamen sowie `.env`-Konfiguration.
3. [**Sicherheit & Datenschutz (`docs/security-privacy.md`)**](./docs/security-privacy.md) – Bedrohungsmodell, 2-Stufen-Hashing (Client-Pre-Hash + Server-HMAC-Pepper), Rate-Limiting, Session-Design und DSGVO-Einordnung.
4. [**Betrieb & Vereins-Workflows (`docs/operations.md`)**](./docs/operations.md) – Docker-Deployment, Backups und Schritt-für-Schritt-Checklisten für Ersteinrichtung, Umschrauben und Mitglieder-Sync.
5. [**Umsetzungs-Roadmap (`docs/roadmap.md`)**](./docs/roadmap.md) – Geplante Meilensteine vom MVP bis zum Open-Source-Release.

## Projektstatus

**Aktuelle Phase:** Phase 2 (Admin-Komfort & QR-Druck) umgesetzt – bereit für Phase 3 (Feinschliff, E2E-Tests & Open-Source-Release). Siehe [`docs/roadmap.md`](./docs/roadmap.md).
