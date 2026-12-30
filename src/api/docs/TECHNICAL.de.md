# Technische Referenz

Öffentliche Schnittstellen und Betriebsregeln von Anwendungsserver.

## Schnittstellen

### Dokumentationsleser

| Methode | Pfad                                    | Ergebnis                                            |
| ------- | --------------------------------------- | --------------------------------------------------- |
| GET     | `/api/v1/docs`                          | Listet Dokumentationspakete und ihre Versionen auf. |
| GET     | `/api/v1/docs/:version/:slug`           | Liest Info aus der gewählten Version.               |
| GET     | `/api/v1/docs/:version/:slug/usage`     | Liest Anwendung aus derselben Version.              |
| GET     | `/api/v1/docs/:version/:slug/technical` | Liest Technik aus derselben Version.                |

`langs` legt die Sprachreihenfolge fest; Englisch ist die letzte Ersatzsprache. Der Index liefert `slug`, `title`, `group`, `version`, `versions`, `sourceName` und `views`.

Die Abfrage `langs` enthält eine geordnete, kommagetrennte Sprachliste für Indextitel und Inhalte. Regionale Angaben versuchen ihre Basissprache vor der nächsten Präferenz; Englisch bleibt als verpflichtende Ausweichsprache verfügbar. Dieselbe Auflösung gilt für Info, Nutzung und Technik der angeforderten Version.

Ein Kernthema verwendet den relativen Verzeichnisnamen als Slug; das Wurzelthema heißt `index`. Komponentenschlüssel bezeichnen den Manifesteigentümer. Alle drei Ansichten lösen ihre lokalisierte Dateifamilie nach dem [Dokumentationsvertrag](/docs/standard/technical) auf.

## Konfiguration

### Dokumentationsleser

`COGNIS_DOCS_ARCHIVE_DIR` bestimmt das Archivverzeichnis. Andernfalls liegt es neben `COGNIS_CLI_TOKEN_PATH` oder im Benutzerverzeichnis unter `.cognis/docs-archive`. Der Prozess benötigt dort Schreibrechte.

## Verhalten

Bei Moduländerungen werden nur die betroffenen Module und die mit ihnen deaktivierten oder wiederhergestellten abhängigen Module neu geladen. Module mit optionalen Abhängigkeiten behalten ihre Routen und Navigationslinks und können die Verfügbarkeit des Anbieters bei jeder Anfrage prüfen.

### Dokumentunterschiede

`docs:versionStore.createStore({ namespace, database, documents })` erzeugt einen Namensraumspeicher mit `ensureSchema`, `getLatest`, `getVersion`, `deleteAll`, `publish` und `diff`. `diff(fromHash, toHash)` verlangt zwei Versionen desselben Slugs.

Dokumentunterschiede ermöglichen es einem Modul, die Abweichungen zwischen zwei unveränderlichen Dokumentversionen zu erklären, bevor ein Benutzer auf die neuere Fassung reagiert.

### Markdown-Vergleichsansichten

Verwenden Sie `renderMarkdownDocumentDifference(diff)` aus der Browser-Capability `ui:documentDiff`, um das vollständige Zieldokument mit dem Markdown-Renderer des Hosts darzustellen. Unveränderte Inhalte behalten ihre normale Dokumentdarstellung, während Ergänzungen, Ersetzungen und Entfernungen grüne, orangefarbene und rote Überlagerungen mit Navigation über die Übersichtsleiste erhalten. Der Renderer verarbeitet den zusammengesetzten Vergleich in einem einzigen Markdown-Durchlauf, sodass Codeblöcke, Listen, Zitate und andere Strukturen über geänderte Zeilen hinweg erhalten bleiben.

### Dokumentationsleser

Alle drei Ansichten und ihre verfügbaren Übersetzungen werden atomar in einer `bundle.json` unter der Komponentenversion gespeichert. Nur vollständige Pakete erscheinen im Index. Erneutes Lesen einer installierten Version aktualisiert das ganze Paket; andere vollständig veröffentlichte Versionen bleiben verfügbar.

