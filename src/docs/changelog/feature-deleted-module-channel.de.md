# Modulkanäle wiederherstellen

**Feature-Zweig:** feature-deleted-module-channel

## Kataloginhalte konsistent halten

Die Katalogaktualisierung bindet Manifest und Assets an einen Commit. Das Löschen eines zusammengeführten Branches trennt ein Modul dadurch nicht von seinen Übersetzungen. Kanallisten müssen vollständige hexadezimale Commit-IDs mit 40 oder 64 Zeichen liefern; gekürzte IDs werden vor dem Lesen der Kataloginhalte abgewiesen.

## Gelöschte Auswahl ersetzen

Gelöschte Kanäle wechseln zum aktuellen Standardbranch. Gültige Auswahlen und die Herkunft der installierten Version bleiben erhalten. Unvollständige oder fehlerhafte Abrufe erhalten den bisherigen vollständigen Katalog für einen erneuten Versuch. Zugriffsfehler privater Repositories bleiben sichtbar, wenn Branch-, Release- oder Manifest-Abfragen abgewiesen werden; zwischengespeicherte Inhalte und der gespeicherte Kanal bleiben erhalten.

## Verfügbare Updates anzeigen

Die Katalogaktualisierung folgt den Seiten von GitHub und verwendet geprüfte Versionen für unveränderte Commits erneut. Bei einem Fehler bleiben die zuletzt gespeicherten Updates sichtbar.

## Dialoge behalten ihre Gestaltung

Dialoge verwenden das neue Stylesheet auch dann, wenn der Browser es nicht speichern kann. Unvollständige Antworten lassen die bisherigen Stile unverändert.

## Commits

- [1218f77](https://github.com/Cognis-Labs-HQ/Cognis/commit/1218f77880f555ba45174a29d375c3bee5825622)
- [d43df50](https://github.com/Cognis-Labs-HQ/Cognis/commit/d43df50371d28231e72fcdfa41ba26b6c4b3fedf)
- [a9b746c](https://github.com/Cognis-Labs-HQ/Cognis/commit/a9b746c2ce4a6d0d28ab9ce6a603d333d8d7a528)
- [83719cd](https://github.com/Cognis-Labs-HQ/Cognis/commit/83719cdff9d3e598d4a7f2069140ac43e71b4429)
- [b8c721a](https://github.com/Cognis-Labs-HQ/Cognis/commit/b8c721a134f27bd53fa43cd45cf375fba5b9c59e)
