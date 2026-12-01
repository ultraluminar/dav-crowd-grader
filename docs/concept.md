# Fachkonzept & Benutzerführung (UX)

Dieses Dokument beschreibt den fachlichen Funktionsumfang, die Bewertungslogik, das physische QR-Sticker-Konzept sowie die Benutzeroberflächen von **DAV Crowd Grader**.

---

## 1. Leitprinzipien

1. **Null Zusatzaufwand für Schrauber:** Schrauber klemmen beim Umschrauben wie gewohnt beliebige vorhandene Routenschilder hinter die Startgriffe. Es müssen keine Routen angelegt, benannt oder zugeordnet werden.
2. **Sofort nutzbar an der Wand:** Bewertungen lesen erfordert keinen Login. Seiten müssen auf dem Smartphone auch mit leicht verschwitzten oder chalkigen Fingern in unter 5 Sekunden bedienbar sein (große Touch-Flächen, minimaler Datenverbrauch).
3. **Ehrliche Statistik statt Scheinpräzision:** Durch Anzeige von **Median**, **Durchschnitt**, **Stimmenanzahl (`n`)** und **Histogramm** ist auf einen Blick erkennbar, ob eine Bewertung gefestigt oder noch vorläufig bzw. umstritten ist.
4. **Konfigurierbar für jede DAV-Sektion:** Alle sektionsspezifischen Parameter (Sektionsname, UIAA-Bereich, Schild-ID-Grenze, Nummernformat, Impressum/Datenschutz) liegen in Umgebungsvariablen.

---

## 2. Rollen & User Journeys

### 2.1 Gast / Nicht eingeloggtes Mitglied (Lesen)

1. Kletterer steht vor einer Route und scannt den QR-Code auf dem Routenschild (z. B. `https://klettern.dav-beispiel.de/r/42`) – alternativ tippt er auf der Startseite `/` die Schild-Nummer `42` ein.
2. Die Routenseite `/r/42` öffnet sofort und zeigt:
   * Schild-Nummer (`#42`) und aktueller Umschraub-Zyklus (z. B. „Seit 12.10.2026“)
   * **Median** (prominent) und **Durchschnitt**
   * **Anzahl der Bewertungen** (bei `< 3` Stimmen mit Hinweis-Badge *„Vorläufig“*)
   * **Verteilungs-Balkendiagramm** aller abgegebenen UIAA-Grade
3. Darunter erscheint der Bereich **„Deine Bewertung abgeben“** mit einem Button *„Als Mitglied anmelden“*.

### 2.2 Eingeloggtes Sektionsmitglied (Bewerten & Anpassen)

1. **Einmaliger Login:** Mitglied gibt die relevanten Endziffern seiner DAV-Mitgliedsnummer (oder die vollständige Nummer) sowie seinen Nachnamen ein.
2. Nach erfolgreicher Prüfung gegen den gehashten Mitgliederbestand wird ein langfristiges Session-Cookie gesetzt (Standard: 180 Tage mit Verlängerung bei Aktivität). Das Mitglied bleibt monatelang auf seinem Smartphone angemeldet und muss die Nummer beim Klettern nicht erneut heraussuchen.
3. **Bewerten:** Direkt auf `/r/42` wählt das Mitglied über große, gut tippbare Schaltflächen (oder einen klaren Grad-Picker) den empfundenen UIAA-Grad aus und bestätigt.
4. **Aktualisieren / Zurückziehen:** Ruft das Mitglied `/r/42` später erneut auf (z. B. nach einem zweiten Versuch mit besserer Beta), sieht es seine bisherige Bewertung hervorgehoben und kann sie jederzeit ändern oder entfernen. Es existiert pro Mitglied, Schild und aktivem Zyklus immer **höchstens eine aktive Stimme**.

### 2.3 Admin (Umschrauben, Mitglieder-Sync & QR-Druck)

