# Technische Referenz

Öffentliche Schnittstellen und Betriebsregeln von E-Mail-Zustellung.

## Schnittstellen

Beim Hinzufügen einer E-Mail-Adresse, beim erneuten Versand eines Bestätigungscodes und beim Adaptertest wird `Prefer: respond-async` unterstützt. Dauert die Zustellung länger als zehn Sekunden, liefert HTTP 202 eine `data.operationId`. Senden Sie nur `operationId` mit demselben Konto per POST an denselben Endpunkt. Die letzte Antwort enthält das ursprüngliche Ergebnis, gegebenenfalls das Überwachungstoken und die Wartezeit im Header. Nach 60 Sekunden Inaktivität verfällt die Abfrage. Abgeschlossene Einträge geben Nachrichtentext, Anhänge und Konfiguration frei.

### Vertragsbesitz von SMTP

SMTP deklariert seine Verträge für E-Mail-Zwecke, Zustellung, Richtlinien und Vorlagenfabriken im eigenen Bootstrap. Laufzeitdefinitionen liegen in `contracts/declarations.ts`, optionale öffentliche Aktionstypen in `contracts/action-delivery.ts`. Das Benachrichtigungs-Gateway deklariert diese Anbieter-APIs nicht; dort bleiben allgemeine Sender- und Zustellbelegtypen. Andere Adapter verwenden denselben Registrierungsmechanismus ohne zusätzliche Core-Dateien.

## Konfiguration

Konfigurieren Sie `COGNIS_SMTP_HOST`, `COGNIS_SMTP_PORT` (587), `COGNIS_SMTP_FROM`, optional `COGNIS_SMTP_USER`/`COGNIS_SMTP_PASS` sowie `COGNIS_SMTP_SECURE` (`none`, `starttls` oder `tls`). Absendername, EHLO-Host, Zertifikats- und Anmelderichtlinien sowie Codelänge verwenden die bestehenden Adaptereinstellungen. Testnachrichten können eine abweichende Konfiguration in ihrer Warteschlange mitführen.

**Codelänge** bestimmt die Stellenzahl für die E-Mail-Bestätigung sowie für Einrichtung und Anmeldung per E-Mail-Code. SMTP speichert eine ganze Zahl von 4 bis 10 (Standard 6) und begrenzt Werte außerhalb des Bereichs auf die nächste Grenze.

## Verhalten

Der SMTP-Benachrichtigungsadapter versendet registrierte E-Mail-Aktionen und verwaltet die gemeinsame Codelänge für E-Mail-Verifizierung und E-Mail-Code-TFA.

Die Einstellungen und die Benutzerverwaltung beenden Bestätigungsabfragen, wenn die Ansicht geschlossen oder der E-Mail-Anbieter entladen wird. Beim Schließen des Adapterdialogs oder Verlassen der Administration enden die Abfragen zum Testversand. Spätere Antworten lösen keine Meldung aus. Bereits vom Server angenommene Nachrichten bleiben davon unberührt.

### Registrierung von Versandzwecken

SMTP verwaltet die Registrierung von Aktionen, deren Darstellung und Warteschlangen. `notify:registerEmailPurpose` erhält eine lokale Kennung und eine Aktionsfunktion, die aus Variablen eine Nachricht erstellt. Gateways, Adapter und externe Module registrieren nur innerhalb ihres eigenen Bootstraps; Kennungen enthalten den Besitzer. Auth, Registration, TFA und Share besitzen ihre Nachrichteninhalte. SMTP führt keine Liste anwendungsspezifischer Zwecke.

```js
const registerPurpose = ctx.getCapability("notify:registerEmailPurpose");
const purpose = await registerPurpose("digest", (variables) => ({
    subject: variables.subject,
    body: variables.body,
}));
const sendEmail = ctx.getCapability("notify:sendEmail");
await sendEmail({ purpose, recipientEmail, variables });
```

### Bootstrap und Kanäle

