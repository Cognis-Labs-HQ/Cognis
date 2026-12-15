# Technische Referenz

Öffentliche Schnittstellen und Betriebsregeln von Registrierung.

## Schnittstellen

Das Gateway stellt die Registrierungsverwaltung bereit. `GET /api/v1/registration/policy` kombiniert die Beschriftung des aktiven öffentlichen Adapters mit SSO-Optionen aus `auth:listRegistrationProviders`. Nur Eigentümer können die anfangs leere Liste `activeSsoProviders` per PUT ändern. `gateAccountCreation` prüft den aktiven Anbieter bei neuen Identitäten und berücksichtigt Einladungen.

Das Einladungsformular verwendet beim E-Mail-Versand `Prefer: respond-async`. Nach HTTP 202 sendet es die erhaltene `operationId` per POST an denselben Endpunkt. Nur das einladende Konto kann das Ergebnis abrufen. Die Abfrage erzeugt kein weiteres Token.

`POST /api/v1/registration/check`

Die Registrierung prüft den gewünschten Benutzernamen vor dem Einwilligungsdialog und weist darauf hin, wenn ein anderer Name nötig ist. Das Gateway führt vor der weiteren Registrierung den Ablauf `registration:checkAccount` aus. Erweiterungen können in `authorizeRegistration` oder `validateUsername` einen Ablehnungscode zurückgeben. Eine Ablehnung nach Richtlinie überspringt die Prüfung des Benutzernamens durch Auth und lässt Einladungen ungenutzt. Der Prüfablauf ist verfügbar, solange das Registrierungs-Gateway aktiv ist.

`GET /api/v1/registration/state`

`GET /api/v1/registration/policy`

`PUT /api/v1/registration/policy`

`POST /api/v1/registration/invite`

`POST /api/v1/registration/redeem`

`GET /api/v1/registration/tokens`

`POST /api/v1/registration/tokens`

`POST /api/v1/registration/redeem` akzeptiert `token`, `username`, `password` sowie optional `email` und `displayName`. Eine erfolgreiche Antwort enthält `createdAccountId`, `inviterAccountId`, den Onboarding-Nachweis `verifyToken` und die Auth-Operations-IDs in `onboardingOperations`.

Die öffentliche Registrierung fragt die Verfügbarkeit über `registration:public:isEnabled` ab und erstellt das Konto über `registration:public:register`. Die Ausführung prüft den Zustand von Gateway und Anbieter und meldet bei fehlender Verfügbarkeit `gateway_disabled` beziehungsweise `public_disabled`.

Die Registrierung erweitert `gateAccountCreation` für die Autorisierung der Kontoerstellung und `constructRegistrationUi` für den Aufbau des Formulars. Ein Abschlussanbieter liefert einen Deskriptor mit `onboardingOperations` und exportiert `completeRegistration({ values, invite, signal, i18n, descriptor, executeOnboarding })`. `executeOnboarding(operation, input)` gibt das Ergebnis der Operation zurück. Auth stellt den Browser-Client über ctx bereit. Ein Anbieter kann über `prepareRegistration({ values, invite, signal, i18n, descriptor })` vor der Kontoerstellung eine Entscheidung einholen. Der Rückgabewert `false` bricht den Versuch ab. Nur der Abschluss-Handler dieses Anbieters erhält das Ergebnis als `prepared`.

## Konfiguration

Einladungsregeln und aktivierte Anbieter bestimmen die Erstellung von Konten und Einladungen. Token und Registrierungszustand werden über den Datenbankdienst gespeichert.

## Verhalten

Der Einladungsanbieter prüft das Token, erstellt das Konto und speichert die Einlösung. Die CLI-Befehle `invite:create`, `invite:list` und `invite:state` rufen die HTTP-Operationen des Gateways auf.

Die Anleitung zu Einladungsoptionen erklärt die Korrektur des Empfängers. E-Mail-Einladungen verwenden ein Pflichtfeld mit lokalisierten Rückmeldungen und setzen den Fokus bei Korrekturbedarf auf dieses Feld. Einladung erstellen und die Eingabetaste verwenden dieselbe Prüfung. Beim Schließen wird die unvollständige Adresse verworfen; beim erneuten Öffnen ist das Feld leer. Registrierungstoken und Einladungsverlauf behalten ihre bisherigen Bedienelemente.

### Registrierungsabschluss

Die Registrierung prüft Deskriptoren und Abschlussfunktionen vor der Kontoerstellung. Sie hält die deklarierten Operationen fest, bevor sie Integrationen lädt. Eine fehlende erforderliche Abschlussfunktion oder ein Abschlussexport ohne Operationsdeklaration blockiert die Registrierung. Optionale Integrationen, die nur Felder bereitstellen, werden unabhängig geladen. Kann Auth die Registrierungskonfiguration nicht zusammenstellen, antwortet `GET /api/v1/auth/registration-config` mit HTTP 503 und `registration_configuration_unavailable`.

