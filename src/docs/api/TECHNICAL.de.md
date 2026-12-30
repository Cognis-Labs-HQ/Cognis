# Technische Referenz

Der HTTP-Host verteilt registrierte Routen und stellt Komponentenerkennung sowie versionierte Dokumentation bereit.

## Schnittstellen

`GET /api/v1/system/healthcheck` ist die einfache Erreichbarkeitsprüfung. `GET /api/v1/system/health` enthält den Komponentenstatus. `GET /api/v1/ui/capability-providers` filtert nach Sitzung und Zugriffsregeln; anonyme Aufrufer erhalten ausdrücklich öffentliche Anbieter ohne Rollenanforderung.

Dokumentmethoden, Antwortfelder und Sprachauswahl stehen in der [Serverreferenz](/docs/components/api/technical). Fachendpunkte gehören unter anderem [Auth](/docs/gateways/auth/technical), [Calendar](/docs/gateways/calendar/technical) und [Share](/docs/gateways/share/technical).

## Konfiguration

Der Quellbetrieb liest `PORT` (Standard `3000`) und `LISTEN_HOST` (Standard `0.0.0.0`). `COGNIS_GATEWAYS_ROOT` und `COGNIS_ADAPTERS_ROOT` überschreiben die Suchpfade. Container- und Verbindungsparameter stehen in [DevOps](/docs/devops/technical), Treibereinstellungen bei [DB](/docs/gateways/db/technical).

## Verhalten

Der Bootstrap lädt Gateway-Routen und UI-Beschreibungen. Host-Routen verteilen HTTP-Anfragen; Fachkomponenten prüfen Eingaben, Speicherung und Rechte. Browsererkennung berücksichtigt die Sitzung und wird bei Identitätswechsel erneuert. Die öffentliche Erreichbarkeitsprüfung führt keine langsamen optionalen Statusbeiträge aus.

Von Komponenten deklarierte Sitzungs-GET-Antworten, die über den Lesecache verarbeitet werden, enthalten `x-cognis-read-source: live` nur für den Aufruf, der seinen Transportabruf startet. Ein Aufruf, der sich einem bereits laufenden Abruf anschließt, erhält `shared`; ein gespeichertes oder durch die Komponente wiederhergestelltes Ergebnis erhält `cached`. Eine gemeinsame Antwort begründet keinen neuen Lesezeitpunkt. Startet ein späterer Aufruf einen weiteren Transportabruf, lautet der Wert auch bei identischen Nutzdaten `live`. Die Kennzeichnung folgt dem tatsächlichen Ergebnis, nicht dem Verbindungszustand beim Abschluss. Vorhandener Antwortstatus, Header und projizierte Nutzdaten bleiben unverändert. Cache-Nutzer können dieselbe Herkunft pro Aufruf über das optionale fünfte Argument beobachten: `read(key, load, canCache, refresh, onSource)`. Der Callback erhält bei Erfolg `live`, `shared` oder `cached`; gewöhnliche Abrufe geben weiterhin ihre ursprünglichen Werte zurück. Zwischengespeicherte Vordergrundabrufe behalten ihre Herkunft, auch wenn eine Hintergrundvalidierung abgeschlossen wird. Ältere oder ausdrücklich ersetzte Momentaufnahmen bleiben `cached`, auch für Aufrufer, die sich einem laufenden Abruf angeschlossen haben. Metadaten der Momentaufnahmen unterliegen denselben Cache-Grenzen, Konto- und Sitzungsinvalidierungen sowie der Bereinigung beim Ende der Anbieter-Lebensdauer.

Nicht deklarierte Anfragen, Gast-Zugangsdaten, ausdrückliche Authorization-Header und Abrufe mit `bufferOffline: false` geben die ursprüngliche Response unverändert zurück. Fehlerantworten mit Status null und undurchsichtige Responses werden ebenfalls ohne zusätzliche Kennzeichnung unverändert weitergegeben. Empfänger verwalteter HTTP-Fehler erhalten unabhängig lesbare Datenströme. Die Werte beschreiben das Leseergebnis auf dem Client, keine Serverrevision oder Berechtigungsentscheidung; bestehende Prüfungen von Zuständigkeit und Zugriff gelten weiterhin.

### Verwaltungsentscheidungen

Dialoge zum Deaktivieren stellen das neutrale Abbrechen voran und kennzeichnen Deaktivieren als destruktiv. Aktivieren bleibt eine positive Aktion. Abbrechen, Schließen und Escape ändern den Komponentenstatus nicht. Laufende Steuerelemente starten denselben Vorgang nicht erneut. Das Verlassen der Komponentenansicht, eine neue Verwaltungsseite oder ein Sitzungswechsel bricht noch nicht gesendete Arbeit ab. Bereits gesendete Anfragen lassen sich nicht rückgängig machen. Abgelehnte Anfragen stoppen abhängige Änderungen. Bei einem unklaren Ergebnis oder einem Lesefehler nach angenommenen Änderungen bleibt das Steuerelement bis zum erneuten Laden der Verwaltung gesperrt. Bei ungespeicherten Änderungen ist Bleiben neutral und Verwerfen und fortfahren destruktiv; nur Letzteres entfernt den Entwurf.

Einzeln gesperrte Adapter werden weiterhin von ihrem Gateway verwaltet. Gateway-Aktionen senden für sie keine einzelnen Änderungen und bieten sie nicht zur Aktivierung einzelner Adapter an.

## Sicherheit

Vor geschützter Arbeit werden Sitzung, Bearer-Claims und Routenrichtlinie geprüft. Rollen ersetzen keine Ressourcenprüfung. Zugangsdaten, private Daten und Autorisierungsentscheidungen gehören nicht in öffentliche Dokumente oder Diagnose-URLs.

## Referenz

- [src/api/main.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/main.ts)
- [src/api/server.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/server.ts)
- [src/api/reuse/route-registry.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/reuse/route-registry.ts)
- [src/api/routes/docs/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/routes/docs/index.ts)