Jeder Aufruf von `notify:sendEmail` übergibt einen bestehenden Zweck und Variablen. `templateId` entfällt. Fehlende und unbekannte Zwecke werden abgewiesen; asynchrone Aktionen werden vor dem Einreihen erneut geprüft. Nach Abschluss, Fehler oder Zeitüberschreitung des Bootstraps ist die Registrierung gesperrt. Abschluss-Hooks laufen nach dem Start der Anbieter unter demselben Besitzer.

Benachrichtigungskategorien verwenden weiterhin `notify:registerCategory`. SMTP erstellt die Warteschlange bei der Registrierung und gibt dem Gateway eine gebundene Zustellfunktion zurück. Das Gateway bleibt unabhängig vom Sender. Kein Versand erstellt oder erschließt einen Zweck; direkte SMTP-Aufrufe benötigen einen ausdrücklich registrierten Zweck.

Beim Deaktivieren eines Gateways oder Entfernen eines Moduls werden dessen Aktionen und ausstehende Zustellungen beendet. Die erneute Aktivierung stellt frische Warteschlangen her, ohne abgebrochene E-Mails zu wiederholen. Gemeinsam genutzte Kategorien bleiben aktiv, solange ein weiterer Besitzer aktiv ist. Das Deaktivieren des SMTP-Senders schließt auch Verbindungen und bricht ausstehende Zustellungen ab; die Aktivierung stellt nur noch bestehende Registrierungen wieder her.

Jede Warteschlange speichert Zustellbelege für ihre gesamte Laufzeit im Arbeitsspeicher. Die Rückgabe von `notify:sendEmail` unterscheidet eingereihte und zugestellte Nachrichten. Unabhängige Warteschlangen laufen parallel. Die Wartezeit gilt je normalisierter Adresse und Warteschlange.

Pro Zweck können bis zu vier Nachrichten gleichzeitig versendet werden. Reguläre Nachrichten bleiben je Empfänger in der ursprünglichen Reihenfolge. Mit `interactive: true` wartet `notify:sendEmail` auf die SMTP-Zustellung und weist doppelte Anfragen vor dem Einreihen ab. Ein stabiler Wert für `cooldownScope` trennt unabhängige Ressourcen wie verschiedene Freigaben. Die Wartezeit von 15 Sekunden beginnt bei erfolgreicher Zustellung. Fehler geben den Platz sofort frei. Die Oberfläche liest die Sekunden bei Erfolg aus `RateLimit-Reset` und bei HTTP 429 aus `Retry-After`. Bei laufender Zustellung ist nach einer Sekunde eine erneute Prüfung möglich.

Das Gateway ruft über `testSender(senderId, recipient, config)` die Sendermethode `test(recipient, config)` auf. Hooks für Bootstrap, Kanäle und Lebenszyklus sind optional.

### Richtlinie für Bestätigungscodes

SMTP stellt den aktuellen Wert zusammen mit `minimumIntervalMs` über seinen öffentlichen Vertrag `notify:emailDeliveryPolicy` in Version 1 bereit. Verbraucher lesen die Richtlinie bei jeder neuen Codeausgabe. Eine gespeicherte Änderung gilt für nachfolgende Codes, einschließlich Ersatzcodes beim erneuten Senden. Bereits ausgegebene Codes behalten ihre ursprüngliche Länge, bis sie verwendet, ersetzt oder abgelaufen sind; eine Änderung deutet sie nicht neu aus.

Erweiterungen lesen die Länge aus `notify:emailDeliveryPolicy().codeLength`. Stellen Sie das Benachrichtigungs-Gateway gemeinsam mit seinen SMTP- und E-Mail-Code-TFA-Adaptern bereit, damit Verbraucher und Richtlinienanbieter denselben Vertrag verwenden.

Fehlt der SMTP-Richtlinienanbieter oder ist er deaktiviert oder nicht konfiguriert, schlagen neue Codeanforderungen zur E-Mail-Verifizierung und E-Mail-Code-TFA ausdrücklich fehl. Verbraucher setzen keinen eigenen Standardwert für die Codelänge ein.