Die Seite verarbeitet jeweils eine Übermittlung und ruft die Abschlussfunktionen in der Reihenfolge der Formularkomposition auf. Der Rückgabewert `false` bricht den Abschluss ab. Abschluss, Abbruch und Verlassen der Seite lösen den Widerruf des Nachweises aus. Eine nach dem Verlassen eintreffende Antwort wird ohne Funktionsaufrufe oder Navigation bereinigt. Schlägt die Nachweisausstellung bei bereits erstelltem Konto fehl, enthält die Fehlerantwort `data.accountCreated: true`. Kontoerstellung und Nachweisausstellung sind getrennte Vorgänge.

### Passwortformular-Texte

Registration 1.2.10 verwendet die Host-Schlüssel `ui.reuse.password_requirements` und `ui.reuse.passwords_match` gemeinsam mit Sicherheit. Stellen Sie die passenden Host-UI-Kataloge bereit und aktualisieren Sie Integrationen, die diese Texte verwenden, auf die gemeinsamen Schlüssel. Fehlende Werte der bevorzugten Sprache werden aus denselben englischen XML-Schlüsseln aufgelöst; fehlende oder leere englische Werte führen ausdrücklich zu einem Fehler. Die öffentliche Registrierung bleibt außerhalb angemeldeter Anleitungen; Einladungs- und Richtlinienanleitungen behalten ihre Bedienelemente.

### E-Mail-Einladungen prüfen

E-Mail-Einladungen erfassen die Empfängeradresse mit dem gemeinsamen Formularbaukasten und der nativen E-Mail-Gültigkeitsprüfung. Fehlende oder fehlerhafte Angaben bleiben im Dialog, erhalten einen lokalisierten Toast und eine zugeordnete Feldfehlermeldung und lösen keine Einladung aus. Eine Korrektur hebt die Fehlerzuordnung auf. Eine gültige Adresse wird vor der bestehenden Client-Anfrage von äußeren Leerzeichen bereinigt; Serverprüfung, erlaubte Domains, Antworten zu doppelten Einladungen und Autorisierung bleiben maßgeblich. Wiederholte Aktionen teilen sich einen laufenden Versuch. Beim Verlassen der Seite wird das E-Mail-Formular geschlossen; spätere Erstellungsschritte, Rückmeldungen und Verlaufsaktualisierungen werden unterdrückt. Eine bereits gesendete Anfrage wird nicht rückgängig gemacht.

Fehlender Validierungstext in der bevorzugten Sprache verwendet den englischen Wert desselben Schlüssels. Fehlt auch dieser Wert, gibt die Seite den ausdrücklichen Übersetzungsfehler weiter, statt einen Übertragungsfehler der Einladung zu melden. Jedes Öffnen erhält eindeutige Formular- und Feldkennungen, damit Beschriftungen und Fehlerbeschreibungen beim aktiven Formular bleiben, während ein zuvor geschlossener Dialog noch ausgeblendet wird.

## Sicherheit

Die Zustandsabfrage verlangt eine Anmeldung. Richtlinienverwaltung verlangt Verwaltungsrechte; Erstellen und Auflisten von Einladungen folgen der geltenden Regel. Zurückgehaltene externe Identitäten bleiben serverseitig.

Der von Auth ausgestellte Nachweis berechtigt ausschließlich zu den deklarierten Onboarding-Operationen für das erstellte Konto. Eine Operation muss in der Anbieterdeklaration und in der Auth-Liste stehen und über einen aktiven, mit `auth:onboarding` registrierten Serverhandler verfügen. Der Browser hält den Nachweis innerhalb der Registrierung. Einwilligungsanbieter müssen eine ausdrückliche Entscheidung erfassen und die Dokumentversion prüfen. Die reguläre Anmeldung wendet ihre eigenen TFA-Anforderungen an.

## Referenz

### Technische Spezifikation

Die Anleitung zu den Registrierungsregeln zeigt die Anbietertabellen nur Eigentümern mit mindestens einer verfügbaren Methode. Eigentümer können auch Einladungsrechte prüfen. Andere Administratoren beginnen beim Einladungslink.

| Seite / Bereich                     | Anleitung            | Zugriff             |
| ----------------------------------- | -------------------- | ------------------- |
| `/invite`                           | Einladungsanleitung  | Angemeldeter Nutzer |
| `/administration` · `#registration` | Registrierungsregeln | Administrator       |