Der Admin-Bereich (`/admin`) ist durch ein zentrales, starkes Admin-Passwort geschützt (Umgebungsvariable) und deckt vier klare Aufgaben ab:

1. **Neuen Umschraub-Zyklus starten (Gesamt-Reset):**
   * Nach einer kompletten Umschraubaktion legt der Admin mit doppelter Bestätigung einen neuen Zyklus an (optional mit kurzem Label, z. B. „Herbst 2026“).
   * Der bisherige Zyklus wird **archiviert** (nicht gelöscht). Alle QR-Schilder starten sofort mit `0` Bewertungen.
   * Im Archiv bleiben aggregierte Saison-Statistiken einsehbar (z. B. Anzahl Bewertungen, Anzahl bewerteter Schilder, Gradverteilung der gesamten Wand). Bei einem versehentlichen Reset kann der vorherige Zyklus im Notfall wieder reaktiviert werden.
2. **Notfall-Einzel-Reset:**
   * Falls zwischendurch doch einmal eine einzelne Route getauscht wird, kann der Admin gezielt eine Schild-ID (z. B. `#42`) im laufenden Zyklus zurücksetzen. Nur dieses eine Schild startet wieder bei `0` (die vorherigen Stimmen dieses Schilds bleiben im Archiv der alten Schild-Epoche erhalten).
3. **Mitgliederliste aktualisieren (CSV-Drag-&-Drop):**
   * Admin exportiert aus der Vereinsverwaltung (z. B. DAV-MV, easyVerein) eine CSV mit Mitgliedsnummer und Nachname und zieht sie im Browser ins Admin-Panel.
   * Der Browser parst, normalisiert und **pre-hasht alle Einträge lokal**, zeigt eine Vorschau der Anzahl gültiger Einträge sowie etwaige Format- oder Kollisionswarnungen an und sendet ausschließlich die Hash-Liste an den Server.
4. **QR-Code-Sticker generieren:**
   * Eingabe von Nummernbereich (z. B. `1` bis `120`) und Etiketten-Layout (z. B. 40×40 mm oder Standard-A4-Etikettenraster).
   * Erzeugt eine druckfertige HTML-/PDF-Ansicht mit hochfehlerkorrigierten QR-Codes und klar lesbarer Schild-Nummer `#01` bis `#120`.

---

## 3. UIAA-Skala & Statistik-Logik

### 3.1 Abbildung der UIAA-Skala

Verwendet wird die klassische UIAA-Drittelstufung ohne Übergangsgrade wie `6+/7-`. Standardmäßig umfasst die Skala **23 Stufen** von `3` bis `10+` (Unter- und Obergrenze sind per Konfiguration anpassbar):

| Index | UIAA | Index | UIAA | Index | UIAA | Index | UIAA |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `0` | `3` | `6` | `5` | `12` | `7` | `18` | `9` |
| `1` | `3+` | `7` | `5+` | `13` | `7+` | `19` | `9+` |
| `2` | `4-` | `8` | `6-` | `14` | `8-` | `20` | `10-` |
| `3` | `4` | `9` | `6` | `15` | `8` | `21` | `10` |
| `4` | `4+` | `10` | `6+` | `16` | `8+` | `22` | `10+` |
| `5` | `5-` | `11` | `7-` | `17` | `9-` | | |

> **Hinweis:** Jeder Schritt zwischen zwei benachbarten Stufen entspricht exakt `+1` auf dem numerischen Index (1 Drittelgrad). Dadurch sind Median und arithmetisches Mittel mathematisch sauber und konsistent.

### 3.2 Berechnung von Median & Durchschnitt

Seien $x_1 \le x_2 \le \dots \le x_n$ die sortierten Skalen-Indizes aller $n$ Stimmen einer Route im aktuellen Zyklus (und aktueller Schild-Epoche):

