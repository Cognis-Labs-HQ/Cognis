# Technische Referenz

Öffentliche Schnittstellen und Betriebsregeln von Benachrichtigungen.

## Schnittstellen

Benachrichtigungen wird über den zuständigen Funktionsdienst eingebunden; das Manifest nennt die Komponente und ihre Abhängigkeiten.

## Konfiguration

Senderadapter besitzen Transport und Tests. Konten wählen Kategoriekanäle in Einstellungen; dauerhaft aktive Sender bleiben unabhängig davon aktiv.

## Verhalten

### Benachrichtigungen

Das Gateway vermittelt Benachrichtigungen über optionale Sender-Adapter und setzt keinen E-Mail-Transport voraus. Adapter exportieren `createNotificationSender()` und verwalten Konfiguration, Verbindungen, Warteschlangen und Testzustellung selbst. Interne Benachrichtigungen bleiben ohne E-Mail-Dienst möglich.

### Zustellverträge

Komponenten verwenden ctx-Fähigkeiten statt der Gateway-Implementierung:

- `notify:dispatch` verwendet die vom Empfänger gewählten Kategorie-Sender und dauerhaft aktive Sender.
- `notify:dispatchToRole` ermittelt Konto-IDs und stellt an eine Rolle zu.
- `notify:listSenders` liefert öffentliche Senderdaten. `requiresVerifiedEmail` beschreibt die E-Mail-Anforderung unabhängig von der Sender-ID.
- `notify:registerCategory(id, label)` ist auf Bootstrap beschränkt. Jeder beteiligte Sender erstellt einen Kanal mit gebundener Zustellfunktion. Gemeinsame Besitzer behalten ihn bis zur Entfernung des letzten Besitzers.

Die Verträge werden aus `@cognis/core` exportiert. Der Adapter-Bootstrap erhält ctx-Fähigkeiten und begrenzte Registrierungsfunktionen, keine konkrete Gateway-Instanz. Tests verwenden `testSender(senderId, recipient, config)`.

### Lebenszyklus

Deaktivierung und Entfernen widerrufen eigene Registrierungen und ausstehende Zustellungen. Erneute Aktivierung erstellt frische Kanäle ohne Wiederholung abgebrochener Nachrichten. Andere Besitzer gemeinsamer Kategorien bleiben aktiv. Asynchrone Aktionen dürfen nach Aufhebung oder Ersetzung ihrer Registrierung nichts einreihen.

Offline-Modus und Broadcast teilen den Bannerstapel oberhalb des Kopfbereichs. Der Offline-Modus hat Vorrang, ist nicht schließbar und bietet Verbindungsprüfung sowie Aktualisierung nach Wiederherstellung. Bestätigung, Zielgruppen und Zeitpläne für Broadcast bleiben unabhängig wirksam. Hintergrund und Einklappbarkeit werden über die gemeinsame Banner-Fähigkeit festgelegt.

### Verträge des Anbieters

Notify besitzt unter `contracts/` transportneutrale Sender- und Zustellbelegtypen. Anbieterspezifische Laufzeitdefinitionen und optionale Aktionstypen gehören zum beitragenden Adapter. Anbieter liefern Konfigurationsschemata, Übersetzungen, bedingte Felder, Geheimnispräsenz und Testfelder; das Gateway reicht sie ohne Transportannahmen weiter. Zustell- und Vorlagenfähigkeiten bestehen nur mit einem entsprechenden Adapter.

Die Vertragsregistrierung von Adaptern folgt dem [gemeinsamen Gateway-Bootstrap-Vertrag](/docs/gateways).

### Zuverlässige Freigaben und Tests

Administratoren können Konfigurationen vor der Senderaktivierung testen. Tests aktivieren keine normale Zustellung; jeder Anbieter verwaltet seinen Diagnosetransport und dessen Bereinigung.

### Optionaler E-Mail-Anbieter

E-Mail-Adressen werden über die optionale Fähigkeit `notify:emailClient` gelesen und bearbeitet. Einstellungen, Benutzerverwaltung und Benachrichtigungseinstellungen lösen sie über ctx auf. Der [technische SMTP-Leitfaden](/docs/adapters/notify/smtp/technical) beschreibt Adressspeicher, Prüfpfade und Auth-Integration.

Die Registrierung prüft Titel und Schritte anhand des eigenen Katalogs des Gateways, bevor die Anleitungen verfügbar werden. Englisch, Deutsch, Indonesisch und Japanisch werden unterstützt. Fehlende oder leere Werte der bevorzugten Sprache verwenden denselben englischen Schlüssel. Fehlender englischer Text bleibt ein ausdrücklicher Übersetzungsfehler. Die Registrierung auf einer anderen Dashboard-Seite navigiert nicht zu Einstellungen oder Verwaltung.

## Sicherheit

E-Mail-Bestätigung bindet Konto und Adresse. Fehlende Zustellung hebt Richtlinien nicht auf; Zwecke werden beim Start registriert und nach Entsorgung nicht weiter genutzt.

## Referenz

### Technische Spezifikation

| Seite / Bereich                         | Anleitung                      | Zugriff             |
| --------------------------------------- | ------------------------------ | ------------------- |
| `/settings` · `#notif-matrix-container` | Benachrichtigungseinstellungen | Angemeldeter Nutzer |
| `/administration` · `#notifications`    | Benachrichtigungszustellung    | Administrator       |
| `/administration` · `#broadcasts`       | Mitteilungen verwalten         | Administrator       |

Dieses Verhalten beschreibt der [gemeinsame Vertrag](/docs/adapters/social/messages/technical).

Optionale Test- und Veröffentlichungsschritte erscheinen nur bei verfügbaren Bedienelementen; mehrere Testschaltflächen verwenden ein sichtbares Ziel.
