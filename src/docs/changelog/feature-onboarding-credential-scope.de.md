# Begrenzte Registrierung

**Feature-Zweig:** feature-onboarding-credential-scope

## Begrenztes Onboarding

Registrierung verwendet zeitlich begrenzte Auth-Berechtigungen für deklarierte eigene Operationen, keine gewöhnlichen Sitzungen. Die E-Mail-Bestätigung bleibt auf das neue Konto begrenzt; normale Anmeldung erzwingt weiterhin TFA.

## Ausdrücklicher Abschluss

Abschluss, Abbruch und normale Anmeldung widerrufen Onboarding-Berechtigungen. Lebensdauer- und Speicherfehler verweigern weiteren Zugriff; bereits ausgeführte externe Wirkungen sind nicht atomar rückgängig zu machen.

## Erweiterungen umstellen

Abschlusserweiterungen verwenden deklarierte Operationen. Diese Veröffentlichung mit Terms of Service 1.6.13 koordinieren und tatsächliche Zustimmung sowie Dokumentversionen prüfen.

Die Registrierung verhindert das Absenden, wenn erforderliche Abschlusshandler, Deklarationen oder Formularfelder fehlen. Operationsdeklarationen werden vor Erweiterungsaufrufen festgehalten. Beim Verlassen der Verifizierung schließt sich das Popup und der Nachweis wird widerrufen.

## Onboarding in Auth-Stufen ausführen

Auth 2.2.21 führt registrierte Onboarding-Operationen im Ablauf für Autorisierung und Ausführung aus. Fehler verwenden stabile Ereigniskennungen.

## Komponentenversionen abgleichen

Messages 2.7.60 setzt ein angemeldetes Konto und eine Raummitgliedschaft voraus, um Nachrichten zu lesen oder zu senden und Raumschlüssel zu erhalten. Call verwendet die aktualisierte getestete Obergrenze. API Server 0.13.46 enthält die Anpassung der Anbieteranfragen.

## Registrierungsanbieter trennen

Auth wiederholt die Bereinigung unbestätigter Konten nach vorübergehenden Widerrufsfehlern. E-Mail-Aktionen verwenden den Notify-Vertrag.

## Modulprüfwerkzeuge behalten

Produktionsinstallationen behalten den im Lockfile erfassten Prettier-Parser, damit ältere installierte Modulversionen ihre Prüfungen beim Aktivieren ausführen können.

## E-Mail-Funktionen in SMTP bündeln

SMTP registriert Adressspeicher, Bestätigung, Routen und Browser-Funktionen über ctx. Ohne SMTP kann Notify über andere Adapter zustellen und die Registrierung manuelle Einladungen verwenden. Vorgeschriebene E-Mail-Bestätigungen bleiben gesperrt.

## Commits

- [2ca3f67](https://github.com/Cognis-Labs-HQ/Cognis/commit/2ca3f67183c56d0f93b9352c81e1ed9c4778b87b)
- [8170ba5](https://github.com/Cognis-Labs-HQ/Cognis/commit/8170ba5bc13dbef690068a13cfacad6522f62721)
- [06ec151](https://github.com/Cognis-Labs-HQ/Cognis/commit/06ec151368b8e0808fdf4ded19c3f1999476a7d7)
- [86f4743](https://github.com/Cognis-Labs-HQ/Cognis/commit/86f47434d355329e4113ef758978fb17d08b96f9)
- [9df735f](https://github.com/Cognis-Labs-HQ/Cognis/commit/9df735f958c290d30158fe5d7f76ca8955dc51e6)
- [612db92](https://github.com/Cognis-Labs-HQ/Cognis/commit/612db9227631428e35f975a3a623420b2a923833)
- [0c62e25](https://github.com/Cognis-Labs-HQ/Cognis/commit/0c62e254bdfdeaacaff401aa6ee316fa7f2f0f25)
- [4aab270](https://github.com/Cognis-Labs-HQ/Cognis/commit/4aab27044e8e7b82b66f26e1cf7b40b5d6605270)
- [716f12d](https://github.com/Cognis-Labs-HQ/Cognis/commit/716f12dff6b5998f12bdd8d41917b45ffadf9fbb)
