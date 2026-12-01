# Geteilte Zugriffe begrenzen

**Feature-Zweig:** feature-share-credential-scope

## Konto- und Gastgrenzen

Gewöhnliche Kontoprüfungen akzeptieren nur bestätigte Sitzungsanmeldungen. Gastfähige Ressourcen prüfen ausdrücklich die aktuelle Share-Freigabe und anschließend ihre Ressourcen- und Aktionsberechtigungen. Geteilte Kalenderereignisse, delegierte Chats, Gastschlüsselbunde und schreibgeschützte Lernkarten behalten begrenzten Zugriff.

## Bestätigte Sitzungsidentität

Auth und Share im Browser unterscheiden bestätigte Anmeldungen statt Kontonamenpräfixen oder Speichermarkierungen. Persönliche Lernaktivitäten, Profilverfügbarkeit und Offline-Übertragung unterstützen berechtigte Konten mit Präfixen und behalten bestehende Gastbeschränkungen. Verspätete Anmeldeergebnisse ersetzen keine neuere Sitzung.

Auth erhält eine bestätigte Offline-Sitzung bei Ausfällen der Identitätsprüfung. Share stellt das gespeicherte Konto vor der Verarbeitung einer abgewiesenen Gastanmeldung wieder her. Messages lädt Gast-Anzeigedaten gespeicherter Absender nach der Autorisierung des Raumzugriffs.

## Stabile Share-Fehlerereignisse verwenden

Share protokolliert Fehler bei der Identitätsprüfung mit stabilen Ereigniskennungen und behält die vorhandenen Fehlermetadaten bei.

## Symbole für Modulabhängigkeiten sichtbar halten

Die Symbole zum Installieren und Aktivieren übernehmen in beiden Designs die Schaltflächenfarbe, auch bevor das gespeicherte Design angewendet wird. Der Dialog für Modulabhängigkeiten und der Flashcards-Export verwenden dasselbe Downloadsymbol.

## Aktionssymbole der Share-Tabelle ausrichten

Die Share-Tabelle zentriert die Aktionssymbole und verwendet im dunklen Design reines Weiß und im hellen Design die Textfarbe.

## Änderungen

- [d4ce81f](https://github.com/Cognis-Labs-HQ/Cognis/commit/d4ce81f358beccf5b559295be48b4f0ee0cc2408)
- [1a2d25e](https://github.com/Cognis-Labs-HQ/Cognis/commit/1a2d25e7dc0ef6f19225f5e6cd5ccc65fcb74897)
- [0deea17](https://github.com/Cognis-Labs-HQ/Cognis/commit/0deea1701af7b4b1ca9da660a6ab299200125d0c)
- [5b5406b](https://github.com/Cognis-Labs-HQ/Cognis/commit/5b5406b24da755fa937a949fc918057376d2fa9f)
- [89ab6bb](https://github.com/Cognis-Labs-HQ/Cognis/commit/89ab6bb215b66c5ad16028e646d395d9b8b4a5ca)
- [71e116f](https://github.com/Cognis-Labs-HQ/Cognis/commit/71e116f479df0be455711ad9a75d1a7183bd94ba)
- [048f135](https://github.com/Cognis-Labs-HQ/Cognis/commit/048f135da5a66c05e95c1bab35debcdc4f76ddc0)
- [e08db0b](https://github.com/Cognis-Labs-HQ/Cognis/commit/e08db0b00a11ed25c1917b08257a2fa5c3e87542)
