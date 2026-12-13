# Anwendung

Praktische Abläufe für Registrierung.

## Voraussetzungen

Inhaber verwalten Einladungsrichtlinien; Ausstellung hängt von Rolle und Anbietern ab.

## Beispiele

Unter Administration → Registrierung die öffentliche Registrierung oder einen aktivierten SSO-Anbieter von Verfügbar nach Aktiv verschieben und speichern. Die Zeile ziehen oder fokussieren und die Eingabe- oder Leertaste drücken. Das Zurückverschieben sperrt neue Registrierungen ohne Einladung. Bestehende Konten können sich weiter anmelden.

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
