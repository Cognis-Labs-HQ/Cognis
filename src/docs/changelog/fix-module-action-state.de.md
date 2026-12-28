# Geplante Modulupdates

**Feature-Zweig:** fix-module-action-state

## Prüfungen und Updates planen

Administratoren können Prüfungen und automatische Updates getrennt planen und einzelne Module weiterhin manuell aktualisieren. Die Marktplatztour erklärt beide Zeitpläne und Ausnahmen. Aktivitäten zeigen Zeiten nach Ihren Vorgaben an. Übersetzte Fehlermeldungen helfen beim nächsten Versuch.

## Modulvorgänge verfolgen

Karten zeigen Status und Update-Richtung an. Lange Beschriftungen werden umgebrochen. Alle Administratoren sehen wartende und laufende Vorgänge sowie die letzten Ergebnisse. Aktionen für Module mit gemeinsamen oder direkten Pflichtabhängigkeiten warten aufeinander. Unabhängige Module können parallel verarbeitet werden. Wenn ein geplantes Update Module deaktiviert, aktualisiert die geöffnete Modulseite die Navigation und entfernt die zugehörigen Bedienelemente im Browser. Sie können die Modulseite während eines Vorgangs neu laden und den Fortschritt weiterverfolgen, während die Modulrouten aktualisiert werden. Die letzten Vorgänge enthalten manuelle und automatische Katalogaktualisierungen mit zehn Ergebnissen pro Seite. Der Marktplatz gruppiert Module nach Kategorien und lässt sich ab der sechsten Zeile scrollen. Beim Filtern bleiben Karten und Schaltflächen so breit wie in einer vollen Reihe. Der Marktplatz verwendet die Kategorien der Module. Pro Modul sind bis zu zwei allgemeine Kategorien möglich.

Wird ein Modul während der Wartezeit wieder aktiviert, stoppt Cognis die Deinstallation vor dem Löschen von Inhalten. Deaktivieren Sie das Modul vor dem nächsten Versuch. Bei einem Whiteboard-Update bleibt der Menüpunkt für Besprechungen sichtbar.

Beim Zurückkehren aus der Detailansicht bleibt die Fortschrittsanzeige animiert und der Text zum Kanalwechsel bricht innerhalb der Karte um.

## Offline-Speicher begrenzen

Cognis begrenzt optionale öffentliche Dateien und schafft Platz für Offline-Berechtigungen. Online-Seiten bleiben bei vollem Browserspeicher nutzbar. Bei einem Update bleiben freigegebene Moduldateien auch dann offline verfügbar, wenn der Platz für eine zweite Kopie fehlt.

## Verwaltungsprotokolle durchblättern

Verwaltungsprotokolle und letzte Vorgänge nutzen dieselbe Seitennavigation wie die Schlüsselbundprotokolle. Wartende und laufende Vorgänge erscheinen zusammen mit abgeschlossenen und fehlgeschlagenen Vorgängen. Bei Modulvorgängen stehen Startzeit und Status in getrennten Spalten. Schlüssel und Protokolle verwenden dieselben Tabellenstile und jeweils eine eigene Seitennavigation. Beim Eintreffen neuer Protokolleinträge bleibt der Tastaturfokus auf der aktiven Schaltfläche zum Blättern. Auf der ersten oder letzten Seite wechselt er zur verfügbaren Richtung. Beim Blättern mit der Tastatur bleibt der Fokus in der Seitennavigation der jeweiligen Tabelle für Schlüssel oder Protokolle. Wenn sich der Status eines Modulvorgangs ändert, können Sie mit der Tastatur weiter durch die letzten Vorgänge blättern.

## Vollständige Ergebnislisten

Suche, Protokolle, Benachrichtigungen und Modulverlauf zeigen alle Treffer an, sofern keine Teilmenge angefordert wurde. Die Seitengröße bestimmt die Anzahl der gleichzeitig sichtbaren Einträge.

## Protokollverlauf

Protokolle zeigt zehn Einträge der aktiven Datei pro Seite. Wählen Sie Daten aus, um passende aufbewahrte Archive einzubeziehen. Wählen Sie einen Tag oder zwei Daten für einen Zeitraum. Nur Tage mit Protokollen sind wählbar. Die Standardstufe ist Info. Alle zeigt auch Debug-Einträge. Schlägt das Erstellen oder Entfernen eines Archivindexes fehl, gelten für die Warnung das konfigurierte Konsolenformat und die getrennten Schwellenwerte für Konsole und Datei. Aktuelle Protokolle bleiben verfügbar.

## Speicher und Registrierung

Kontingente — Wählen Sie Größe und Einheit für den globalen Standard oder einen Namensraum und speichern Sie die Einstellung. Verschieben Sie die native Registrierung oder einen registrierten SSO-Anbieter nach Aktiv und speichern Sie. Für SSO muss auch die Anmeldung beim Anbieter aktiviert sein. Aktivieren Sie unter „Methoden“ die native Registrierung, um „Einladungsberechtigte“ zu bearbeiten. Verschieben Sie Gründer oder Administratoren zwischen Verfügbar und Aktiv mit der Maus, der Eingabe- oder der Leertaste.