Die Datenbankeingabe verwendet den öffentlichen strukturierten Vertrag `ensureTable` und `executeCommand` des DB-Gateways. Speichererstellung und unveränderliche Speichermethoden besitzen explizite TypeScript-Verträge und benötigen keinen konkreten Datenbanktreiber.

Gemeinsames Verhalten: [TFA](/docs/gateways/tfa/technical).

Unabhängige Einstellungsänderungen wenden keine TFA-Richtlinie an. Wenn die TFA-Lesecapability vorhanden ist, verwenden Systemabfragen und Schreibvorgänge ohne TFA-Feld deren aktuelle Richtlinie. Lesefehler werden gemeldet, statt die Erzwingung als deaktiviert anzuzeigen. Ohne diese optionale Capability ist die gespeicherte Einstellung lediglich eine möglicherweise veraltete Kopie. Explizite Richtlinienänderungen erfordern weiterhin die zuständige Capability.

Kontoprüfungen akzeptieren nur Sitzungsanmeldungen. Eine gemischte Ressourcenroute ruft ausdrücklich `share:getGuestClaims(request)` ab und prüft anschließend Ressourcen- und Aktionsberechtigungen. Fehlende oder ungültige Gastanmeldungen erlauben nur eine normale Kontoauthentifizierung, niemals Kontoberechtigungen mit Gastdaten. Eine Modulroute mit vollständiger Prüfung im Handler lässt äußere Kontorollen-Metadaten weg; Verwaltungsrouten behalten sie. Nur Provider- und App-Routenerkennung akzeptieren aktive Gastanmeldungen zur Darstellung, mit den bestehenden Rollenfiltern. Der nicht zwischengespeicherte Identitätsendpunkt gibt nur bestätigtes Subjekt, Rolle, Provider, Zweck und Einrichtungsstatus zurück.

`Promise<{ sub: string; role: "user"; providerId: string; purpose: "share"; setupPending: false } | null>`

Die Dokumentation liest das öffentliche Manifest im zugehörigen Quellverzeichnis. Die Manifest-UUID muss zur Gruppe passen und kanonische Pfade müssen innerhalb dieses Eigentümers bleiben. Ausgegeben werden nur id, name, ui.stringsBaseUrl und ui.stringsRevision als Prüfsumme aus validierter Version und sortierten veröffentlichten SHA-256-Einträgen der Sprachdateien. Konfiguration, Zugangsdaten, Laufzeitstatus und administrative Katalogdaten gehören nicht zur Antwort. Zusätzliche Anmeldung oder administrative Endpunkte sind nicht nötig.

Der gemeinsame Export localizeModulePresentation in /static/reuse/presentation.js wird von Modulen und Dokumentation verwendet. Der vorhandene Namensschlüssel und die Katalog-URL werden ohne erfundene Schlüssel genutzt. Fehlende oder leere Werte der bevorzugten Sprache werden aus Englisch ergänzt. Fehlt auch der englische Wert, schlägt die Darstellung mit missing_translation fehl, statt einen Schlüssel oder Ersatztext anzuzeigen.

Nur noch archivierte Dokumente erhalten aktuelle Anzeigedaten, solange das zugehörige Manifest verfügbar ist. Fehlen Metadaten, bleibt die bisherige Kennung sichtbar; Dokumente, Versionen und Gruppierung bleiben erreichbar. Nach Entfernung eines Moduls wird kein veralteter übersetzter Name erfunden oder behalten.

Die Anleitung hebt weiterhin Navigation, aktuelles Dokument und Versionslinks hervor. Der Navigationsschritt erklärt Gruppen nach Anzeigenamen. Der Aufklappzustand bleibt über die stabile Gruppenkennung erhalten; ein während des Ladens von Übersetzungen abgebrochener Seitenaufbau veröffentlicht kein Menü.

