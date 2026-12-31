# Technische Referenz

Schnittstellen und Betriebsregeln für den Administratorcode.

## Schnittstellen

Der Adapter stellt getLoginState(accountId), generateLoginCode(accountId), revokeLoginCode(accountId) und verifyLogin über den TFA-Vertrag bereit. getLoginState liefert einen Ablaufzeitpunkt eines gültigen Codes oder null. Die Ausgabe liefert Code und Ablaufzeitpunkt. Es gibt keine Benutzereinrichtung.

## Konfiguration

Standardmäßig aktiv; der Gateway-Administrator kann den Adapter deaktivieren. Keine weiteren Einstellungen.

## Verhalten

Ein Code verwendet 128 Bit kryptografischen Zufall. Die Ausgabe ersetzt den einzigen SHA-256-Hash des Kontos und das UTC-Ablaufdatum, 24 Stunden nach Ausstellung. Die Prüfung akzeptiert gruppierte oder ungruppierte Hexadezimaldarstellung und löscht einen passenden gültigen Datensatz atomar. Deaktivierung unterbindet Ausgabe und Prüfung; noch gültige Codes sind nach erneuter Aktivierung verfügbar. Zurücksetzen widerruft Codes auch bei Deaktivierung.

## Sicherheit

Codes sind an die aktuelle Auth-Kontoinstanz gebunden und erfordern einen aktuellen primär authentifizierten Anmeldeversuch. Klartext wird nur bei Ausgabe zurückgegeben und nie gespeichert. Abgelaufene oder abgebrochene Versuche werden abgelehnt. Das Gateway prüft die Zielberechtigung vor Ausgabe.

## Referenz

- [src/adapters/tfa/admin-code/manifest.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/admin-code/manifest.json)
- [src/adapters/tfa/admin-code/package.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/admin-code/package.json)
- [src/adapters/tfa/admin-code/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/admin-code/index.ts)
