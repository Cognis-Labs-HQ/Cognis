# Technische Referenz

Öffentliche Schnittstellen und Betriebsregeln von Zwei-Faktor-Anmeldung.

## Schnittstellen

### Architektur

`src/gateways/tfa/gateway.ts` definiert `CoreTfaGateway`. Diese Klasse verwaltet Adapter, delegiert methodenspezifisches Setup und Login-Verify an Adapter und zentralisiert gemeinsame Richtlinien wie Recovery-Codes, bevorzugte Methoden und globale Erzwingung.

Bootstrap in `src/gateways/tfa/bootstrap.ts`:

1. `DatabaseTfaStore` erzeugen und Schema sicherstellen.
2. Adapter unter `src/adapters/tfa/` entdecken.
3. Persistierte Adapterkonfiguration laden.
4. API- und Adapter-Adminrouten registrieren.
5. TFA-eigene Settings-/Admin-UI registrieren.
6. TFA-Capabilities für Auth und andere Gateways beitragen.

### Capabilities

Das Gateway registriert diese Capabilities über `ctx.capabilities`:

- `tfa:getUserStatus(accountId)`
- `tfa:getLoginMethods(accountId, lifetime)`
- `tfa:verifyLogin(accountId, methodId, payload, lifetime)`
- `tfa:isSecondFactorEnabled(accountId)`
- `tfa:isSetupRequired(accountId)`
- `tfa:resetUser(accountId)`
- `tfa:getEnforceAllUsers()`
- `tfa:setEnforceAllUsers(required)`

Diese Oberfläche ist der unterstützte Integrationspunkt. Andere Komponenten dürfen keine TFA-Adapter-Interna direkt importieren.

Methoden mit `challengeOnSelect` verwenden auch bei nur einer verfügbaren Methode `POST /api/v1/auth/tfa/login/resend`. Der Client sendet `poll: true` und fragt nach HTTP 202 mit der erhaltenen `operationId`, demselben Anmeldeversuch und derselben Methode erneut an. Jede Abfrage wartet bis zu zehn Sekunden. Nach 60 Sekunden Inaktivität verwirft der Server den Vorgang. Die abschließende Antwort enthält die Challenge und den Zeitpunkt für den erneuten Versand. Für Clients ohne Auth-Cookie bleibt der ursprüngliche Endpunkt `/api/v1/tfa/login/resend` verfügbar.

Nach der ersten abschließenden Antwort kann derselbe Eigentümer das Ergebnis 60 Sekunden lang mit derselben Vorgangs-ID abrufen. Wiederholte Abfragen lösen keinen weiteren Versand aus und verlängern die Frist nicht.

### API-Routen

| Methode | Pfad                                   | Beschreibung                             | Auth   |
| ------- | -------------------------------------- | ---------------------------------------- | ------ |
| `GET`   | `/api/v1/tfa/status`                   | Setup-Status des aktuellen Nutzers lesen | Bearer |
| `GET`   | `/api/v1/tfa/methods`                  | Methoden- und Recovery-Metadaten lesen   | Bearer |
| `POST`  | `/api/v1/tfa/methods/:id/setup/begin`  | Methodensetup starten                    | Bearer |
| `POST`  | `/api/v1/tfa/methods/:id/setup/verify` | Setup verifizieren                       | Bearer |
| `POST`  | `/api/v1/tfa/methods/:id/setup/cancel` | Setup abbrechen                          | Bearer |
| `POST`  | `/api/v1/tfa/methods/:id/enable`       | Gespeicherte Methode aktivieren          | Bearer |
| `POST`  | `/api/v1/tfa/methods/:id/disable`      | Methode deaktivieren                     | Bearer |
| `PUT`   | `/api/v1/tfa/methods/preferences`      | Bevorzugte Reihenfolge speichern         | Bearer |
| `GET`   | `/api/v1/tfa/recovery-codes`           | Recovery-Code-Status lesen               | Bearer |
| `POST`  | `/api/v1/tfa/recovery-codes/rotate`    | Recovery-Codes ersetzen                  | Bearer |
| `POST`  | `/api/v1/tfa/admin/users/:id/reset`    | TFA-Zustand eines Nutzers zurücksetzen   | Admin  |
| `GET`   | `/api/v1/gateways/tfa/adapters`        | Registrierte Adapter auflisten           | Admin  |

