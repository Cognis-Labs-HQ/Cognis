# Geschützte Layoutspeicherung

**Feature-Zweig:** feature-composer-save-ownership640

## Ausstehende Speicherungen schützen

Haupteditor und verschachtelte Editoren behalten den Schutz vor dem Verlassen, während Fertig auf Bestätigung wartet. Zurücksetzen bereitet Standards bis Fertig oder Verwerfen vor. Layoutänderungen und wiederholtes Senden sind während der Anfrage gesperrt. Bestätigte Speicherungen behalten genau das gesendete Spaltenprofil, ohne veränderliche Entwurfsdaten zu teilen. Die Bestätigung erfordert HTTP `200` und JSON `data.saved === true`; ohne Konto oder Zugriffstoken wird keine Schreibanfrage gesendet.

## Entwürfe bei Fehlern erhalten

HTTP-Fehlerantworten und Anfragefehler erhalten den geschützten Entwurf und zeigen lokalisierte Hinweise zur Wiederherstellung. Erneutes Speichern oder Verwerfen erfolgt bewusst; bei verlorener Antwort bleibt das Serverergebnis unbekannt und die Anfrage wird nicht automatisch wiederholt. Die gemeinsame Dokumentation beschreibt nun die aktuelle Präferenzen-URL und die Profilstruktur. Auch unbestätigte Antworten erhalten den Schutz. Verwerfen kehrt zur vorherigen lokalen Ausgangsbasis zurück, die nicht zwingend ein bestätigter Serverzustand ist; erneutes Speichern sendet eine neue Anfrage. Inaktive verschachtelte Unterseiten erhalten keine verspäteten Meldungen, und abgebaute Composer ignorieren den Abschluss.

Hinweise zur Wiederherstellung verschwinden, wenn du erneut speicherst, Änderungen verwirfst, den Bereich verlässt oder die Seite schließt. So erscheint eine ältere Meldung nicht in einer anderen Bearbeitungssitzung erneut.

Bestätigte Speicherungen behalten die lokalisierte Erfolgsbenachrichtigung in der aktiven Ansicht bei.

## Commits

- [4ed5ade](https://github.com/Cognis-Labs-HQ/Cognis/commit/4ed5adefac61556bde004e36c7dd2749c3b82056)
- [d0d05b1](https://github.com/Cognis-Labs-HQ/Cognis/commit/d0d05b10ac73639a50c45c65055fb31e6ff01ae9)
- [ccd3bf3](https://github.com/Cognis-Labs-HQ/Cognis/commit/ccd3bf388ddcf44912534e8144668f67a6505ee7)
- [b6422d2](https://github.com/Cognis-Labs-HQ/Cognis/commit/b6422d29d46cbd8f9effd474b6532c88318861a1)
