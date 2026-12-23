# Anwendung

Praktische Abläufe für Externe Module.

## Voraussetzungen

Administratoren benötigen eine vertrauenswürdige Quelle und passende Abhängigkeiten.

## Beispiele

Installiere ein vertrauenswürdiges Paket, prüfe Einstellungen und Rechte, aktiviere es und kontrolliere seine Seite oder Aktion.

Ein Repository deklariert seine stabile Identität und seinen Bootstrap-Einstiegspunkt in `manifest.json`:

<!-- prettier-ignore -->
```json
{
  "uuid": "123e4567-e89b-42d3-a456-426614174000",
  "id": "example-module",
  "version": "1.0.0",
  "entrypoints": { "bootstrap": "bootstrap.js" }
}
```

Der Bootstrap stellt Verhalten ausschließlich über seinen begrenzten Kontext bereit und gibt eine Bereinigung für eigene Ressourcen zurück:

<!-- prettier-ignore -->
```js
export async function bootstrapModule(ctx) {
  ctx.registerFlow({ id: 'example-module:constructPage', stages: ['content'] });
  ctx.flow.extend('example-module:constructPage', 'content',
    { id: 'example-module:content' }, async () => ({ ready: true }));
}
```

Administratoren installieren das Repository unter **Module**, prüfen Integrität und Abhängigkeiten, aktivieren es ausdrücklich und können es später deaktivieren, um alle registrierten UI- und Backend-Funktionen ohne Cognis-Neustart zu entfernen.

Unter **Module → Einstellungen** lassen sich Prüfungen und automatische Updates getrennt planen. Beide sind zunächst deaktiviert. Die Intervalle von 1, 6, 12 oder 24 Stunden beginnen um Mitternacht UTC. Die Einstellungen bleiben nach einem Neustart erhalten. Ausgeschlossene Module zeigen Updates an und lassen sich manuell aktualisieren.

Öffnen Sie während der Marktplatztour nach Aufforderung die Einstellungen, um beide Zeitpläne und die Ausnahmen für installierte Module kennenzulernen.

Automatische Updates verwenden den zuletzt gespeicherten Katalog, die installierte Quelle und den installierten Kanal. Bei gleichen Terminen erfolgt zuerst die Prüfung. Prüfen Sie fehlende Kanäle, unklare Versionen und Downgrades manuell. Starten Sie Cognis nach dem Update eines aktivierten Moduls neu.

Bestätigte Vorgänge laufen nach dem Schließen des Tabs auf dem Server weiter. Alle Administratoren sehen wartende und laufende Vorgänge sowie die letzten 100 Ergebnisse seit dem Serverstart. Warten Sie vor einer weiteren Aktion für dasselbe Modul auf den Abschluss. Aktionen für Module mit gemeinsamen oder direkten Pflichtabhängigkeiten warten aufeinander. Unabhängige Module können parallel verarbeitet werden. Wenn ein geplantes Update Module deaktiviert, aktualisiert die geöffnete Modulseite die Navigation und entfernt die zugehörigen Bedienelemente im Browser.

Ab der sechsten Zeile können Sie im Katalog scrollen. Wählen Sie eine oder mehrere Kategorien. Ein Treffer in einer Kategorie genügt. Die Anzahl bezieht sich auf die aktuelle Ansicht. Unten sehen Sie wartende, laufende, abgeschlossene und fehlgeschlagene Vorgänge, einschließlich manueller und automatischer Katalogaktualisierungen. Mit Zurück und Weiter sehen Sie jeweils zehn Einträge.

## Erwartete Ergebnisse

Die Modullebensdauer besitzt Routen und Registrierungen; Deaktivieren entfernt diese Beiträge.

## Fehlerbehebung

Prüfe Paketvalidierung, Abhängigkeiten und Protokolle. Eine Funktionsdeklaration gewährt keinen Zugriff auf fremde Implementierungen.