Die Einstellungen senden `{"poll":true}` an `setup/begin`. Nach 10 Sekunden liefert eine noch laufende Anfrage HTTP 202 mit `data.operationId`. Die Einstellungen senden diese Kennung als `operationId` an denselben Endpunkt, bis die Einrichtung oder ein Fehler zurückgegeben wird. Jede Abfrage erfordert das ursprüngliche Konto und dieselbe Methode. Der Server verwirft den im Arbeitsspeicher gehaltenen Vorgang nach 60 Sekunden ohne Abfrage. Ohne beide Felder bleibt die Einrichtung synchron.

Status-, Methoden-, Einstellungs- und Wiederherstellungscode-Routen mit dem Abfrageparameter `accountId` verwenden standardmäßig das authentifizierte Konto (`sub`). Ein nicht leerer Wert für `accountId` erfordert die authentifizierte Rolle (`AccessRole`) `admin` oder `owner`. Aufrufer mit einer niedrigeren Rolle erhalten HTTP 403.

### Adapter-Vertrag

Jeder Adapter unter `src/adapters/tfa/<adapter-id>/` implementiert methodenspezifisches Setup und Verifikation. Gemeinsame Abläufe wie Recovery-Codes, Präferenzreihenfolge und globale Erzwingung bleiben im Gateway, damit neue Methoden ohne Richtlinien-Duplikate ergänzt werden können.

## Konfiguration

Adapter deklarieren Metadaten und Einstellungen. Konten verwalten bestätigte Methoden; verfügbare Anbieter bestimmen hinzufügbare und prüfbare Methoden.

## Verhalten

Die Eingabe gibt ihre Anmeldeversuchs-ID vor Abschluss der Zustellung zurück. Authenticator und Wiederherstellungscodes bleiben während einer ausstehenden E-Mail nutzbar. Erst- und Wiederholungsanfragen haben eine Frist von 15 Sekunden. Solange die Zustellung läuft, startet dieselbe Methode keine doppelte Anfrage. Eine neue Eingabe bricht die vorherige Anfrage ab und ersetzt deren Wiederholungsaktion; verspätete Antworten ändern weder die neue Eingabe noch die ausgewählte Methode.

### TFA Gateway

Adapter-Sprachressourcen werden aus installierten Methoden statt einer festen Anbieterliste ermittelt. Methoden melden `invalid_verification_code` über den gemeinsamen Fehlervertrag; ausstellerspezifische Konfiguration bleibt beim Adapter.

Eine unvollständige Einrichtung ist sofort geschützt, auch bevor ein Code eingegeben wird. Hintergrundklick, Escape, Schließen, Abbrechen und SPA-Navigation verwenden die gemeinsame Verwerfen-Bestätigung; beim Beibehalten kehrt der Fokus zurück. Die Navigation wird erst nach dem Abbruch fortgesetzt. Beim Neuladen warnt der Browser. Beim Entfernen des Einstellungsbereichs werden Ereignisbehandler und Dialoge entfernt; verpflichtende Einrichtung bleibt serverseitig durchgesetzt.

### Überblick

Das TFA-Gateway besitzt alle Zwei-Faktor-Funktionen in Cognis. Es entdeckt Methodenadapter unter `src/adapters/tfa/`, speichert Adapterzustand und Recovery-Codes, entscheidet über verpflichtende Einrichtung und verifiziert zweite Faktoren beim Login.

Das Auth-Gateway kennt keine TOTP- oder zukünftigen Methodendetails. Es prüft nur den primären Anmeldeschritt und nutzt danach die vom TFA-Gateway bereitgestellten Capabilities.

### Aufgaben

- TFA-Adapter aus `src/adapters/tfa/*` entdecken.
- Adapterkonfiguration und Aktivierungszustand speichern.
- Gespeicherten Adapterzustand laden, ohne deaktivierte Adapter wieder zu aktivieren.
- Setup-, Aktivierungs-, Präferenz- und Recovery-Code-Routen bereitstellen.
- Verpflichtende Einrichtung erzwingen, wenn globale TFA-Pflicht aktiv ist.
- Login-Challenges prüfen und Recovery-Codes atomar verbrauchen.
- Eigene Settings-/Admin-UI und statische Assets registrieren.
- Challenge-Auslösung (z. B. SMTP-E-Mail-Versand) verzögern, bis der Nutzer bei mehreren verfügbaren Methoden eine explizit auswählt.

Nicht zuständig für: Passwortregeln, Primäranmeldung oder Kontoerstellung.

### UI-Zuständigkeit

TFA-Browserassets liegen unter `src/gateways/tfa/ui/`. Das Gateway registriert seinen eigenen Einstellungsbereich, Administrationsbereich und statische Assets selbst. TOTP-spezifische Strings verbleiben beim TOTP-Adapter unter `src/adapters/tfa/totp/languages/`.

