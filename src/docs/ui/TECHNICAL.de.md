# Technische Referenz

Der Browser-Host besitzt Routing, gemeinsame Darstellung, Lokalisierung und Wiederherstellung öffentlicher Ressourcen.

## Schnittstellen

`uiCtx.capabilities` löst aktive Browseranbieter auf; `bindCapability(id)` wartet mit begrenzten Startaufrufen auf deren Registrierung. `ui:log` sendet Diagnosen an [Logging](/docs/gateways/logging/technical). Seiten erhalten ein AbortSignal und entfernen eigene Registrierungen beim Ende. [Page Composer](/docs/page-composer/technical), [Tutorials](/docs/tutorials/technical) und [Komponentenfenster](/docs/focus-control/technical) definieren ihre öffentlichen UI-Verträge.

### Gemeinsame Formularüberschriften

Der gemeinsame Formularbaukasten fasst jede Feldüberschrift und ihre Pflichtfeldmarkierung in einem Textcontainer zusammen. Beschriftungen können in schmalen Formularen umbrechen; die Markierung verwendet ein geschütztes Leerzeichen und bleibt im Textfluss, statt eine eigene Rasterzelle zu bilden. Native Feldbeschriftungen, Pflichtattribute, Links in Beschriftungen und Hilfeschaltflächen behalten ihre Funktionen. `setFieldRequired` aktualisiert dieselbe Überschrift für Textfelder, Auswahllisten, mehrzeilige Felder, Kontrollkästchen und Optionsfelder.
Die Überschrift verhindert einen Umbruch zwischen Inhalt und Markierung, während der innere Beschriftungstext auch innerhalb langer ungetrennter Wörter umbrechen darf.

## Konfiguration

Sprache, Thema und Schrift kommen aus den Kontoeinstellungen. Gemeinsame Texte verwenden flache `ui.reuse.*`-Schlüssel, Komponentenkataloge ihren Eigentümernamensraum. Die Auflösung versucht die gewählte Sprache und dann Englisch; ein fehlender englischer Schlüssel ist ein Fehler. Oberflächen verwenden Thementokens. [Profile](/docs/adapters/social/profile/technical) speichert Kontoeinstellungen.

### Passwortformular-Texte

Komponentenübergreifende Passwortformulare verwenden `ui.reuse.password_requirements` und `ui.reuse.passwords_match` aus den Host-XML-Katalogen. Auth und Registration nutzen dieselben Schlüssel auf Englisch, Deutsch, Indonesisch und Japanisch.

## Verhalten

Der SPA-Router lädt deklarierte Seiten und bricht überholte Mounts ab; direkte URLs verwenden dieselben Einstiegspunkte. Shell-Ressourcen sind von Gateway-/Adapterseiten getrennt.

Der Service Worker speichert öffentliche Ressourcen, keine privaten API-Antworten oder authentifizierten Dokumente. Veränderliche Ressourcen können Cache-Daten ausliefern, während eine bedarfsgesteuerte Netzaktualisierung höchstens einmal pro Minute läuft. Inhaltsgehashte Ressourcen verwenden unveränderliche Daten. Worker-Updates warten, bis vorhandene kontrollierte Tabs geschlossen sind. Verbindungswiederherstellung bietet geschütztes Neuladen.

Der Browser legt ein gemeinsames Speicherkontingent für die Website fest. Der Worker speichert bis zu 128 optionale öffentliche Dateien mit jeweils höchstens 1 MiB getrennt von Startdateien und Modulrevisionen. Er prüft nach Möglichkeit den freien Speicher und pausiert bei Platzmangel. Lassen sich erforderliche Berechtigungen nicht speichern, bleibt der geschützte Offline-Zugriff gesperrt. Beim nächsten Versuch wird die aktuelle Zustimmung geprüft. Private Daten und ausstehende Änderungen bleiben erhalten. Der Worker prüft beim Schreiben, ob die Datei noch im Cache liegt. So gilt die Obergrenze auch für verzögerte Aktualisierungen.

Private Offline-Kopien und vorgemerkte Änderungen gehören zu Konto/Sitzung und Eigentümer. Öffentlicher Code im Cache gewährt keine Datenrechte. Hinweise, Ladeanzeigen und Popups folgen dem Host-Lebenszyklus; Anbieterfehler werden über das Gateway protokolliert.