* **Median (Hauptwert – robust gegen Ausreißer):**
  * Bei ungeradem $n$: eindeutige Stufe $x_{(n+1)/2}$, direkt als UIAA-Grad angezeigt (z. B. `6+`).
  * Bei geradem $n$: liegen die beiden mittleren Werte $x_{n/2}$ und $x_{n/2 + 1}$ auf derselben Stufe, wird diese direkt angezeigt (`6+`). Liegen sie auseinander, wird das exakte Mittel berechnet:
    * Fällt das Mittel genau auf eine Ganzzahl (z. B. zwischen `6` und `7-` → Index `10` = `6+`), wird dieser UIAA-Grad angezeigt (`6+`).
    * Fällt das Mittel exakt zwischen zwei benachbarte Stufen (z. B. zwischen `6` und `6+`), wird transparent **`6 / 6+`** angezeigt (keine willkürliche Rundung).
* **Durchschnitt (arithmetisches Mittel):**
  * Berechnung auf dem Index: $\bar{x} = \frac{1}{n} \sum_{i=1}^n x_i$.
  * Darstellung als nächstgelegener UIAA-Grad (auf halbe Indizes kaufmännisch gerundet), ergänzt um eine subtile Tendenz- oder Dezimalangabe, wenn er vom gerundeten Grad abweicht (z. B. `6+ (Tendenz 7-)` oder `Ø 6+`).
* **Verteilung (Histogramm):**
  * Zeigt alle Grade im relevanten Bereich (mindestens vom niedrigsten bis zum höchsten vergebenen Grad, ggf. ±1 Stufe Kontext) als horizontale Balken mit absoluter Stimmenzahl (z. B. `6: 2 | 6+: 5 | 7-: 4 | 7: 1`).
  * Vorteil: Starke Streuung (z. B. größenabhängige Route mit Stimmen bei `6` und `7+`) ist sofort visuell erkennbar.

### 3.3 Cold-Start & Aussagekraft (Stimmenanzahl)

* **`n = 0`:** Deutlicher Hinweis *„Diese Route wurde seit dem letzten Umschrauben noch nicht bewertet. Kletterst du sie? Gib die erste Einschätzung ab!“*
* **`1 ≤ n < MIN_CONFIDENCE_VOTES` (Standard: `3`):** Ergebnisse werden **trotzdem sofort angezeigt** (wichtig für Vorstiegs-Orientierung, insbesondere bei wenig gekletterten schweren Routen), aber deutlich mit einem **„Vorläufig“**-Badge markiert (z. B. *„Vorläufig – erst 2 Bewertungen“*).
* **`n ≥ MIN_CONFIDENCE_VOTES`:** Reguläre Anzeige mit prominenter Stimmenanzahl (z. B. *„Basierend auf 11 Bewertungen“*).

---

## 4. Physisches QR-Sticker-Konzept

Da Routenschilder hinter Startgriffen stark beansprucht werden (Chalk, Kletterschuhe, Abrieb in Schraubkisten), ist das physische Design erfolgskritisch:

* **Kurze URL:** Z. B. `https://grad.dav-sektion.de/r/42` (möglichst kurze Domain/Subdomain und kurzer Pfad `/r/<id>`). Je kürzer die URL, desto weniger Module (Pixel) hat der QR-Code und desto schneller scannt er bei schwachem Hallenlicht.
* **Fehlerkorrekturstufe `H` (High):** Toleriert bis zu **30 %** Zerstörung/Verschmutzung durch Chalk oder Kratzer.
* **Menschenlesbare Fallback-Nummer:** Groß und kontrastreich unter oder neben dem QR-Code gedruckt (z. B. **`#42`**), damit Mitglieder die Route bei beschädigtem Sticker oder später auf der Bank manuell auf `/` aufrufen können.
* **Materialempfehlung:** Wetter- und abriebfeste Polyester- oder Vinyl-Folienetiketten (Laserdrucker-geeignet oder Thermotransfer), alternativ Papieretikett mit robuster Schutzlaminierung. Empfohlene Mindestgröße für den QR-Code selbst: **25 × 25 mm** (Gesamtsticker ca. **35 × 45 mm** inkl. `#42` und kleiner Ruhezone/Quiet Zone).
* **Nummernkreis:** Fester konfigurierbarer Bereich (z. B. `1` bis `MAX_TAG_ID = 150`, leicht erweiterbar). Unbekannte IDs außerhalb dieses Bereichs liefern eine saubere `404`-Meldung, um Fantasie-URLs zu verhindern.

