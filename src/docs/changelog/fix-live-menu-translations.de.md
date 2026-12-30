# Übersetzungen im Kontomenü

**Feature-Zweig:** fix-live-menu-translations

## Übersetzte Bedienelemente

Verfügbarkeit und Freigaben folgen dem Sprachwechsel sofort. Auch die Suche und Dialoge verwenden übersetzte Beschriftungen. Automatische Prüfungen erfassen einzelne Wörter und Texte für Bildschirmleseprogramme.

## Gemeinsame Spracheinstellungen

Browserseiten, Dienste und Benachrichtigungen nutzen dieselbe Standardsprache. Suchfilter behalten ihre Kennungen bei einem Sprachwechsel. Seitentitel, Gastbezeichnungen und Fehlermeldungen folgen der Anzeigesprache. Core 0.6.15 stellt Adaptern die Standardsprache und die unterstützten Sprachen bereit.

## Ladetexte in der ausgewählten Sprache

Ladetexte, Schaltflächen in Dialogen und Beschriftungen für Bildschirmleseprogramme erscheinen schon vor der Serverantwort in der ausgewählten Sprache. Markdown-Code lässt sich auch während des Ladens oder nach einem fehlgeschlagenen Abruf der Übersetzungen kopieren. Für jede Sprache wird strings.json aus strings.xml erzeugt.

## Übersetzungs-API für Erweiterungen

Erweiterungen sollten Beschriftungen mit `i18n.translate(key)` abrufen. Die Namensprüfung erkennt nun auch Methodennamen mit nur einem Buchstaben in Aufrufen und Deklarationen.

## Commits

- [33d2564](https://github.com/Cognis-Labs-HQ/Cognis/commit/33d25641d3d64093e52d16dcecdbfbfe84d8730c)
- [a19bfc8](https://github.com/Cognis-Labs-HQ/Cognis/commit/a19bfc89c44c41df276432811644dc9666e578de)
- [9bff233](https://github.com/Cognis-Labs-HQ/Cognis/commit/9bff233bff37a7ea328523f39e88849efdf27737)
- [84c5e62](https://github.com/Cognis-Labs-HQ/Cognis/commit/84c5e6241c71950a56da3810be890511487fafa0)
- [01af62d](https://github.com/Cognis-Labs-HQ/Cognis/commit/01af62de536e4f6d22a83530f1404085774499bb)
- [aa49842](https://github.com/Cognis-Labs-HQ/Cognis/commit/aa4984210b0d5ca040e984ec2877956ec479316f)
- [8bf5654](https://github.com/Cognis-Labs-HQ/Cognis/commit/8bf5654d5e6823b02a2f64842ea609d71b18240d)
- [7db297d](https://github.com/Cognis-Labs-HQ/Cognis/commit/7db297d18ee550a88728d074ef31b657b07f8532)
- [e228acf](https://github.com/Cognis-Labs-HQ/Cognis/commit/e228acfe3dc455af15ba3bc50e7b8c3663c81df5)
- [601dcf6](https://github.com/Cognis-Labs-HQ/Cognis/commit/601dcf6647bfb616f31a3171757f6b7047e8f803)
- [341e93c](https://github.com/Cognis-Labs-HQ/Cognis/commit/341e93ce279064a9c3532d579f66bcc34c068cd9)
