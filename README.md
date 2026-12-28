# html-reader

Web-App (PWA) für das iPhone, um HTML-Dateien zu speichern, zu lesen und zu nutzen. Läuft offline, alle Dateien bleiben auf dem Gerät.

- Installieren: Adresse in Safari öffnen, dann „Teilen“ → „Zum Home-Bildschirm“.
- Bereitstellen: statische Dateien, kein Build-Schritt. Zum Beispiel über GitHub Pages (Branch `main`, Ordner `/ (root)`).
- Aktualisieren: bei jeder Änderung die Versionsnummer `CACHE` in `sw.js` erhöhen.

## Kettlebell Training

`kettlebell/kettlebell-training.html` ist eine eigenständige Trainings-App in einer einzigen Datei. Im Reader über „Öffnen“ laden. Bisher enthalten: eine Startseite, 35 animierte Übungen (30 mit Kettlebell, 5 ohne), eine Suche, die Auswahl des Gewichts mit eigenen Kettlebell-Gewichten, eigene Trainings mit Vorlagen, ein Timer mit Vorschau auf die nächste Übung (Runden, Tabata, EMOM, AMRAP, freier Intervall-Timer) mit gesprochenen Ansagen oder Signaltönen für Runden, Halbzeit, letzte 10 Sekunden und Countdown, ein Verlauf mit Notizen sowie Export und Import als JSON-Datei.

Neue Fassung laden, ohne gespeicherte Trainings zu verlieren: im Reader bei der Datei auf die drei Punkte tippen, dann „Datei ersetzen“.

Figur und Hintergrund sind selbst gezeichnetes SVG. Die eingebettete Schrift ist Montserrat (SIL Open Font License 1.1).

Downloads aus geöffneten Dateien (`<a download>`) gibt der Reader über sein eigenes Teilen-Menü weiter.