`showToast()` erstellt die Benachrichtigung und gibt die Funktion zum Schließen zurück, ohne auf `toast.css` zu warten. Gleichzeitige Aufrufe nutzen denselben Ladevorgang. Jeder Versuch hat ein Zeitlimit von fünf Sekunden. Bei einem Fehler oder einer Zeitüberschreitung wiederholt der Loader den Versuch einmal. Er entfernt nur selbst erstellte `<link>`-Elemente, bei denen das Laden fehlgeschlagen ist. Scheitern beide Versuche, startet der nächste Aufruf einen neuen Ladevorgang. Der Animationscallback überspringt bereits geschlossene Benachrichtigungen.

Implizites Absenden gebundener Formulare löst keine Dokumentanfrage des Browsers aus. Komponenten erhalten das Absendeereignis weiterhin. Interne Weiterleitungen verwenden den SPA-Router. Bewusste Wechsel zu serverseitig dargestellten Seiten beachten die Bestätigung ungespeicherter Änderungen und prüfen beim Fortsetzen erneut die Offline-Verfügbarkeit.

`openPopup({ signal })` bindet einen Dialog an seinen Besitzer. Das Abbrechen des Signals schließt ihn einschließlich einer Verwerfen-Bestätigung und entfernt Ereignisbehandler, Zeitgeber, Formularüberwachung und Scrollsperren. Beim Entfernen eines ungültigen Seiten- oder Identitätskontexts erscheint keine weitere Nachfrage. Gleichzeitige Abbruchversuche teilen eine Bestätigung.

Seitenüberlagerungen werden am Dokumentkörper eingehängt, damit Hintergrundfilter und Begrenzungsblöcke des Arbeitsbereichs die Fensterposition nicht verschieben. Das Zeichenfeld bleibt auf den sichtbaren Seitenbereich begrenzt und behält beim Scrollen seine verschobene Position.

### Tastaturnavigation in Dialogen

Jeder Dialog hat eine eigene zugängliche Überschrift, auch verschachtelte Rückfragen zu ungespeicherten Änderungen und mehrseitige Dialoge. Tab und Umschalt+Tab bleiben im aktiven Dialog. Beim Behalten eines Entwurfs kehrt der Fokus zum Editor zurück; beim Schließen des letzten Dialogs zur verfügbaren öffnenden Schaltfläche oder zur Seite, wenn diese fehlt. Leere Dialoge halten den Fokus, bis Bedienelemente verfügbar werden. Ein Abbruch beim Seitenwechsel gibt den Fokus frei, ohne ihn auf die alte Seite zurückzusetzen. Schließanimationen behalten keine Tastatursteuerung. Diese gemeinsamen Bedienelemente gelten auch für Dialoge aus geführten Tutorials.

### Fokus für Tutorial-Schritte

Die ergänzende Fähigkeit `ui:popupFocus` koordiniert Dialoge über `register(overlay, handlers)`, `delegate(overlay, { signal, surfaces, contains, focus, onRevoke })` und `restore(overlay, preferred)`. Die Registrierung gehört zum Dialogrenderer. Ein Tutorial delegiert nur den aktiven Dialog, den sein aktueller Schritt ausdrücklich akzeptiert. Es liefert zulässige Ziele und Bedienelemente, verbundene Oberflächen desselben Dokuments sowie eine Fokusfunktion. Das erforderliche Abbruchsignal, das Entfernen einer Oberfläche oder das Schließen des Dialogs beendet die Delegation. Ein neuerer Dialog behält den exklusiven Fokus, auch vor seiner Einblendanimation. Beim Beenden oder Wiederholen eines Tutorials gilt wieder die normale Tastatursteuerung, ohne eine verworfene Seite erneut zu öffnen. Die Optionen von `openPopup` bleiben unverändert.

Die erforderliche Funktion `onRevoke` entfernt delegierte Ereignisbehandler synchron, bevor der Fokus zurückgegeben wird.

Delegierte Funktionen arbeiten synchron; `contains` muss einen booleschen Wert zurückgeben. Ausnahmen, ungültige Rückgabewerte, asynchrone Ergebnisse oder rekursive Fokusversuche beenden die Delegation, protokollieren sichere Diagnosemetadaten und stellen die normale Fokussteuerung wieder her. Fehler in Funktionen oder Protokollierung dürfen das Schließen eines Dialogs nicht unterbrechen oder dessen Ergebnis offenlassen.

