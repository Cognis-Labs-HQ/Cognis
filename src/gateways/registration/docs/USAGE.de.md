# Anwendung

Praktische Abläufe für Registrierung.

## Voraussetzungen

Inhaber verwalten Einladungsrichtlinien; Ausstellung hängt von Rolle und Anbietern ab.

## Beispiele

Verschieben Sie die native Registrierung oder einen registrierten SSO-Anbieter nach Aktiv und speichern Sie. Für SSO muss auch die Anmeldung beim Anbieter aktiviert sein. Aktivieren Sie unter „Methoden“ die native Registrierung, um „Einladungsberechtigte“ zu bearbeiten. Verschieben Sie Gründer oder Administratoren zwischen Verfügbar und Aktiv mit der Maus, der Eingabe- oder der Leertaste.

Prüfe deine Einladungsrechte und stelle eine Einladung aus. Der Empfänger löst sie mit der eingeladenen Adresse ein.

Für die öffentliche Anmeldung wird die registrierte Fähigkeit aufgelöst. Das Ergebnis enthält username, enabled und die Rolle des Providers:

```js
const register = ctx.capabilities.require("registration:public:register");
const account = await register({ username, password, email, displayName });
```

## Erwartete Ergebnisse

Kontoerstellung folgt Anbieter und Richtlinie; scheitert das Speichern, bleibt die Einladung nutzbar.

## Fehlerbehebung

Prüfe Ablauf, Adresse und Limits. Externe Anmeldung umgeht keine Registrierungsfreigabe.
