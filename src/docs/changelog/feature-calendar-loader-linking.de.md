# Zuverlässige Kalender- und Browsertests

**Feature-Zweig:** feature-calendar-loader-linking

## Gemeinsame Importe Einmal Verknüpfen

Die Tests der Kalenderdialoge laden jedes lokale Modul nur einmal und verknüpfen den vollständigen Abhängigkeitsgraphen vor der Auswertung. Ein Test mit gezielt überlappenden Importen und verzögerten Dateizugriffen verhindert sporadische Verknüpfungsfehler durch gemeinsame Abhängigkeiten. Das Laufzeitverhalten des Kalenders bleibt unverändert.

## Auf den Start von Chromium warten

Die Browsertests warten, bis Chromium den Debugging-Port vollständig geschrieben hat. Stockt der Start, folgt innerhalb des bisherigen Zeitlimits ein zweiter Versuch mit einem neuen Profil. Die Layoutprüfungen laufen weiterhin nur einmal.

## Commits

- [983792a](https://github.com/Cognis-Labs-HQ/Cognis/commit/983792abacfce6de3bda6ec69a6b9b85c8c1e634)
- [4d339be](https://github.com/Cognis-Labs-HQ/Cognis/commit/4d339be40ee44f2cf72f78490d809ca2da2fcac0)
