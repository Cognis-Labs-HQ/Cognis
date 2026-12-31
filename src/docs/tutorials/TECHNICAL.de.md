# Technische Referenz

Der Tutorial-Host erkennt seitengebundene Anleitungen, löst eigene Ziele auf und speichert den Abschluss für das authentifizierte Konto.

## Schnittstellen

Komponenten beziehen `ui:tutorials` aus Browser-ctx. Der Host installiert über installTutorials; Aktionen nutzen `ui:tutorial:*`-Abläufe. Page Composer liefert seitengebundene Anleitungen ohne interne Fremdimporte.

## Konfiguration

Anleitungen deklarieren stabile Eigentümer-, Guide- und Schritt-IDs, Übersetzungen, Seiten, Ziele und highlightNext. Optionale Zweige nutzen targetAvailable und Öffnungssignale; Sprachanleitungen benötigen Einschreibung.

## Verhalten

Bei einem offenen Popover endet die Prüfung übergeordneter Begrenzungen. Der sichtbare Bildschirmbereich und Scrollbereiche im Popover begrenzen die Hervorhebung weiterhin.

Seitenerkennung wartet auf Kontoabschlüsse und überspringt abgeschlossene Guides. Wiederholung löscht keinen Abschluss. Zurück und Neustart behalten das Beispiel; Abbruch und Seitenende räumen Ziele auf. Abschluss gilt erst nach erfolgreichem Speichern.

Ein Schritt mit einem `popup`-Selektor lässt den passenden aktiven Dialog den Fokus behalten, solange das Ziel noch geladen wird. Nach Auflösung des Ziels delegiert der Schritt den Fokus innerhalb dieses Dialogs. Ein nicht zugehöriger Dialog beendet die Präsentation und übernimmt deren Fokusdelegation nicht.

## Sicherheit

Sichtbarkeit und Bedingungen beachten Rollen und Inhaltszugriff. Fehlgeschlagene Abschlussabfragen sind Fehler statt automatischer Wiederholungsfreigabe; Fortschritt gehört zum authentifizierten Konto.

## Referenz

- [src/ui/reuse/tutorials/index.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/tutorials/index.js)
- [src/ui/reuse/tutorials/runtime.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/tutorials/runtime.js)
- [W3C-Tastaturbedienung modaler Dialoge](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)
