# Prüfung auf fest codierte Fehlerprotokolle

**Feature-Zweig:** fix-diagnostic-event-review

## Neue Fehlerprotokolle in Pull Requests prüfen

Die automatische Prüfung markiert neue Fehlerprotokolle mit fest codiertem Freitext. Verwenden Sie stabile Ereigniskennungen und strukturierte Metadaten für die Diagnose.

## Gültigkeitsbereiche und fehlende Git-Historie berücksichtigen

Die Prüfung löst Meldungen und Logger-Aliasse in ihrem jeweiligen Gültigkeitsbereich auf. Fehlen Git oder die Historie des Arbeitsverzeichnisses, meldet CI den übersprungenen Vergleich und setzt den Build fort.

## Bedingte Meldungen in Konstanten prüfen

Die Diagnoseprüfung untersucht beide Zweige einer bedingten Fehlermeldung, auf die eine Konstante verweist.

## Weitere Formen von Fehlermeldungen prüfen

Die Prüfung erfasst logische Ausweichwerte, TypeScript-Typzusicherungen und zusätzliche Zeichenketten, die das Browser-Protokollierungs-Gateway ausgibt.

## Logger-Abfragen des Hosts erkennen

Die Prüfung berücksichtigt die Logger-Abfragen des Hosts und akzeptiert Laufzeitmeldungen, denen nur Satz- oder Leerzeichen hinzugefügt werden.

## Verschachtelte Meldungen und Browserprotokolle prüfen

Die Prüfung erfasst Meldungszweige in Vorlagen und Verkettungen sowie fest codierten Freitext in strukturierten Browserdiagnosen.

## Commits

- [4727a7f](https://github.com/Cognis-Labs-HQ/Cognis/commit/4727a7fdb8d91ef82c1985f3d35efa4ecd698d00)
- [bf02cf4](https://github.com/Cognis-Labs-HQ/Cognis/commit/bf02cf49f252219217ca4d6cba101ea3cf898e18)
- [d003cd5](https://github.com/Cognis-Labs-HQ/Cognis/commit/d003cd5b17425b39c2317fb5839010bd8f035cb8)
- [b0e4dd0](https://github.com/Cognis-Labs-HQ/Cognis/commit/b0e4dd01ef104f5f3e8193000e31c4d6d73d3fa2)
- [c95fd74](https://github.com/Cognis-Labs-HQ/Cognis/commit/c95fd74545e11494edd322b0c01bd0a6e3ec0281)
- [34758fd](https://github.com/Cognis-Labs-HQ/Cognis/commit/34758fd22934c42c810e765a8669cfcc7a798892)
- [ec34b3f](https://github.com/Cognis-Labs-HQ/Cognis/commit/ec34b3f0e86a5d0017aef193c44411442f8d9e1b)
