# Technische Referenz

Der Tutorial-Host erkennt seitengebundene Anleitungen, löst eigene Ziele auf und speichert den Abschluss für das authentifizierte Konto.

## Schnittstellen

Komponenten beziehen `ui:tutorials` aus Browser-ctx. Der Host installiert über installTutorials; Aktionen nutzen `ui:tutorial:*`-Abläufe. Page Composer liefert seitengebundene Anleitungen ohne interne Fremdimporte.

### Anbieterregistrierung

Version 1 erfordert einen Eigentümerbereich und ein Lebenszyklussignal. Der Eigentümer liefert seinen Übersetzungskatalog, registriert semantische Ziele und Abläufe und hebt Registrierungen beim Abbau auf. Die Registrierung löst Übersetzungen vor Veröffentlichung auf.

```ts
export async function mountProvider(ctx) {
    const tutorials = ctx.capabilities.get("ui:tutorials");
    if (tutorials?.version !== 1)
        throw new Error("tutorial_contract_unavailable");
    const owner = tutorials.owner("module.example", {
        signal: ctx.signal,
        stringsBaseUrls: ["/static/modules/example/languages"],
    });
    try {
        const target = await owner.target("primary", {
            root: () => document.querySelector(".example-panel"),
            resolve: () =>
                document.querySelector(".example-panel [data-example-primary]"),
        });
        const play = await owner.register({
            version: 1,
            page: "/example",
            id: "introduction",
            titleKey: "module.example.tutorial.title",
            steps: [
                {
                    id: "primary",
                    highlightNext: false,
                    target: target.id,
                    titleKey: "module.example.tutorial.primary.title",
                    bodyKey: "module.example.tutorial.primary.body",
                    effects: { callout: true, arrow: true, spotlight: true },
                    interaction: "target",
                    advance: { event: "click" },
                },
            ],
        });
        ctx.capabilities.contribute("example:tutorial", play);
        return owner.dispose;
    } catch (error) {
        owner.dispose();
        throw error;
    }
}
```

## Konfiguration

Anleitungen deklarieren stabile Eigentümer-, Guide- und Schritt-IDs, Übersetzungen, Seiten, Ziele und highlightNext. Optionale Zweige nutzen targetAvailable und Öffnungssignale; Sprachanleitungen benötigen Einschreibung.

## Verhalten

Bei einem offenen Popover endet die Prüfung übergeordneter Begrenzungen. Der sichtbare Bildschirmbereich und Scrollbereiche im Popover begrenzen die Hervorhebung weiterhin.

Seitenerkennung wartet auf Kontoabschlüsse und überspringt abgeschlossene Guides. Wiederholung löscht keinen Abschluss. Zurück und Neustart behalten das Beispiel; Abbruch und Seitenende räumen Ziele auf. Abschluss gilt erst nach erfolgreichem Speichern.

Eine Öffnungsaktion bindet den Tutorial-Zweig vor dem Auslöser und erhält seine Lebensdauer während der asynchronen Vorbereitung. Ein Abbruch vor dem ersten Öffnen verhindert die benutzerdefinierte Initialisierung. Der Abbruch eines Zweigs fordert das geschützte Schließen an; bleibt der Editor geöffnet, rufen spätere Seitenwechsel weiterhin `onOpen` auf. Das Ende der Lebensdauer des Seiten- oder Kontoinhabers schließt das zugehörige Popup dagegen direkt. Eine verschachtelte Bestätigung behält ihre eigene Identität; für den Administrations-Einstellungseditor gilt die vom Wrapper veröffentlichte Gateway- und Adapteridentität. Abgeschlossene Öffnungen entfernen Abbruch-Listener; ältere Freigaben können keine neuere Öffnung aufheben. `targetScope` ist ein seiteneigener CSS-Selektor und schließt `portal` aus; zusammengehörige Schritte behalten das ausgewählte Beispiel bis zur erneuten Wiedergabe. Ein Klick mit verhinderter Standardaktion setzt den Guide nur fort, wenn `advance.accept` ihn ausdrücklich akzeptiert.

## Sicherheit

Sichtbarkeit und Bedingungen beachten Rollen und Inhaltszugriff. Fehlgeschlagene Abschlussabfragen sind Fehler statt automatischer Wiederholungsfreigabe; Fortschritt gehört zum authentifizierten Konto.

## Referenz

- [src/ui/reuse/tutorials/index.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/tutorials/index.js)
- [src/ui/reuse/tutorials/runtime.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/tutorials/runtime.js)
