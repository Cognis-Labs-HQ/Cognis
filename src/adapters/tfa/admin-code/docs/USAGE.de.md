# Anwendung

Praktische Verfahren für den Administratorcode.

## Voraussetzungen

Erhalten Sie einen gültigen Code sicher vom Administrator.

## Beispiele

Melden Sie sich mit Ihren üblichen Zugangsdaten an, wählen Sie Administratorcode, geben Sie den Code ein und bestätigen Sie.

Administratoren: Führen Sie `cognisctl tfa:admin-code:generate <username>` aus, um einen Code für ein TFA-registriertes Konto auszustellen. Prüfen Sie die Identität des Empfängers und übermitteln Sie den Code sicher. Keine Protokolle oder öffentlichen Nachrichten. Admins dürfen keine Codes für sich, andere Admins oder Owner ausstellen; Owner dürfen Codes für andere privilegierte Konten ausstellen.

## Erwartete Ergebnisse

Eine erfolgreiche Prüfung verbraucht den Code. Er gilt höchstens 24 Stunden; ein neuer Code ersetzt ihn.

## Fehlerbehebung

Wenn die Methode fehlt, ist der Adapter möglicherweise deaktiviert oder der Code abgelaufen, widerrufen oder verbraucht. Fordern Sie einen neuen Code an.
