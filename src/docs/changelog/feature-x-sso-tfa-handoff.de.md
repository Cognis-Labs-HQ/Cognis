# SSO-Prüfung fortsetzen

**Feature-Zweig:** feature-x-sso-tfa-handoff

## Vorhandene Prüfung fortsetzen

SSO-Konten mit TFA kehren zur normalen Anmeldung zurück und prüfen den bereits versandten Code. Erneut versuchen und Abbrechen behandeln unterbrochene Anmeldungen ohne neue Sitzung oder E-Mail. Auth 2.2.26 stellt eine kurzlebige HttpOnly-Fortsetzung bereit; X SSO 1.0.63 nutzt die ausdrückliche Markierung der Anmeldeseite.

## Ausstehende Versuche schützen

Ablauf, atomare Prüfung, Abbruch, Ersetzung und Abmelden machen den passenden serverseitigen Versuch ungültig. Ältere Tabs können neuere Versuche nicht abbrechen oder deren Cookie überschreiben. Verspätete Browserarbeit bleibt auf das aktuelle Formular beschränkt.

Study nutzt die verfügbare Höhe neben den schwebenden Aktionen. Die Dokument-Bildlaufleiste folgt dem aktiven Design und erscheint nur bei überstehendem Inhalt.

## Moduleinrichtung verfügbar halten

„Adapter konfigurieren“ öffnet die Verwaltung, ohne die abgebrochene Marktplatzaktualisierung als Fehler zu melden. Meeting-Module können eine abgeschlossene Kontolöschung über Auth prüfen, bevor sie Meeting-Daten entfernen. Die Beschriftungen im Seitenmenü beginnen bei jeder Breite an derselben Kante, auch bei einem Zeilenumbruch.

## Voraussetzungen für Freigaben prüfen

Share prüft die Anforderungen der Anbieter vor dem Zugriff auf freigegebene Inhalte. Jeder Anbieter verwaltet seine Dialoge und prüft die Antworten.

## Freigegebene Meetings öffnen

Gäste sehen offene Anforderungen vor der Abfrage des Linkpassworts. Nach der Freigabe werden das Raumpasswort und der Chatschlüssel für den autorisierten Raum automatisch geladen.

## Den ausgewählten Release-Kanal aktualisieren

Eine Quellenaktualisierung prüft den ausgewählten Release-Kanal oder, wenn keiner gewählt ist, den installierten Kanal. Der Katalog liest die Metadaten anderer Kanäle aus dem ermittelten Commit. Bei Fehlern bleiben bestehende Einträge sichtbar und ein Warnhinweis erscheint.

## Gastseiten auf ihren Sitzungsumfang begrenzen

Wer beim Navigieren eine Freigabeanforderung abbricht, bleibt auf der Freigabeseite mit offenem Status. Gastsitzungen überspringen Konto-Snapshots, Profileinstellungen, Navigationsplugins für Konten und die Übermittlung von Browserdiagnosen an den Server.

## Raumautorisierung an Messages binden

Die externe Raumautorisierung steht bei deaktiviertem Messages-Adapter nicht zur Verfügung. Beim Aktivieren werden die weiterhin registrierten Anbieter-Hooks wieder wirksam.

## Anmeldung nach Ablauf wiederherstellen

Wenn ein Bestätigungsversuch abgelaufen ist, stellt „Erneut versuchen“ die Eingabefelder und die eingerichteten SSO-Schaltflächen wieder her.

## Share-Ablauf an das Gateway binden

Share verwaltet den Ablauf zum Laden von Inhalten. Eine fehlgeschlagene Initialisierung entfernt ihn. Beim erneuten Aktivieren des Gateways stehen der Ablauf und seine aktiven Anforderungs-Hooks wieder zur Verfügung.

## Live-Sitzungen für Gäste

Deine freigegebene Sitzung ist beendet. Melde dich an oder registriere dich, um Cognis weiter zu nutzen.

## Anmeldung nach Ablauf fortsetzen

Nach Ablauf eines Prüfversuchs stellt „Erneut versuchen“ die Anmeldung mit Zugangsdaten wieder her, auch wenn das Pflichtfeld für den Code noch im Formular steht. Auth zieht die Funktion zur Darstellung bei Deaktivierung zurück.

## Gastsitzungen beenden