## Profilinitialen

Kopfzeile, Anwesenheitslisten und Profilvorschau zeigen dieselben Initialen und Farben. Verifizierte Gäste sehen die Initialen von Community-Profilen. Bei nicht sichtbaren Profilen erscheint ein Fragezeichen.

## Verwaltung und Kontomenü

Öffnen Sie den Kalender, wählen Sie die Protokolltage und klicken Sie auf Aktualisieren. Der Kalender bleibt bis zum Öffnen geschlossen. Das Kontomenü zentriert die Initialen und aktualisiert sie, wenn der Anzeigename geladen ist.

## Commits

- [6b1d64b](https://github.com/Cognis-Labs-HQ/Cognis/commit/6b1d64b244036bef7187fdce311e009f993ad55f)
- [015287e](https://github.com/Cognis-Labs-HQ/Cognis/commit/015287ecd09ca013799f9356a13bc3670fb39dbb)
- [f1558a7](https://github.com/Cognis-Labs-HQ/Cognis/commit/f1558a74771a5a5e7b3cd50b3678cc89179ba378)
- [cd29510](https://github.com/Cognis-Labs-HQ/Cognis/commit/cd29510512450c7bbce99184137af4b8ba2a66de)
- [dd16a5b](https://github.com/Cognis-Labs-HQ/Cognis/commit/dd16a5b6420ff1272cd21decb4e520510def143e)
- [b9a590f](https://github.com/Cognis-Labs-HQ/Cognis/commit/b9a590ff739ed60e0f666b77af62c8673ff18ecf)
- [6b41a32](https://github.com/Cognis-Labs-HQ/Cognis/commit/6b41a3257a3cf6885e8bd3380f5365c32dc04f08)
- [73e9886](https://github.com/Cognis-Labs-HQ/Cognis/commit/73e98867128d3886b519c5a70b436a374f73a027)
- [0f246c0](https://github.com/Cognis-Labs-HQ/Cognis/commit/0f246c0d6030a6d32f6cfe024f16720a7510b134)
- [a826641](https://github.com/Cognis-Labs-HQ/Cognis/commit/a826641c9e9e069af0147db1bae935a73a3068f6)
- [3ad4441](https://github.com/Cognis-Labs-HQ/Cognis/commit/3ad44412ea36d7e0ad6cc6ec8ca8ab208b65ddbd)
- [c831624](https://github.com/Cognis-Labs-HQ/Cognis/commit/c8316241c06dea2482fdf47df815b75a1a0aa8a7)
- [1c4b697](https://github.com/Cognis-Labs-HQ/Cognis/commit/1c4b697b46e78a06503d058f26cb8c3d82a49064)
- [1f66750](https://github.com/Cognis-Labs-HQ/Cognis/commit/1f66750f5b55b4f42e68b140f4f7de787e888cc4)
- [0bb99eb](https://github.com/Cognis-Labs-HQ/Cognis/commit/0bb99ebaf5d4489d71b4d60c377d70681f2e21c1)
- [5fd7d06](https://github.com/Cognis-Labs-HQ/Cognis/commit/5fd7d0680a10ae8a99434fe5b29a525516fbaeee)
- [841d514](https://github.com/Cognis-Labs-HQ/Cognis/commit/841d51496d08a487e8e51deaa0ec4d40d9fc8ba1)
- [5b93525](https://github.com/Cognis-Labs-HQ/Cognis/commit/5b935259c166be6c37e79f88794fd1a22609e6ad)
- [58f8ef2](https://github.com/Cognis-Labs-HQ/Cognis/commit/58f8ef2368ed7e55e5eea38499aeed2d6f83ac4a)
- [770d54c](https://github.com/Cognis-Labs-HQ/Cognis/commit/770d54caa3fd2064d4c629ecda3cee4e9d86f365)
- [c719812](https://github.com/Cognis-Labs-HQ/Cognis/commit/c7198126f5981580a2b75728a65cdf34aee73f27)
- [05081f0](https://github.com/Cognis-Labs-HQ/Cognis/commit/05081f0ab3e984ac1e775285a25d9e67b629bdd1)
- [ed4726d](https://github.com/Cognis-Labs-HQ/Cognis/commit/ed4726dfffbcf46093dea3c070f63ec2e1be725f)
- [2064f79](https://github.com/Cognis-Labs-HQ/Cognis/commit/2064f79d8820e3e1b3f6e616b2e5b286ee056b6f)
- [b9b293d](https://github.com/Cognis-Labs-HQ/Cognis/commit/b9b293d6b043fd7502f3551cfa62931cb679ef32)
- [f9b41f9](https://github.com/Cognis-Labs-HQ/Cognis/commit/f9b41f9d37cee1de50c9b9918a10543fe83bfca1)
- [07cf7d6](https://github.com/Cognis-Labs-HQ/Cognis/commit/07cf7d632d71770fa965a0d817fd77878a2bd236)
- [8f66e99](https://github.com/Cognis-Labs-HQ/Cognis/commit/8f66e990461dcd95e5f860568028223039fc16a1)