### Getrennte TFA-Verwerfungsfragen

Nach bestätigtem Abbruch der Einrichtung wird die Navigation erneut an die übrigen Seitenschutzfunktionen übergeben. Das Verwerfen der Einrichtung verwirft keine anderen Einstellungsänderungen. Ihr Beibehalten stoppt die Navigation; erst ihre ausdrückliche Verwerfung setzt sie fort. Eine entfernte Seite kann eine gespeicherte Navigation nicht wieder aufnehmen.

### Methodendarstellung

Jede Methode liefert `stringsBaseUrl` und `loginUi` mit `placeholderKey`, `supportsResend` und `challengeOnSelect`. Die Anmeldeoberfläche verwendet diese Metadaten statt Verzweigungen nach Anbieterkennungen. Konfigurationsbeschriftungen sind Übersetzungsschlüssel des Anbieters.

Antworten für Anmeldecodes können `maxLength` enthalten: eine positive ganze Zahl für die Länge des ausgegebenen Codes. Das Gateway reicht diese Metadaten auch bei erneutem Senden an die Anmeldeoberfläche weiter. Solange der Code aktiv ist, dürfen Verbraucher die Angabe nicht durch eine neuere Anbietereinstellung ersetzen. Ein Ersatzcode liefert seine eigene Länge. Diese Darstellungsmetadaten erzeugen keine Codelängeneinstellung des Gateways.

Die Anmeldeoberfläche behält einen gültigen absoluten Zeitpunkt `resendAvailableAt` beim Anzeigen oder Fortsetzen einer ausgegebenen Challenge bei, auch wenn dieser Zeitpunkt bereits verstrichen ist. Nur bei fehlendem oder ungültigem absoluten Zeitpunkt verwendet sie eine positive Dauer `retryAfterSeconds` ab dem aktuellen Anzeigezeitpunkt. Bis zur Freigabe bleibt die Aktion zum erneuten Senden deaktiviert und unterdrückt Anfragen. Die Freigabe sendet keinen Code automatisch und ersetzt keine ausgegebene Challenge; der Server entscheidet weiterhin über Versandlimits und Codeprüfung.

Wenn die erneute Anforderung der aktiven Methode abgeschlossen ist, zeigt die Anmeldemaske ihr Ergebnis. Eine Bestätigung mit dem Status „wartend“ oder „gesendet“ beschreibt den gemeldeten Zustellungsstand. Eine gültige Antwort ohne Bestätigung zeigt nur, dass die Methode geantwortet hat. Ein abgelehntes, fehlerhaftes oder unterbrochenes Ergebnis beweist nicht, ob eine Zustellung erfolgt ist. Prüfen Sie vor einem weiteren Versuch, ob ein Code angekommen ist. Ist der Anmeldeversuch abgelaufen, brechen Sie ihn ab und melden Sie sich erneut an. Wartezeiten bestimmt weiterhin der Server, laufende Anfragen bleiben gesperrt und es erfolgen keine automatischen Wiederholungen oder E-Mail-Sendungen.

Erneute Anforderungen und ausstehende Rückmeldungen bleiben an das Browserkonto und die Sitzung gebunden, mit denen die Eingabemaske geöffnet wurde. Ein Konto- oder Tokenwechsel verhindert, dass eine ältere Anfrage die Maske aktualisiert oder erneut sendet. Fehlende erforderliche englische Übersetzungen bleiben ausdrückliche Darstellungsfehler und werden nicht als ungewisse Übertragungsergebnisse behandelt.

Bei der Rückkehr zu einer Methode wird jede abgeschlossene Neuanforderung genau einmal bestätigt; erneutes Wechseln wiederholt diese Bestätigung nicht.

Die Auth-Anmeldeseite übergibt ein Abbruchsignal an `createTfaLoginClient({ baseI18n, root, signal, lifecycleVersion })`. Beim Verlassen der Seite, Ersetzen des Formulars oder Anmeldeversuchs sowie nach erfolgreichem Abbrechen werden Speicherereignis-Listener, der Handler zum erneuten Senden und Wartezeit-Timer sofort entfernt, auch wenn eine Anfrage noch offen ist. Ein fehlgeschlagener Abbruch erhält die aktuelle Abfrage. Die UI-Bereinigung macht eine abgeschickte Anfrage nicht rückgängig und garantiert keinen Versandstopp.