Share lädt den Anbieterkatalog neu, wenn eine Freigabe eine Anforderung meldet. Der optionale Rückruf `onSubmitted` läuft nach Bestätigung durch den Server, auch wenn als Nächstes ein Linkpasswort abgefragt wird. Eine neue Freigabe beginnt mit neuen Gastdaten. Nach Ende einer Live-Freigabe stehen Anmeldung und Registrierung zur Auswahl. Chat und Benachrichtigungen zeigen den generierten Gastnamen.

## Einwilligung für Gäste laden

Der Browserkatalog enthält aktive eigenständige Anbieter, die Ablauf-Hooks ohne Capability-IDs registrieren. Eine direkt geöffnete Freigabe übernimmt das Sitzungsergebnis der Seitenauthentifizierung. Sie prüft die Einwilligung einmal und übergibt den aufgelösten Inhalt an die Seite.

## Einwilligung bei Freigaben

Share antwortet bei offenen Anforderungen mit HTTP 202. Die Einwilligungsabfrage gehört zum Öffnen einer Freigabe.

## Konto nach Abbruch wiederherstellen

Bricht eine Navigation die Aktivierung des Gastschlüsselbunds ab, beendet Share den temporären Schlüsselbund und stellt die vorherigen Zugangsdaten wieder her, solange sie dem abgebrochenen Versuch zugeordnet sind. Eine neuere Sitzung behält ihre Zugangsdaten.

## Gäste zum Dashboard weiterleiten

„Zurück zum Dashboard“ ruft die Dashboard-Seite auf, damit die bestehende serverseitige Weiterleitung für Gäste die Anmeldung öffnet.

## Anmeldehilfe neben die Überschrift verschieben

Die Anmeldeseite öffnet ihre Anleitung über dieselbe Fragezeichen-Schaltfläche wie der Seitenrahmen.

## Einwilligung vor der Kontoerstellung prüfen

„Konto erstellen“ öffnet bei der Registrierung den Einwilligungsdialog für die einzelnen Dokumente. Beim Abbrechen bleibt das Formular verfügbar und es wird kein Konto erstellt.

## Benutzernamen vor der Einwilligung prüfen

Die Registrierung prüft den gewünschten Benutzernamen vor dem Einwilligungsdialog und weist darauf hin, wenn ein anderer Name nötig ist. Das Registrierungs-Gateway prüft Richtlinie und Benutzernamen in einem mehrstufigen Ablauf.

## Anmeldeanleitung erweitern

Die Anmeldehilfe befindet sich oben rechts im Anmeldebereich. Die Anleitung berücksichtigt Registrierung und Einmalanmeldung, wenn die jeweiligen Bedienelemente verfügbar sind.

## Fehlerseiten nur bei Bedarf scrollen

Die Fehleransicht passt sich ihrem Inhalt an. Lange Meldungen werden mit dem Dokument gescrollt.

## Registrierungsprüfungen an ihre Gateways binden

Das Registrierungs-Gateway verwaltet den Prüfablauf und stellt ihn beim erneuten Aktivieren wieder her. Auth veröffentlicht die Benutzernamenprüfung als versionierte Capability für Erweiterungen.

## Anmeldehilfe verfügbar halten

Wird die Anmeldung während der Initialisierung verlassen, werden ihre Ressourcen freigegeben. Die Anmeldehilfe lässt sich beim nächsten Besuch öffnen.

## Commits