### Fabriken und Empfängerthema

`notify:emailTemplates` bietet `blocks`, `compose`, `registerFactory`, `bindFactory`, `listFactories` und `render`. Vorgegeben sind `standard`, `code`, `action` und `digest`. Module registrieren beim Bootstrap eigene Fabriken mit `id`, `labelKey`, `stringsBaseUrl`, typisierten `options` und `render(message, { theme, variables, options })`. Die zurückgegebene Kennung enthält den Besitzer. Die Zweckregistrierung erhält `{ factory, options }` als drittes Argument. Optionen unterstützen Pflichtwerte, Standardwerte und Auswahllisten; unbekannte oder ungültige Werte werden vor Erstellung der Warteschlange abgelehnt. Bausteine umfassen Absätze, Überschriften, Codes, Listen, Tabellen, Trennlinien und HTTP(S)-Aktionslinks. Text wird maskiert und die Vorlage einmalig interpoliert. HTML und Klartext enthalten denselben Inhalt. Marke, Logo, Vorschau und Fußzeile sind konfigurierbar. Maßgeblich ist `ui-preferences.mode` des Empfängerkontos; unbekannte Empfänger oder fehlende Einstellungen verwenden den hellen Modus. Metadaten des Aufrufers überschreiben dies nicht. Deaktivierung oder fehlgeschlagener Bootstrap entfernt Fabriken und verwirft laufende Ergebnisse widerrufener Besitzer.

```js
export async function registerReport(ctx, heading) {
    const templates = ctx
        .getCapability("system:contracts")
        .resolve("notify:emailTemplates", 1);
    const factory = await templates.registerFactory({
        id: "report",
        labelKey: "module.example.report",
        stringsBaseUrl: "/static/modules/example/languages",
        options: {
            heading: {
                type: "string",
                labelKey: "module.example.heading",
                required: true,
            },
        },
        render(message, { options }) {
            return templates.compose(message, {
                blocks: [
                    templates.blocks.heading(options.heading),
                    templates.blocks.paragraph(message.body),
                ],
            });
        },
    });
    const purpose = await ctx.getCapability("notify:registerEmailPurpose")(
        "report",
        (variables) => ({ subject: variables.subject, body: variables.body }),
        { factory, options: { heading } },
    );
    return purpose;
}
```

#### Lesbarer E-Mail-Text

E-Mail-Inhalte verwenden einen Blockcontainer statt verschachtelter Absätze um erzeugte Blöcke. Absätze, Codes, Listeneinträge und Tabellenzellen erhalten explizite Themenfarben. Fußzeilen im dunklen Modus und Links im hellen Modus bieten einen lesbaren Kontrast.

#### Zuverlässige Freigaben und Tests

SMTP-Konfigurationstests funktionieren bei deaktiviertem Sender, ohne normale Zustellung einzuschalten. Tests verwenden eine eigene, beim Bootstrap registrierte Diagnosewarteschlange und einen gestuften Ablauf; die Gateway-Deaktivierung beendet diese Warteschlange. Leere Passwortüberschreibungen behalten das gespeicherte, verborgene Passwort bei. Diagnoseprotokolle enthalten sichere Transportfehler- und Protokollantwortcodes, jedoch keine Zugangsdaten oder Serverantworttexte.

#### Prüfung und Lebenszyklus

Für den SMTP-Verbindungsaufbau und die TLS-Aushandlung gilt jeweils eine Frist von dreißig Sekunden. Eine blockierte Verbindung wird geschlossen, statt die Diagnoseanfrage offen zu halten. Direktes TLS und STARTTLS verwenden den konfigurierten Hostnamen für die TLS-Identität und SNI mit DNS-Namen; IP-Adressen werden nicht als SNI-Namen gesendet.

#### Typisierte Zustellverträge

