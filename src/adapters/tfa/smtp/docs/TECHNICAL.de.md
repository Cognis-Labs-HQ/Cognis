# Technische Referenz

Öffentliche Schnittstellen und Betriebsregeln von E-Mail-Bestätigung.

## Schnittstellen

Die Zwei-Faktor-Authentifizierung per E-Mail registriert Einrichtung und Anmeldung getrennt über `notify:registerEmailPurpose`. Sie liest die Zustelleinstellungen über `notify:emailDeliveryPolicy` und sendet Codes über `notify:sendEmail`.

## Konfiguration

- Der SMTP-Sender des Benachrichtigungs-Gateways muss konfiguriert und aktiviert sein.
- Der SMTP-Anbieter muss `notify:emailDeliveryPolicy` in Version 1 sowie E-Mail-Verfügbarkeit und Zustellung über ctx bereitstellen. Fehlt der Anbieter oder ist er deaktiviert oder nicht konfiguriert, schlagen neue Codeanforderungen ausdrücklich fehl.
- Das Benutzerkonto benötigt eine verifizierte primäre E-Mail-Adresse.

Der [SMTP-Benachrichtigungsadapter](/docs/adapters/notify/smtp/technical) speichert die **Codelänge** (4–10 Stellen, Standard 6). Die Zwei-Faktor-Authentifizierung per E-Mail liest den Wert über ctx.

## Verhalten

Ein Ersatzcode gilt ab erfolgreicher Zustellung. Bei fehlgeschlagener Zustellung oder abgelehntem Versand bleibt der vorherige Code bis zum Ablauf gültig.

Codelänge und Versandintervall stammen bei der Ausgabe aus der aktuellen `notify:emailDeliveryPolicy`. Gemeinsame Prüfhelfer erzeugen kryptografisch zufällige Ziffern. Eine geänderte Länge gilt für nachfolgende Codes, einschließlich Ersatzcodes beim erneuten Senden. Bereits ausgegebene Einrichtungs- und Anmeldecodes behalten ihre ursprüngliche Länge, bis sie verwendet, ersetzt oder abgelaufen sind; eine Einstellungsänderung deutet sie nicht neu aus. Die Metadaten zur Eingabelänge beschreiben den ausgegebenen Code, nicht einen späteren Richtlinienwert.

Codes werden im Prozessspeicher gespeichert. Ein Neustart der App oder das Deaktivieren der Methode macht ausstehende Einrichtungs- und Anmeldecodes ungültig. Bei mehreren Instanzen müssen Anfragen während des gesamten Gültigkeitszeitraums an dieselbe Instanz gebunden bleiben.

### Registrierung und Lebenszyklus

Der Adapter registriert seine Code-Nachrichtenaktion beim Bootstrap über `notify:registerEmailPurpose` und sendet über `notify:sendEmail`. Er verwaltet Registrierung, Nachrichteninhalt und Codezustand; das TFA-Gateway stellt neutrale Adapter-Lebenszyklus-Hooks bereit. Das Deaktivieren des Gateways beendet seine SMTP-Warteschlange und ausstehende Codes. Die erneute Aktivierung erstellt eine neue Registrierung, ohne alte Codes wiederherzustellen. Darstellung und Sprachressourcen der Anmeldung gehören dieser Methode.

## Sicherheit

Prüfungen brauchen bestätigte Hauptadresse und Zustellung. Offene Codes sind prozesslokal und verfallen beim Neustart; Codes und Geheimnisse gehören nicht in Offline-Warteschlangen.

## Referenz

- [src/adapters/tfa/smtp/manifest.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/smtp/manifest.json)
- [src/adapters/tfa/smtp/package.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/smtp/package.json)
- [src/adapters/tfa/smtp/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/smtp/index.ts)
