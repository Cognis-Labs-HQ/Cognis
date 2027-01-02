# Dialogvorbereitung

**Feature-Zweig:** feature-popup-preparation642

## Wartende Öffnungen abbrechen

Ein bereits abgebrochenes `openPopup` liefert `null`, ohne Ressourcen anzufordern. Ein Abbruch während der Stylesheet- oder Sprachvorbereitung liefert ebenfalls sofort `null`, ohne andere Öffnungen oder die gemeinsame Sprachinitialisierung abzubrechen. Fehlgeschlagene oder abgebrochene Öffnungen übernehmen weder Dialog, Fokus noch Scrollsperre. Sprachfehler bleiben ausdrücklich sichtbar und erlauben einen späteren Initialisierungsversuch.

## Fehlgeschlagene Stile neu laden

Dialogstile teilen `ui:popupPreparation` zwischen gebündelten und direkt geladenen Aufrufern. Jede ausdrückliche Öffnung teilt einen auf fünf Sekunden begrenzten Versuch, davon höchstens eine Sekunde für ein vollständig zwischengespeichertes Stylesheet oder eine laufende Cache-Aktualisierung. Fehlende, ungültige, leere, abgelehnte oder hängende Cache-Lesevorgänge führen innerhalb dieses Versuchs zum Netzwerkzugriff. Geladene Links werden wiederverwendet, laufende beobachtet. Bei Fehlern werden nur eigene Links entfernt; übernommene Links bleiben erhalten und fehlgeschlagene werden bei späteren Versuchen ausgeschlossen. Zeitüberschreitungen und Ladefehler lehnen `openPopup` ab, statt eine Schließaktion zu melden oder einen ungestalteten blockierenden Dialog zu öffnen. Aktive Aufrufer erhalten pro fehlgeschlagenem Versuch eine lokalisierte Fehlermeldung als Toast. Abgebrochene Aufrufer zeigen keine verspäteten Meldungen. Erst eine spätere ausdrückliche Öffnung versucht es erneut; es gibt keine automatische Wiederholungsschleife.

`primePopupStylesheet()` aktualisiert weiterhin das vollständige Stylesheet für die Offline-Wiederherstellung, bündelt gleichzeitige Aktualisierungen und protokolliert Fehler ohne Ablehnung. Aktualisierungen sind auf fünf Sekunden begrenzt. Verspätete Vorgänge verändern danach keine DOM-Stile; bereits an den Browser übergebene Cache-Storage-Schreibvorgänge können nicht zurückgenommen werden. Fehler deaktivieren spätere Dialogwiederherstellung nicht. Verankerte Vorschauen behalten ihren synchronen Controller, behandeln Vorbereitungsfehler, verbergen fehlgeschlagene Vorschauen und versuchen es bei einem späteren `show` erneut. `hide` und `destroy` verhindern verspätete Meldungen. Die vorhandene Laufzeitfehlerbehandlung erkennt eigene Stylesheet-Fehler ohne rekursive Meldung.

Tutorial-Ziele, Abschlusskennungen, Aktionen, Weiter, Zurück, Neustart und Wiederholung bleiben unverändert. Fokus, verschachtelte Dialoge, Verwerfungsbestätigung, Aktionen, Zeitlimits und Rückabwicklung sichtbarer Dialoge behalten ihre Verträge. Die gemeinsame UI besitzt keine eigene Paketversion.

Die Fünf-Sekunden-Grenze gilt für den Stylesheet-Versuch. Dialogbeschriftungen und Fehlermeldungen der Vorbereitung verwenden den gebündelten Sprachkatalog mit Sprachauswahl und strikter Prüfung fehlender Schlüssel, ohne separate Übersetzungsanfrage. Erfolgreiche verankerte Vorschauen lösen keine Dialogbeschriftungen auf.

Native Browser-Regressionstests prüfen einen gemeinsamen Stylesheet-Abruf, Abbruch vor dem Dialog, eine einmalige Fehlermeldung, ausdrückliche Wiederholung, angewandte CSS-Regeln, Freigabe der Scrollsperre und Wiederherstellung des Fokus bei 390 und 1440 Pixeln.

## Commits

- [159312a](https://github.com/Cognis-Labs-HQ/Cognis/commit/159312aacb50c9bbba134b9bcd4ec59ed0920545)
- [a745537](https://github.com/Cognis-Labs-HQ/Cognis/commit/a74553798ddcdf2523b81924ec0674d0b6fb0828)
- [0c6e9ee](https://github.com/Cognis-Labs-HQ/Cognis/commit/0c6e9ee2fecdb927d01bd2c253f8503bbce6f9e3)
