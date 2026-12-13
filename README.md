# Health Buddy

Visueller Gesundheits-, Ernährungs- und Symptom-Tracker für zwei Profile (Mutter & Kleinkind).
Läuft komplett lokal im Browser (IndexedDB via Dexie.js) – kein Login, keine Cloud, kostenlos.
Ruhiger Dunkelmodus, große Kacheln, 1-Tap-Eingabe.

## Dateien

| Datei | Zweck |
| --- | --- |
| `index.html`, `styles.css`, `app.js` | die App (kein Build-Step) |
| `manifest.json`, `service-worker.js` | PWA / Offline-Betrieb |
| `version.json` | Update-Check |
| `vendor/` | Dexie.js und html5-qrcode (lokal gebündelt, damit alles offline läuft) |
| `start.bat`, `server.js` | Desktop-Start per Doppelklick (Python oder Node) |

## Desktop (Windows)

`start.bat` doppelklicken → öffnet <http://localhost:8080>. Fenster schließen beendet den Server.
Benötigt Python **oder** Node.js. Auf breiten Bildschirmen erscheint links die Navigation und rechts
dauerhaft die Tagesübersicht samt KI-Report; oben gibt es „Handy-Backup importieren“.

## GitHub Pages

1. Repository auf GitHub anlegen und alle Dateien hochladen (Ordner `vendor/` und `icons/` nicht vergessen).
2. *Settings → Pages → Deploy from a branch → `main` / `(root)`*.
3. Nach ca. einer Minute ist die App unter `https://<benutzer>.github.io/<repo>/` erreichbar (HTTPS – nötig für Kamera und Installation).

Funktioniert genauso bei Ionos o. Ä.: Dateien in einen Ordner mit HTTPS hochladen.

## Android-Installation

Seite in Chrome öffnen → Menü ⋮ → **App installieren** / **Zum Startbildschirm hinzufügen**.
Beim ersten Barcode-Scan die Kamera-Berechtigung erlauben.

## Daten & Backup

Alle Daten bleiben auf dem jeweiligen Gerät. Unter *Mehr → Backup* gibt es Export/Import als JSON
(inkl. Profilbildern). So kommen Handy-Daten an den PC: auf dem Handy exportieren, Datei an den PC
schicken, am PC „Handy-Backup importieren“. Import ersetzt die vorhandenen Daten des Geräts.

## KI-Report

Tab *Tag* (am Desktop rechts) → **Kopieren** / **.md speichern** / **JSON**. Der Report enthält Basis-Profil,
Medikamente, erkannte Muster und die letzten 14 Tage – direkt in LM Studio oder einen Chat einfügbar.
Die Muster-Erkennung ist eine einfache lokale Heuristik (Symptom-Tage vs. symptomfreie Tage, Essen von heute
und gestern) und **keine medizinische Diagnose**.

## Updates veröffentlichen

Bei einer neuen Version dreimal dieselbe Nummer eintragen: `APP_VERSION` in `app.js`, `VERSION` in
`service-worker.js` und `version.json`. In der App: *Mehr → Nach Updates suchen / App aktualisieren*
leert den Cache und lädt neu, **ohne** IndexedDB anzufassen. Optional kann dort ein GitHub-Repository
(`benutzer/repo`) eingetragen werden, dann wird `releases/latest` abgefragt.

## Hinweise

- Open Food Facts (Barcode-Daten) braucht Internet; Unverträglichkeits-Treffer beruhen auf Stichwörtern
  in der Zutatenliste und sind eine Hilfe, keine Garantie.
- Erinnerungen sind Browser-Benachrichtigungen und erscheinen nur, solange die App geöffnet oder im
  Hintergrund aktiv ist – ohne Server gibt es keine echten Push-Nachrichten.
