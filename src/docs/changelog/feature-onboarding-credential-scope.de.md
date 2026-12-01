# Begrenzte Registrierung

**Feature-Zweig:** feature-onboarding-credential-scope

## Begrenztes Onboarding

Registrierung verwendet zeitlich begrenzte Auth-Berechtigungen für deklarierte eigene Operationen, keine gewöhnlichen Sitzungen. Notify bleibt auf das neue Konto begrenzt; normale Anmeldung erzwingt weiterhin TFA.

## Ausdrücklicher Abschluss

Abschluss, Abbruch und normale Anmeldung widerrufen Onboarding-Berechtigungen. Lebensdauer- und Speicherfehler verweigern weiteren Zugriff; bereits ausgeführte externe Wirkungen sind nicht atomar rückgängig zu machen.

## Erweiterungen umstellen

Abschlusserweiterungen verwenden deklarierte Operationen. Diese Veröffentlichung mit Terms of Service 1.6.13 koordinieren und tatsächliche Zustimmung sowie Dokumentversionen prüfen.

Die Registrierung verhindert das Absenden, wenn erforderliche Abschlusshandler, Deklarationen oder Formularfelder fehlen. Operationsdeklarationen werden vor Erweiterungsaufrufen festgehalten. Beim Verlassen der Verifizierung schließt sich das Popup und der Nachweis wird widerrufen.

## Onboarding in Auth-Stufen ausführen

Auth 2.2.20 führt registrierte Onboarding-Operationen im Ablauf für Autorisierung und Ausführung aus. Fehler verwenden stabile Ereigniskennungen.

## Komponentenversionen abgleichen

Messages 2.7.59 enthält die Umstrukturierung der Raumberechtigung. Call verwendet die aktualisierte getestete Obergrenze. API Server 0.13.46 enthält die Anpassung der Anbieteranfragen.

## Nachrichten per Link teilen

Erstelle öffentliche Links zu eigenen Nachrichten. Für die Momentaufnahme eines Raums müssen die anderen aktiven Mitglieder und die Verfasser der enthaltenen Nachrichten zustimmen. Besucher können den Link mit oder ohne Cognis-Konto öffnen.

## Commits

- [2ca3f67](https://github.com/Cognis-Labs-HQ/Cognis/commit/2ca3f67183c56d0f93b9352c81e1ed9c4778b87b)
- [8170ba5](https://github.com/Cognis-Labs-HQ/Cognis/commit/8170ba5bc13dbef690068a13cfacad6522f62721)
- [06ec151](https://github.com/Cognis-Labs-HQ/Cognis/commit/06ec151368b8e0808fdf4ded19c3f1999476a7d7)
- [7414260](https://github.com/Cognis-Labs-HQ/Cognis/commit/7414260f7348c9af0cd64155cddaea6b3ccb8bb2)
- [bb3b9a4](https://github.com/Cognis-Labs-HQ/Cognis/commit/bb3b9a4f687838e5ea0dccd990be61624622ccd6)