Sprachkatalog-URLs müssen kanonische Pfade unter /static/modules/{id}/ mit nichtleeren öffentlichen Pfadsegmenten sein, ohne Verzeichniswechsel, Abfrage, Fragment oder externe Herkunft. Nichttextuelle URLs und fehlerhafte Deskriptoren werden vor der Übersetzung zurückgewiesen. Installierte Manifeste ohne deklarierte URL nutzen /static/modules/{id}/languages; der Host löst diese Route auch vor der Modulinitialisierung zum UUID-eigenen UI-Verzeichnis auf.

Unbrauchbare optionale Manifestdaten, JSON-Strukturen oder Sprachdeskriptoren werden mit einer strukturierten Diagnose aus Gruppenkennung und sicherem Grund ausgelassen. Andere gültige Dokumente bleiben mit ihrer ursprünglichen Identität verfügbar. Unerwartete Dateisystemfehler werden weiterhin weitergegeben. Diese Metadatenbehandlung fängt niemals fehlende deklarierte Übersetzungsschlüssel ab.

Versionsangaben gelten für explizite und konventionelle Kataloge, sodass ein Modulupdate die übersetzten Namen beim nächsten Seitenaufruf aktualisiert. Seite und globale Suche verwenden die aktive Anzeigesprache, auch wenn sie von der gespeicherten Sprachreihenfolge abweicht. Die Hintergrundsuche verändert diese Einstellungen nicht.

Die Inhaltsrevision ändert sich auch, wenn veröffentlichte Prüfsummen der Sprachdateien bei gleicher Softwareversion wechseln. Dadurch werden Namen nach Updates außerhalb des aktuellen Tabs aktualisiert, ohne Installationszustand offenzulegen. Nicht deklarierte Änderungen der Sprachdateien benötigen die übliche Cache-Invalidierung des Modullebenszyklus.

Veröffentlichte Vorabversionskennungen bleiben für Anzeigerevisionen gültig, auch bei ausschließlich archivierten Dokumenten. Unabhängige veröffentlichte Dateien, auch mit Leerzeichen oder nichtlateinischen Zeichen im Namen, beeinflussen weder Sprachprüfung noch Sprachprüfsumme.

Ein normal zurückgegebener Ablaufwert muss die erwartete Flow-ID, ein Datenobjekt und die exakt erfasste Ergebnis-Map-Identität enthalten. Fehlende oder fehlerhafte Abschlusswerte bleiben unbekannt, auch wenn ein Anbieternachweis existiert. Die Abschlussprüfung ist von abgelehnten Flow-Promises getrennt; lokale Fehler bei der Ergebnisverarbeitung beweisen keinen Bereinigungsfehler.

### Bestätigt, abgelehnt, unbekannt

Eine vom zuständigen Anbieter bestätigte Ablehnung liefert ihren Status 400, 403 oder 404 mit dem bisherigen sicheren `error.code` und `error.message`, `data.outcome: rejected` und `data.deleted: false`. So bleibt eine Ablehnung von einer teilweise ausgeführten Operation unterscheidbar. Prüfungen vor Beginn des Löschablaufs behalten ihre bisherigen Antwortverträge.

Ein strukturell gültig abgeschlossener Ablauf, dessen gebundener Nachweisleser nicht verfügbare Belege meldet, behält HTTP 503 mit den bisherigen sicheren Feldern `error.code` und `error.message`, beide `account_policy_unavailable`. Hinzu kommen `data.deleted: null` und `data.outcome: unknown`. Dies umfasst nicht verfügbare Richtlinien oder Berechtigungsnachweise sowie fehlende, ungültige oder veraltete Belege. Diese nicht unterscheidbaren Fälle können vor oder nach der Kontolöschung auftreten; 503 beweist daher niemals eine Ablehnung oder `deleted: false`.