SMTP-Warteschlangeneinträge behalten ihren erforderlichen Betreff bei Zustellung und Wiederholungen. TLS-Verbindungsoptionen enthalten das Abbruchsignal für direktes TLS und STARTTLS; Zertifikatsprüfung, Zeitlimits und Verbindungsbereinigung bleiben unverändert.

### Zeitlich begrenzte Challenge-Zustellung

`notify:deliverEmail` Version 1 erwartet einen registrierten Zweck, Empfänger, Variablen sowie verpflichtend `signal: AbortSignal` und den absoluten Millisekundenwert `expiresAt`. Die vorhandenen Schritte validate/render/enqueue und die Zweck-Warteschlange werden wiederverwendet. Die Annahme liefert `{ receipt, completion }`; `completion` liefert den Endstatus `sent` oder `failed`. Wartende oder laufende Zustellung ist kein Versandnachweis. Abbruch, Ablauf oder Entfernung des Zwecks beendet Warteschlange und Transport; verspäteter Erfolg überschreibt keinen Fehler. Das bisherige Verhalten von `notify:sendEmail` bleibt erhalten. Die standardmäßigen zwei Greylist-Wartezeiten von je fünf Minuten enden bei begrenzten Zustellungen spätestens an der Frist des Besitzers. Bereits vom entfernten SMTP-Server angenommene Nachrichten lassen sich nicht zurückrufen. Die Warteschlange prüft die absolute Frist unmittelbar vor dem Versand und erneut vor der Erfolgsmeldung. Bei einem verspäteten Ergebnis gilt der Versand als fehlgeschlagen und es beginnt keine Wartezeit, selbst wenn der Timer noch nicht ausgelöst wurde.

### E-Mail-Adressen und Bestätigung

SMTP besitzt das Schema `user_emails` und die Adressabfragen. Beim Start registriert der Adapter `notify:getPrimaryEmail`, `notify:getAccountIdByEmail`, `notify:isEmailRegistered`, `notify:hasVerifiedEmail`, `notify:upsertVerifiedPrimaryEmail` und `notify:provisionUserEmails` über ctx. Erst der SMTP-Sender löst Kontoadressen für die Zustellung auf. Vorhandene Adressen bleiben in ihrer ursprünglichen Tabelle.

SMTP stellt die Adressverwaltung und Bestätigung unter `/api/v1/notify`, die öffentliche Seite `/verify-email` und den Browser-Anbieter `notify:emailClient` bereit. Die authentifizierte Statusabfrage meldet nur die Zustellverfügbarkeit. Ohne SMTP-Konfiguration bleiben vorhandene Adressen abrufbar und der Versand ist nicht verfügbar.

Auth erhält den Prüfmodus `email` und die begrenzten Onboarding-Operationen `notify:smtp:email:add` und `notify:smtp:email:verify`. Der Adapter ergänzt `constructRegistrationUi`. Codes und Links sind an Konto und Adresse gebunden und haben getrennte Laufzeiten. Fehlt SMTP, bleibt die vorgeschriebene Prüfung gesperrt. Optionale E-Mail-Steuerelemente entfallen, andere Zustellwege und manuelle Einladungen funktionieren weiterhin.

Eine fehlgeschlagene Quittung enthält `transportFailure: true` ausschließlich, wenn der aktive Sendevorgang selbst vor seiner Frist fehlschlägt. Abbruch, Ablauf und Entfernen der Warteschlange markieren keinen Transportfehler. Verbraucher unterscheiden diesen von wartenden oder unbestätigten Vorgängen.

## Sicherheit

SMTP-Geheimnisse verwalten Administratoren. TLS und Zertifikatsprüfung bestimmen den Transportschutz; Bestätigungsmails nutzen registrierte Zwecke und geprüfte Empfängeradressen.

## Referenz

- [src/adapters/notify/smtp/manifest.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/notify/smtp/manifest.json)
- [src/adapters/notify/smtp/package.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/notify/smtp/package.json)
- [src/adapters/notify/smtp/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/notify/smtp/index.ts)
- [src/adapters/notify/smtp/bootstrap.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/notify/smtp/bootstrap.ts)
