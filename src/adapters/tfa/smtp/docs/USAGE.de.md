# Anwendung

Praktische Abläufe für E-Mail-Bestätigung.

## Voraussetzungen

Dein Konto braucht eine bestätigte Hauptadresse und funktionierende Zustellung.

## Beispiele

1. Konfiguriere und aktiviere SMTP in der Administration unter dem Benachrichtigungs-Gateway.
2. Stelle dort **Codelänge** beispielsweise auf 8 Ziffern und speichere. Neue E-Mail-Verifizierungscodes sowie Einrichtungs- und Anmeldecodes für E-Mail-Code-TFA verwenden diesen Wert.
3. Aktiviere E-Mail-Code-TFA in den Einstellungen und gib den Code ein, der an die verifizierte primäre E-Mail-Adresse des Kontos gesendet wurde. Verwende bei der Anmeldung den Code der neuesten Anforderung. Erneutes Senden erzeugt einen Ersatzcode nach der aktuellen Richtlinie.

## Erwartete Ergebnisse

Bestätigung aktiviert die Methode; Codelänge und erneutes Senden folgen der Mailrichtlinie.

## Fehlerbehebung

Prüfe Spam und Wartezeit. Serverneustarts verwerfen offene Codes; Cluster müssen Anfragen während der Prüfung an dieselbe Instanz binden.