Ein geworfener Ablauffehler ohne bestätigte Belege, ein fehlender oder fehlerhafter Abschlusswert oder ein nicht passendes Konto beziehungsweise eine nicht passende Aktion im Persistenznachweis liefert dagegen HTTP 500 mit `error.code: user_deletion_outcome_unknown` und denselben null/unknown-Daten. Auch ein abgeschlossener Ablauf beweist ohne passenden maßgeblichen Nachweis keinen Erfolg.

Eine verlorene oder unlesbare Antwort lässt das Ergebnis für den Aufrufer unbekannt, selbst wenn der Server bereits gelöscht hat. Prüfen Sie Konto und Betriebsprotokolle, bevor Sie das weitere Vorgehen festlegen. Das spätere Fehlen des Kontos beweist allein nicht, welche Anfrage es entfernt hat. Es gibt weder automatische Wiederholung noch erneute Bereinigung.

### Nachweis und Wiederherstellung

Die API erfasst die Identität der Ergebnis-Map des echten Aufrufs durch einen aufrufsbezogenen Handler vor den registrierten Autorisierungshooks. Die bestehenden Hooks behalten ihre Reihenfolge und werden normal ausgeführt. Nur der vorab gebundene, aktuelle Leser `auth:deprovisionOutcome` kann ein Ergebnis für die ursprüngliche Eingabe und die exakte Aufrufidentität bestätigen. Öffentliche Stufenwerte, kopierte Ergebnisse und Nachweise anderer Anfragen beweisen keine Löschung.

Nach der Gateway-Initialisierung verbindet die API die hosteigene Engagement-Löschung mit der bestätigten Auth-Kontolöschung nach der Anbieterbereinigung. Der Abgleich von Auth-Kontoinstanzen nutzt denselben Vorgang, um veraltete Engagement-Daten bei einer bekannten ersetzten Kontoinstanz zu entfernen.

Die normale 200-Antwort bestätigt die Löschung nach Rückkehr des Ablaufs; sie gibt keine zusätzliche Zusicherung über sämtliche abhängigen Arbeiten. Ein fehlgeschlagener Ablauf mit passendem Persistenznachweis bestätigt die Löschung und meldet unvollständige Bereinigung. Die API protokolliert eine sichere Fehlerkategorie, schreibt genau eine strukturierte Antwort und wirft die ursprüngliche Ausnahme erneut, damit die bestehende Komponentenwiederherstellung Zuordnung und Erfassung beibehält. Interne Ausnahmedetails werden nie zurückgegeben.

### Kompatibilität

Normale Erfolgsantworten und Ablehnungen vor dem Ablauf bleiben unverändert. Bestätigte Ablehnungen mit 400/403/404 behalten ihre sicheren Fehlerfelder und ergänzen `data.outcome: rejected`. Gültig abgeschlossene Abläufe mit nicht verfügbaren Belegen behalten die bisherigen 503-Fehlerfelder und ergänzen ein unbekanntes Ergebnis. Geworfene Fehler mit teilweisem oder unbekanntem Ergebnis sowie ungültige Abschlusswerte verwenden HTTP 500. Verbraucher müssen das ausdrückliche Ergebnis prüfen, statt allein aus dem Status auf eine Löschung zu schließen.

## Sicherheit

Dokumentationsendpunkte liefern nur lesbare Informationen. Zugangsdaten und private Kontodaten gehören nicht in diese Quellen. Routen der getrennten Dokumentvergleichsfunktion prüfen Anmeldung und Dokumentrechte selbst.

## Referenz

### Technische Spezifikation

Beide Hashes müssen im Namensraum des Speichers vorhanden sein und zum selben Dokument-Slug gehören. Das Ergebnis enthält Ausgangs- und Ziel-Hash, den gemeinsamen Slug und geordnete Zeilen mit der Klassifizierung `unchanged`, `added`, `removed` oder `changed`. Geänderte Einträge enthalten sowohl den vorherigen als auch den neuen Text.

Der Browser-Renderer maskiert dynamischen Text und stellt hinzugefügte Zeilen grün, geänderte Zeilen orange und entfernte Zeilen rot dar.
