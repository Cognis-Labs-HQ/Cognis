# Anwendung

Erstellen oder überarbeiten Sie ein Dokumentpaket und prüfen Sie dessen vorgeschriebene Gliederung vor dem Einreichen.

## Voraussetzungen

Bestimmen Sie die zuständige Komponente oder das Kernthema und prüfen Sie die unterstützten Aktionen anhand der Implementierung. Bereiten Sie alle vier Sprachen vor: `en`, `de`, `id` und `ja`.

## Beispiele

Kopieren Sie für jede Sprache die drei Rollenvorlagen aus `.github/documentation/` in das `docs/`-Verzeichnis der Komponente. Bei Kernthemen verwenden Sie das Themenverzeichnis unter `src/docs/` und benennen jede README-Vorlage in INFO um. Behalten Sie großgeschriebene Basenamen und Sprachsuffixe bei. Ersetzen Sie alle Anweisungen durch geprüfte Inhalte; bewahren Sie die Überschriften aus der [Gliederungsmatrix](/docs/standard/technical).

Deklarieren Sie im Komponentenmanifest die englischen Pfade für README, USAGE und TECHNICAL. Kernthemen werden über Verzeichnisse erkannt und benötigen kein eigenes Manifest. Führen Sie diese Befehle im Repository-Stamm aus:

Prüfen Sie bei einem vorhandenen Thema alle drei Dokumente gemeinsam und finden Sie die zugehörigen Routen, exportierten Typen, Fähigkeitsregistrierungen und Tests des Eigentümers mit `rg`. Überarbeiten Sie vorhandene Abschnitte statt Versionshinweise anzuhängen. API-Signaturen und Integrationsbeispiele stehen in der technischen Referenz; echte Anwender- und Betriebsabläufe in der Nutzung. Prüfen Sie dieselbe Änderung in allen vier Sprachen und verweisen Sie bei gemeinsamen Verträgen auf den Eigentümer. Erkennen Sie unbeabsichtigte Änderungen mit Git diff. Führen Sie gezielte Prüfungen zuerst aus, dann die vollständige Dokumentationsprüfung vor dem Erstellen oder Aktualisieren eines Pull Requests. Bei Quellcodeänderungen fügen Sie neue Dateien dem Git-Index hinzu und führen Sie `npm run check:comments -- --base <PR-base>` mit dem tatsächlichen Zielzweig oder SHA aus.

```sh
npm run check:docs
node --experimental-vm-modules --import tsx --test src/tooling/tests/documentation/*.test.js
```

## Erwartete Ergebnisse

Die Dokumentationsprüfung meldet `Component documentation bundles and requested branch comparison are valid.` Die Tests prüfen alle ausgelieferten Pakete und verwerfen veränderte Gliederungen. Die Abschnittsmatrix der lokalisierten Standards muss dem Validierungsschema entsprechen.

## Fehlerbehebung

Bei `Required H2 order` stellen Sie die exakten Überschriften und deren Reihenfolge für Rolle und Sprache wieder her. Bei `Empty section` oder `Missing introductory paragraph` schreiben Sie sichtbaren komponentenspezifischen Text; Kommentare zählen nicht als Inhalt. Schließen Sie Codeblöcke mit demselben Zeichen in ausreichender Länge. Verschieben Sie Code und Endpunktspezifikationen aus Info. Korrigieren Sie bei Verweisfehlern Quelle oder Ziel, statt hilfreiche Verweise zu entfernen.