- [0e14cb6](https://github.com/Cognis-Labs-HQ/Cognis/commit/0e14cb64c42f3c5ae96710fdd1ae404db6875aed)
- [179b66a](https://github.com/Cognis-Labs-HQ/Cognis/commit/179b66ae334ffbda6a40877b39c5fa08b7005391)
- [6c07f0e](https://github.com/Cognis-Labs-HQ/Cognis/commit/6c07f0e711d0e2123a32602e13e6e4e35b935aa0)
- [ac1b45e](https://github.com/Cognis-Labs-HQ/Cognis/commit/ac1b45e4d85ad423630b2c848ca2788f5c2f40bf)
- [091f65b](https://github.com/Cognis-Labs-HQ/Cognis/commit/091f65b1e729d3fda6f2828fb97beb6b4132b55e)
- [f2bd043](https://github.com/Cognis-Labs-HQ/Cognis/commit/f2bd0437d74923d773d408a4b12e31f7fb180eee)
- [556d53f](https://github.com/Cognis-Labs-HQ/Cognis/commit/556d53fb9bdf0fd1132c0b5b4d8e2261fa32a054)
- [256fb40](https://github.com/Cognis-Labs-HQ/Cognis/commit/256fb409621c15bf1a27603f7ff9aea84f49f442)
- [cdf759a](https://github.com/Cognis-Labs-HQ/Cognis/commit/cdf759a00ac22fc2461e818018a08cd20be855ef)
- [d3c5221](https://github.com/Cognis-Labs-HQ/Cognis/commit/d3c5221109dc4b199ec003562704f237b2101d35)
- [10f3cae](https://github.com/Cognis-Labs-HQ/Cognis/commit/10f3cae0e7f8902bcc7b506089421dd098e86500)
- [2925f78](https://github.com/Cognis-Labs-HQ/Cognis/commit/2925f78f32d23a988fbbd2b529a508026c3e60fc)
- [f96cff5](https://github.com/Cognis-Labs-HQ/Cognis/commit/f96cff5eb73d61462dbccd7efd61edd82de2d9e4)
- [51c0483](https://github.com/Cognis-Labs-HQ/Cognis/commit/51c0483e9b192428b8a8ea45258fb83ecb615278)
- [d9b6df2](https://github.com/Cognis-Labs-HQ/Cognis/commit/d9b6df2ea120e211ee1b298af3b8f1dd0042d4a8)
- [eef8e0a](https://github.com/Cognis-Labs-HQ/Cognis/commit/eef8e0aae227e5054ddf0bef1a231868fe80db4a)
- [d59a914](https://github.com/Cognis-Labs-HQ/Cognis/commit/d59a9148b54f373e1762168b58c6abc532c73e7f)
- [3b3c8b7](https://github.com/Cognis-Labs-HQ/Cognis/commit/3b3c8b7d6004f8d0297896687601a5e4f399ab7b)
- [119d48d](https://github.com/Cognis-Labs-HQ/Cognis/commit/119d48d1b99f1710893cfbb15cf3bc8319cf3d77)
- [401a1a9](https://github.com/Cognis-Labs-HQ/Cognis/commit/401a1a98100a5dbef83d194a836a721cf1fb39ff)
- [8b9ca6e](https://github.com/Cognis-Labs-HQ/Cognis/commit/8b9ca6ee9d4aebf9d75dfd0ff7bcba5131653e96)
- [a749e50](https://github.com/Cognis-Labs-HQ/Cognis/commit/a749e50708d865d7cb88f132235c6987c9320c14)
- [9d565da](https://github.com/Cognis-Labs-HQ/Cognis/commit/9d565da5e2d202e5f004cd403cf0bb875521ccf4)
- [11f3371](https://github.com/Cognis-Labs-HQ/Cognis/commit/11f33718f3fff4e4099d3be7d4b9fc34a98fb9c6)
- [ff23640](https://github.com/Cognis-Labs-HQ/Cognis/commit/ff23640e4d405cd78a5f71e568cb22797817c15b)
- [e0f7f7e](https://github.com/Cognis-Labs-HQ/Cognis/commit/e0f7f7e6a2055e0be1f8fecda3723d5be74e2ed2)
- [902bbd1](https://github.com/Cognis-Labs-HQ/Cognis/commit/902bbd1215e7ffb54dbb6ee6f80ce00d780c1d30)
- [7c0402e](https://github.com/Cognis-Labs-HQ/Cognis/commit/7c0402e1af0f61f11bca93ef57c7657f42510a8c)
- [dcf6c3d](https://github.com/Cognis-Labs-HQ/Cognis/commit/dcf6c3d59378ddadc2a80381aec90351cc06a8a6)
- [2585f95](https://github.com/Cognis-Labs-HQ/Cognis/commit/2585f95175404a374fb8203f23d8e4e321196a40)
- [ebf008b](https://github.com/Cognis-Labs-HQ/Cognis/commit/ebf008b9c75e85cb807aff4be048c4c33f89a9ce)
- [8d03185](https://github.com/Cognis-Labs-HQ/Cognis/commit/8d03185be01b96351ccb6cabc28c7bd292b13d2d)
- [31e142d](https://github.com/Cognis-Labs-HQ/Cognis/commit/31e142da81b443df1e5b8c258eccd9b4956f2ac6)
- [9269fcb](https://github.com/Cognis-Labs-HQ/Cognis/commit/9269fcba3d2750ad939cd7f5274ecafef067f85d)
- [68f6536](https://github.com/Cognis-Labs-HQ/Cognis/commit/68f6536a01136866d44aaa60393f7f9ef809aeac)
- [7c3259f](https://github.com/Cognis-Labs-HQ/Cognis/commit/7c3259f8aa98135529a8a80253c9bf87775205b6)