---

## 5. Screen-Skizzen (Mobile-First)

### 5.1 Startseite (`/`)

```text
+-----------------------------------+
|  DAV Sektion [Name]               |
|  Routenbewertung                  |
+-----------------------------------+
|                                   |
|  Schild-Nummer eingeben:          |
|  [  z. B. 42            ] [ Öffnen ]
|                                   |
|  Oder einfach den QR-Code am      |
|  Routenschild scannen.            |
|                                   |
|  Aktueller Zyklus: Herbst 2026    |
|  Status: Angemeldet  [Abmelden]   |
|  (oder: Nicht angemeldet [Login]) |
+-----------------------------------+
|  Impressum · Datenschutz          |
+-----------------------------------+
```

### 5.2 Routenseite (`/r/42`)

```text
+-----------------------------------+
| <- Zurück            Schild #42   |
|              Umschrauben 10/2026  |
+-----------------------------------+
|  +-------------+ +-------------+  |
|  |   MEDIAN    | | DURCHSCHN.  |  |
|  |     7-      | |     6+      |  |
|  +-------------+ +-------------+  |
|  Basierend auf 9 Bewertungen      |
|  (bei <3: [!] Vorläufig)          |
|                                   |
|  Verteilung:                      |
|  6   | ##                  (1)    |
|  6+  | ######              (3)    |
|  7-  | ########            (4)    |
|  7   | ##                  (1)    |
+-----------------------------------+
|  DEINE BEWERTUNG                  |
|  (Angemeldet · Aktuell: 7-)       |
|                                   |
|  [3]  [3+] [4-] [4]  [4+]         |
|  [5-] [5]  [5+] [6-] [6]          |
|  [6+] [*7-*] [7] [7+] [8-]        |
|  ...                              |
|  [ Bewertung speichern ]          |
|  [ Bewertung zurückziehen ]       |
+-----------------------------------+
```

*(Ist das Mitglied noch nicht angemeldet, zeigt der untere Block statt des Grad-Pickers direkt ein kompaktes Login-Formular mit den beiden Feldern „Mitgliedsnummer (letzte Ziffern)“ und „Nachname“, sodass nach dem Login kein Kontextverlust entsteht.)*

### 5.3 Admin-Panel (`/admin`)

* **Tab 1 – Umschrauben & Zyklen:** Status des aktiven Zyklus (Startdatum, Anzahl Bewertungen, aktive Schilder), Button *„Neuen Umschraub-Zyklus starten“* (mit Sicherheitsbestätigung), Feld für *„Notfall-Einzel-Reset für Schild #…“*, Liste archivierter Zyklen inkl. anonymer Statistik und Reaktivierungs-Option.
* **Tab 2 – Mitglieder-Sync:** Drag-&-Drop-Zone für CSV-Datei, interaktive Spaltenauswahl (Mitgliedsnummer / Nachname), Vorschau der lokalen Normalisierung (z. B. *„1.248 gültige Hashes berechnet, 3 Zeilen übersprungen, 0 Kollisionen“* – alles lokal im Browser), Button *„Hashes synchronisieren“*.
* **Tab 3 – QR-Sticker-Generator:** Eingabe `Von` / `Bis` (z. B. `1`–`100`), Basis-URL (vorausgefüllt), Etikettengröße, Druckvorschau & *„Drucken / Als PDF speichern“*.