Auth 2.2.14 und TFA 1.3.14 müssen mit ihren JavaScript-Dateien und Assets gemeinsam bereitgestellt werden. Das TFA-Integrationsmodul muss `loginLifecycleVersion = 1` exportieren. Seine Fabrik verlangt `lifecycleVersion: 1` und ein echtes `AbortSignal`; der Client muss `lifecycle: { version: 1, signal }` mit demselben Signal sowie `refreshPrompt()` bereitstellen. Fehlende oder abweichende Verträge werden vor dem Versand mit einem Anmeldefehler und einer strukturierten Lebenszyklusdiagnose abgelehnt. Auth 2.2.13 und TFA 1.3.13 unterstützen diesen Vertrag nicht. Beide Pakete samt ausgelieferten und gebündelten Assets gemeinsam aktualisieren und ältere Anmelde-Tabs neu laden. Drittanbieter-Ersatzmodule für die TFA-Anmeldeintegration müssen den Vertrag vor Aktivierung dieser Version implementieren; es gibt keinen Kompatibilitätspfad ohne Bereinigung. Anmeldung ohne TFA und Methodenbeschreibungen bleiben unverändert.

Solange eine Neuanforderung offen ist, zeigt die Aktion „Code wird angefordert…“ und einen Beschäftigt-Zustand. Sie bleibt gesperrt, ohne eine neue Frist zu erfinden oder automatisch zu wiederholen. Wird die Neuanforderung während eines Abbruchs fertig und schlägt der Abbruch danach fehl, gleicht dieselbe Maske Ergebnis, Sperre und ausgegebene Frist ab. Eine relative Serverwartezeit beginnt beim Empfang der Antwort; das Warten auf den Abbruch startet sie nicht neu.

Die Vertragsregistrierung von Adaptern folgt dem [gemeinsamen Gateway-Bootstrap-Vertrag](/docs/gateways).

### Steuerung der Adapterverwaltung

Der ausschließlich für Administratoren zugängliche Adapterkatalog unter `GET /api/v1/gateways/tfa/adapters` veröffentlicht für jede Methode die Endpunkte `config`, `enable` und `disable`. Komponentenbefehle verwenden diese veröffentlichten Endpunkte für einzelne und gebündelte Aktionen, statt Routen zu erraten. Das Gateway prüft Administratorrechte sowohl beim Katalog als auch bei jeder Aktion. Eine Testaktion wird nicht angeboten, da das Gateway keine implementiert.

### Abgesicherter Sitzungsstart

Die Fähigkeit `tfa:assessSession` der Version 1 führt die TFA-eigenen Stufen `readPolicy` und `resolveChallenge` aus, bevor Auth eine Sitzung ausstellt. Aktive Einrichtungen bleiben bei Anbieterausfällen erforderlich; Wiederherstellungscodes bleiben verfügbar. Nur gespeicherte administrative Deaktivierung hebt die Anbieterpflicht auf. Fehlende oder fehlerhafte optionale Herausgebermetadaten deaktivieren keinen gültigen Adapter. Fehler im Statusspeicher oder fehlende Prüfung bei einem bekannten aktiven Gateway sperren die Anmeldung. Der Gateway erfasst seine Richtlinienidentität vor der Initialisierung, damit Fehler nicht wie bewusste Abwesenheit wirken. Faktorprüfung und Einrichtungsabschluss rufen `auth:completeSession` auf; gleichzeitige Abschlüsse verbrauchen jeden ausstehenden Versuch nur einmal. Während weiterer Prüfung werden weder gewöhnliche Tokens ausgestellt noch Profile aktiviert. Auth besitzt abschließende Lebenszyklusprüfung, Tokenausstellung und Bereinigung ausstehender Anmeldungen. Details zu `auth:login` und zum Sitzungsabschluss stehen in der Auth-Dokumentation.

Eine endgültige Richtlinienablehnung hat Vorrang vor einer ausstehenden Abfrage. Anmeldeversuche und Einrichtungstokens werden erst nach Abschluss der Prüfungshooks erstellt.

Der Host behält außerdem nicht ausführbare Fehlernachweise für gefundene Gateways, deren gültiges Manifest sie identifiziert, deren Bootstrap aber nicht importiert werden kann. Nur erfolgreicher Bootstrap löscht diesen Nachweis. Rückabwicklung entfernt ausführbare Routen und Prüfungshooks; bewusste Deaktivierung bleibt erlaubt, erneute Aktivierung ohne erfolgreiche Initialisierung sperrt den Zugriff. Fehlende oder ungültige Manifeste ohne nutzbare Identität werden dadurch nicht klassifiziert. Auth-Aufrufer verwenden die Fähigkeit `auth:login` der Version 1 statt roher Vorbereitungsabläufe.

