# Anwendung

Praktische Abläufe für Dateiprotokolle.

## Voraussetzungen

Der Protokollpfad muss beschreibbar und passend zur Aufbewahrung dauerhaft sein.

## Beispiele

Wählen Sie eine Einheit für die Rotationsgröße. Cognis speichert den Schwellenwert in Bytes.

Lege Stufe, Rotationsgröße, Archivanzahl und Kompression fest und prüfe neue und rotierte Dateien.

## Erwartete Ergebnisse

Das Logging-Gateway schreibt und rotiert; null Archive bewahren keine rotierten Dateien.

## Fehlerbehebung

Prüfe Rechte, freien Platz und Aufbewahrung vor der Suche nach älteren Einträgen.
