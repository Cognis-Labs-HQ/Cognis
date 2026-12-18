# Lebenszyklus der Uhren

**Feature-Zweig:** feature-clock-render-lifecycle

## Eine Uhr pro Anzeige

Wiederholtes Zeichnen des Dashboards verwendet die aktive Uhr weiter. Wird ihre Anzeige ersetzt oder ausgeblendet, werden der alte Timer und seine Ereignisbehandler freigegeben, statt entfernte Inhalte weiter zu aktualisieren.

## Aktualisierung beim Wechsel beenden

Die Zuständigkeit einer Dashboard-Instanz folgt dem Abbruch oder Ersatz der Navigation. Digital- und Analoguhren behalten Zeitzone, Zeitformat, Design, Barrierefreiheit und gespeicherte Anordnung bei.

## Seiten aus dem Browserverlauf wiederherstellen

Der Host gibt die Ressourcen der aktuellen Seite bei pagehide frei. Stellt der Browser das Dokument aus dem Vorwärts-/Rückwärts-Cache wieder her, bindet der Host die aktuelle direkte oder SPA-Seite mit einem neuen Abbruchsignal ein. Unterbrochene Navigationen werden nach der Wiederherstellung nicht fortgesetzt.

## Geprüfte Verträge umsetzen

Die Authentifizierung prüft jedes Anmeldetoken einmal pro Zugriffsprüfung. SMTP validiert Warteschlangenbelege, behält bei Zustellfehlern die vorherige Anfrage bei und zieht neue Codes ohne Wiederholungsversuche bei Kollisionen. Kalender und Share verwenden die zuständigen Vorlagen und gemeinsamen Flow-Hilfen.

## Study-Speicherung begrenzen

Zeichenübungen speichern je Karte 1.024 aktuelle Belege für Wiederholungen. Ältere Wiederholungen geben den gespeicherten Fortschritt zurück. Der Wörterbuchcache behält nach Ablauf- und Kapazitätsbereinigung bis zu 1.024 Abfragen.

## Standarddokumentation und Vorlagen nutzen

Die Dashboard-Dokumentation ist über die Ansichten Info, Verwendung und Technik verfügbar. Die Antwortdialoge im Kalender laden HTML-Vorlagen und füllen Beschriftungen und Optionen zur Laufzeit. Zeichenübungen speichern nur das begrenzte Belegformat. Die Dokumentationsprüfung meldet Markdown-Quellen außerhalb von Kern- und Komponentenpaketen.

## Commits

- [d317c4c](https://github.com/Cognis-Labs-HQ/Cognis/commit/d317c4c675eb9e021a0cbf235052985a56b45eee)
- [fba120a](https://github.com/Cognis-Labs-HQ/Cognis/commit/fba120a0dfe29a191b9838922d241e9a54180cc2)
- [38f4b8a](https://github.com/Cognis-Labs-HQ/Cognis/commit/38f4b8a6260cc7ebd1579a1e51e4d3943441ccd6)
- [4aa2d7a](https://github.com/Cognis-Labs-HQ/Cognis/commit/4aa2d7a076118a278b7b475a88c488fe6c7d91e4)
- [f832f28](https://github.com/Cognis-Labs-HQ/Cognis/commit/f832f28cd7c71c624b20c197950b21d5473950e2)
- [8102f4c](https://github.com/Cognis-Labs-HQ/Cognis/commit/8102f4c478c368e3a5c195b5ddb225dd56815e58)