### Sprachlisten bedienen

Ziehen Sie eine Sprachzeile oder auf einem Touchscreen ihren Griff an die gewünschte Position in der bevorzugten Liste. Die Mitte der Zielzeile entscheidet über das Einfügen davor oder danach; der übrige Tabellenbereich fügt am Ende ein. Englisch bleibt als bevorzugte Ausweichsprache erhalten. Änderungen bleiben bis zum Speichern ein Entwurf; Verwerfen stellt die gespeicherte Reihenfolge wieder her. Offline lassen sich bevorzugte Sprachen umordnen, aber keine Sprachen hinzufügen oder entfernen.

Einstellungen und Registrierung verwenden dieselben Übertragungstabellen. `createTransferTables` in `src/ui/reuse/transfer-tables.js` stellt jedes Tabellenpaar dar und verwaltet das Verschieben mit Eingabe- und Leertaste, die Fokusrückgabe und die Einfügereihenfolge. Die aufrufende Komponente liefert Katalog, Auswahl, Berechtigungsregeln und Änderungsfunktion. Die Tabellen verwenden `bindListDropzones` in `src/ui/reuse/dropzones.js` für natives Ziehen, Touch- und Stifteingaben, Zielmarkierungen und Zeigerbindung. `cancel()` beendet die Geste vor einer Neudarstellung; `dispose()` oder das übergebene Signal entfernt die Listener. Abbruch, Verlust der Zeigerbindung, Escape, Seitenwechsel und ungültige Ablagen übernehmen keine Änderungen. Fehler bei der Zulässigkeitsprüfung lösen die Geste vor der Weitergabe auf; nach Abbruch, Freigabe der Steuerung oder Zeilenaustausch wird keine Ablage übernommen. Die Spracheinführung in den Einstellungen behält ihre Ziele für verfügbare und bevorzugte Sprachen und erläutert denselben Ablauf aus Ziehen und Speichern.

### Vorschau des Nachrichtenstils

Unter Darstellung erscheint eine gekennzeichnete, erfundene Unterhaltung unter Nachrichtenstil. Eingehende und ausgehende Beispiele verwenden die Nachrichtendarstellung mit Namen sowie lokalisierten Datums- und Zeitangaben. Ein Stilwechsel zeigt die ungespeicherte Auswahl; Speichern übernimmt sie und Verwerfen stellt das gespeicherte Layout wieder her. Die Anleitung zur Darstellung enthält die Vorschau nur, wenn sie verfügbar ist. Das Beispiel hat keine Links, Profilaktionen, Lesebestätigungen oder echten Gesprächsdaten. Ist Messages nicht verfügbar, bleiben Auswahl und Speichern nutzbar. Erneutes Anzeigen des Abschnitts erhält ausstehende Änderungen; beim Verlassen der Einstellungen wird unfertiges Rendern abgebrochen.

Vorschauen für den Nachrichtenstil benötigen einen bereiten Darstellungsanbieter in Version 2. Ist Profile oder Messages nicht verfügbar, wird nur das Beispiel verborgen; Auswahl und ungespeicherte Einstellung bleiben nutzbar. Nach der Wiederherstellung erscheint die aktuelle Auswahl automatisch. Der optionale Vorschau-Schritt der Einführung folgt demselben sichtbaren Bereich. Passende Settings-Dateien, Messages 2.8.1 und Profile 3.0.19 sind gemeinsam auszuliefern.

## Sicherheit

Eigentümer prüfen Rechte vor Datenzugriff und Änderungen; versteckte Navigation ist nur Darstellung. Private Daten, Zugangsdaten und authentifiziertes HTML gehören nicht in öffentliche Cache-APIs. Rich Text verwendet den geeigneten Renderer.

## Referenz

- [src/ui/reuse/ui-ctx.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/ui-ctx.js)
- [src/ui/reuse/app-router.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/app-router.js)
- [src/ui/reuse/i18n.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/i18n.js)
- [src/ui/public/sw.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/public/sw.js)
- [src/ui/reuse/form-builder.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/form-builder.js)
- [src/ui/reuse/popup.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/popup.js)
- [src/ui/reuse/page-overlay.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/page-overlay.js)
