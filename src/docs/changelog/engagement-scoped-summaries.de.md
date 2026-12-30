# Gemeinsame Ranglisten und Modulbelohnungen

**Feature-Zweig:** engagement-scoped-summaries

## Ranglisten und Belohnungen nach Anbieter trennen

Externe Module verwenden anbieterspezifische Funktionen. Der Host setzt die Anbieterkennung, ergänzt Nachweis- und Abzeichenkennungen und liefert über `engagement:recordActivity` den gespeicherten Beleg. `engagement:ledger.summary(participantId)` zeigt aktive EP und Auszeichnungen des Moduls. Beim Start registrierte Definitionen werden beim Entfernen freigegeben. Verdiente Abzeichen bleiben erhalten.

`engagement:leaderboards` erstellt eine eigene Rangliste mit Nachweisen, Zugriffsprüfung, Beschriftungen und Speicher. Study liefert Übungsereignisse und Klassenrechte und lädt den bestehenden Stand aus study_leaderboard_state samt archivierten Saisons.

## Verdiente Abzeichen anheften und Gäste prüfen

Praktische Abläufe für Profile und Beiträge. Wähle unter Profil bearbeiten bis zu drei verdiente Abzeichen aus. Nur Personen mit Zugriff auf das vollständige Profil sehen die Auswahl.

Für interaktive Inhalte prüft `share:liveGuest(request, target)` resourceType, resourceId und requiredCapability. Bewahre subject und matches auf dem Server auf. Prüfe die Mitgliedschaft bei jeder Aktion und entferne die Prüfung beim Austritt. Nach dem Widerruf einer Einladung benötigen bestehende Gäste weiterhin gültige Zugangsdaten.

## Ranglistennachweise bei gleichzeitigem Spielen schützen

Gleichzeitige Übermittlungen können denselben Nachweis je Definition und Kriterium nicht doppelt werten. Schlägt das Speichern einer Ungültigerklärung fehl, bleibt die bestätigte Rangliste bis zum erfolgreichen erneuten Versuch erhalten.

## Live-Sitzungen bei kurzen Verbindungsabbrüchen erhalten

Der Host kann eine dafür registrierte Live-Seite ausblenden, ohne ihre Sitzung zu verwerfen. Bis zur Wiederherstellung sind Inhalte nicht sichtbar oder bedienbar; die Offline-Navigation und Zugriffsregeln bleiben unverändert.

## Angemeldete Teilnehmer ohne Gastwechsel zulassen

Angemeldete Teilnehmer behalten ihr Konto auch bei öffentlichen Live-Links. Teilen prüft eine kurzlebige kontogebundene Zugangsbestätigung; anonyme Besucher verwenden weiter begrenzte Gastzugangsdaten.

## Belohnungen bei Kontolöschung entfernen

Die bestätigte Kontolöschung entfernt Engagement-Daten des Hosts und Belohnungen im Arbeitsspeicher. Ein neues Konto übernimmt keine gelöschten EP, Auszeichnungen oder Booster. Die Löschung wartet auf laufende Schreibvorgänge und entfernt Snapshot-Blöcke atomar.

## Das tatsächliche Ergebnis einer Einladungsänderung melden

Die Freigabe-Route liest das kanonische Ergebnis der Speicherung, auch wenn ein optionaler Validierungshook zuerst ausgeführt wird und kein Ergebnis liefert. Erfolgreiche Änderungen an Bezeichnung, Ablaufzeit und Berechtigungen geben den aktualisierten Token statt eines falschen 404-Fehlers zurück.

## Gültige Gastplätze nach Ablauf des Links behalten

Ein Live-Renderer kann zusätzlich `page.liveGuestAdmission: true` deklarieren, wenn die Ressource die weitere Platzberechtigung über `share:liveGuest` selbst verwaltet. Der Browser ignoriert für diesen Gast die Linkstatuscodes 401, 403 und 404 sowie Link-Widerrufsbenachrichtigungen. Eine 410-Sitzungsschließung bleibt maßgeblich. Die Ressource muss Mitgliedschaft und aktuelle Zugangsdaten bei jeder Aktion prüfen und Platzschließungen behandeln; statische Freigaben und andere Live-Renderer behalten die normale Linküberwachung.

## Autorisierte Übungsinhalte

Server-Sprachanbieter können `study:library:provider.readPracticeContent(actor, schemaId)` mit verifizierter Konto-ID und Rolle aufrufen. Das Ergebnis enthält nur Einträge aus den aktuell globalen, persönlichen und lesbaren Klassenbereichen dieses Schemas einschließlich referenzierter versteckter Definitionen sowie kanonische erzeugte Formen nach Eintrags-ID. Die Bibliothek prüft die Bereiche vor der Rückgabe erneut und lehnt veraltete Lesevorgänge nach Deaktivierung und erneuter Aktivierung ab. Klassenmitgliedschaften werden nicht erteilt. Private Einträge dürfen nicht in globalen Katalogen oder geteilten Räumen erscheinen. Der Lesevorgang läuft über `study:library:practiceContent`.

Mit `resolvePracticeForms(schemaId, records)` desselben Anbieters lassen sich mitgelieferte Basiskarten anhand des registrierten Schemas auflösen, ohne Kontodaten zu lesen. So nutzen auch öffentliche Spielpakete den kanonischen Transformationspfad.

## Commits

- [a2462d5](https://github.com/Cognis-Labs-HQ/Cognis/commit/a2462d577f5f69abb882b8a91df541d30e67201a)
- [7a4ced5](https://github.com/Cognis-Labs-HQ/Cognis/commit/7a4ced5c800ca16c5ce8c33cfaa17d533a710b08)
- [bb00c46](https://github.com/Cognis-Labs-HQ/Cognis/commit/bb00c468737c86e0d9223f861d35b402329f93a8)
- [17db918](https://github.com/Cognis-Labs-HQ/Cognis/commit/17db91892c2ed5df8c68ecae5d097882f092988c)
- [1dd6a86](https://github.com/Cognis-Labs-HQ/Cognis/commit/1dd6a8676c0c1c9a7223d8670b64546972a28a9f)
- [8cd3790](https://github.com/Cognis-Labs-HQ/Cognis/commit/8cd37907e26f42ff8fa36ed893dfb80d641cff26)
- [320d99d](https://github.com/Cognis-Labs-HQ/Cognis/commit/320d99d1e176074c43e1246757abc3b4c75537ae)
- [253e031](https://github.com/Cognis-Labs-HQ/Cognis/commit/253e03183bd22576e243368da1b0cba5bed6681a)
