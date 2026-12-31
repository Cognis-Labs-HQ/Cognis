# Technische Referenz

Öffentliche Schnittstellen und Betriebsregeln von Öffentliche Registrierung.

## Schnittstellen

Trägt einen `register`-Anbieter zum Registrierungsdienst bei. Eingaben sind `username`, `password` sowie optional `email` und `displayName`; eine unabhängige HTTP-Route gibt es nicht.

Öffentliche Aufrufer verwenden die [Fähigkeit des Registrierungsgateways](/docs/gateways/registration/technical); andere Komponenten rufen den Adapter nicht direkt auf.

## Konfiguration

Aktivieren Sie öffentliche Registrierung nur dann in der Registrierungsverwaltung, wenn Konten ohne Einladungstoken erstellt werden dürfen.

## Verhalten

Der Anbieter bereinigt Benutzernamen und Anzeigenamen, verlangt Benutzername und Passwort, erstellt ein lokales Konto mit der Rolle `user` und ruft gegebenenfalls die eingespeiste Profilerstellung auf.

Der Adapter akzeptiert username, password sowie optional email und displayName. Er entfernt äußere Leerzeichen aus username und displayName, weist einen leeren Benutzernamen oder ein leeres Passwort mit username_and_password_required zurück und ruft den Kontospeicher mit der Rolle user auf. Das Ergebnis enthält username, enabled und role. Der Kontospeicher übernimmt die Persistenz und reicht Fehler weiter. Wenn createProfile vorhanden ist, wird nach der Kontoerstellung auf die Profilerstellung gewartet. Der Adapter ist standardmäßig deaktiviert; das Gateway prüft seine Richtlinie zur öffentlichen Registrierung und weist deaktivierte Registrierung zurück. Die optionale E-Mail-Adresse gehört zum Eingabevertrag, wird aber nicht an die Kontoregistrierungsoperation übergeben.

## Sicherheit

Aufrufer können über diesen Anbieter keine Verwaltungsrolle anfordern. Registrierungspolitik und fortgesetzte externe Identitäten prüft der zuständige Funktionsdienst.

## Referenz

- [src/adapters/registration/public/manifest.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/registration/public/manifest.json)
- [src/adapters/registration/public/package.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/registration/public/package.json)
- [src/adapters/registration/public/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/registration/public/index.ts)