### TFA-Richtlinienänderungen

Alle Zugänge zur TFA-Erzwingung verwenden den zuständigen Richtlinienablauf. Das Abschalten widerruft sämtliche Token mit ausstehender Einrichtung, einschließlich älterer Token des handelnden Administrators; normale Sitzungen bleiben erhalten. Die Bereinigung erfolgt vor dem Schreiben der Richtlinie und kann wiederholt werden. Fehlende Anbieter oder Schreibfehler melden einen Fehler; Tokendatei und Datenbank bilden keine gemeinsame Transaktion. Nach einem Richtlinienfehler können die strengere Richtlinie und bereits widerrufene Token bestehen bleiben. Lokaler atomarer Dateiersatz garantiert weder Schutz vor Hardwareausfällen noch Synchronisierung mehrerer Serverprozesse.

Während eines serialisierten Richtlinienschreibvorgangs setzt TFA neue Sitzungsprüfungen aus und macht zuvor erteilte Prüfzusagen ungültig. Laufende Richtlinienabfragen können nach der Bereinigung keine eingeschränkten Token ausstellen; normale Sitzungen benötigen eine aktuelle Bestätigung. Der Einrichtungsabschluss prüft vor dem endgültigen Abschluss erneut die ursprüngliche Berechtigung. Ein während der Faktorprüfung widerrufenes Token kann daher keine Sitzung erhalten.

Der Richtlinienablauf verlangt einen einmaligen Vorgang und Ausführungszustand unter Kontrolle seines Eigentümers. Direkte Ablaufaufrufe und die Wiederholung erfasster Vorgänge werden vor Änderungen abgewiesen; Integrationen müssen die Richtliniencapability verwenden.

### Zeitlich begrenzte Challenge-Zustellung

Bei Email Code bedeutet „wartend“, dass die Zustellung noch nicht erfolgt ist. Warten Sie auf den neuesten Code. Erst ein angenommener Neuversand ersetzt den alten Code; bei Ablehnung bleibt er erhalten. Nach einem Zustellfehler innerhalb der Frist erneut senden oder einen neuen Login beginnen. Login-Versuche gelten fünf, Einrichtungen zehn Minuten. Ein Einrichtungsabbruch betrifft nur diese Einrichtung. Fortsetzen versendet keine neue E-Mail und verlängert keine Frist.

### Autorisierung des Kontoziels

Kontenübergreifende Verwaltung sowie alle TFA-Lesezugriffe mit Zielauswahl, Wiederherstellungscode-Aktionen, Methodenpräferenzen, Aktivierungen/Deaktivierungen und Administrator-Zurücksetzungen erfordern Auths Richtlinie `auth:authorizeAccountTarget` v1. Administratoren dürfen keine anderen Administratoren, Eigentümer oder Gründeradministratoren verwalten. Vom Eigentümer erlaubte Aktionen bleiben verfügbar. Fehlende Richtlinien oder unlesbare Kontometadaten führen vor nachgelagerten Speicherzugriffen zur Ablehnung. Die Benutzerverwaltung verbietet weiterhin Selbstverwaltung; TFA akzeptiert ein weggelassenes oder exakt angegebenes eigenes Ziel. Einrichtung und Methodendetails bleiben auf das eigene Konto beschränkt. Leere, doppelte oder fehlerhafte Zielparameter werden abgelehnt. Verwenden Sie Einstellungen für Ihre eigene Sicherheit und die Benutzerverwaltung für ein zulässiges anderes Konto.

## Sicherheit

Einrichtung, Bestätigung, Löschung und Login nutzen geschützte Abläufe. Adapter prüfen Challenges; unbestätigte Methoden oder Fehler gelten nicht als erfolgreiche Verifikation.

## Referenz

### Technische Spezifikation

| Seite / Bereich                        | Anleitung              | Zugriff             |
| -------------------------------------- | ---------------------- | ------------------- |
| `/settings` · `#tfa-settings-panel`    | Zwei-Faktor-Sicherheit | Angemeldeter Nutzer |
| `/administration` · `#tfa-enforcement` | Zwei-Faktor-Pflicht    | Administrator       |

Dieses Verhalten beschreibt der [gemeinsame Vertrag](/docs/adapters/social/messages/technical).

Wiederherstellungscodes helfen bei nicht verfügbarem zweitem Faktor. Die Durchsetzungsanleitung hebt den Schalter statt des gesamten Bereichs hervor.
