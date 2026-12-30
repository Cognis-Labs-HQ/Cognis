# Technische Referenz

Öffentliche Schnittstellen und Betriebsregeln von Kalender.

## Schnittstellen

/api/v1/calendar/calendars bietet GET und POST; calendars/:id PATCH und DELETE. calendars/:id/events bietet GET und POST; /api/v1/calendar/calendars/:calendarId/events/:eventId GET, PATCH und DELETE.

## Konfiguration

Kalender enthalten Name, Sichtbarkeit und Termine. Erinnerungen und Kontostatus nutzen Kalendersteuerung; ICS und CalDAV registrieren eigene Exportschnittstellen.

## Verhalten

Der öffentliche Renderer wartet vor dem Aufbau auf die Calendar-eigenen Stylesheets. Titel, Bedienelemente und Termine des freigegebenen Kalenders stehen in einem gemeinsamen scrollbaren Bereich.

### Zustellung von Freigaben

Calendar erweitert das Share-Gateway über `ctx`-Flow-Hooks und Fähigkeiten. Die Zustellung an Benutzer legt einen eigenen geteilten Kalender für die empfangende Person an und gibt eine allgemeine Navigations-URL sowie eine einmalige lokalisierte Erfolgsmeldung zurück. Passwörter verbleiben im Besitz von Share und werden unter der kanonischen Freigabekennung aus dem Schlüsselbund gelesen.

Kalenderzustellung erfordert ausdrücklich `calendar:read`. Wird dieses Recht entfernt, werden Empfängerkopien gelöscht und ohne neues Leserecht nicht erneut erzeugt. Lesen und Ändern von Terminen werden bei jeder Anfrage über Share autorisiert, auch bei ungeschützten Tokens; Änderungen benötigen `calendar:write`. Verweigerte Rechte einer bestehenden tokengebundenen Zustellung ergeben 403; entfernte oder inaktive Kalenderkopien behalten ihre Antworten für nicht gefundene oder inaktive Kalender, während eine ansonsten erlaubte geschützte Freigabe mit 401 ihr Passwort anfordern kann. Auch ICS- und CalDAV-Tokenexporte benötigen das Leserecht.

### Öffentliche Freigabedarstellung

Calendar stellt `/static/gateways/calendar/ui/share-renderer.js` als `mountScriptUrl` für Kalenderlinks bereit. Share übergibt den aufgelösten Kalenderinhalt, gewährte Fähigkeiten, das begrenzte Gast-Token, Übersetzungen und das Abbruchsignal an `mount(root, options)`. Der Adapter-Renderer zeigt eine einzelne Kalenderkarte mit Tages-, Wochen-, Monats- und Jahresumschaltung sowie der üblichen Zeitrastertabelle; andere Kalender und Dashboard-Steuerelemente der empfangenden Person werden nie geladen. Der Kalender passt sich dem Bildschirm an und behält eine nutzbare Mindesthöhe, entsprechend der angemeldeten Kalenderseite. Lesefreigaben zeigen Ereignisse. Freigaben mit `calendar:write` können über `/api/v1/calendar/shared/:calendarId/events` und das Gast-Token Ereignisse anlegen, bearbeiten und löschen.

### Interaktionsgrenze des Kalenders

Die angemeldete Kalenderseite delegiert Ansichts-, Zeitraum- und Zeitrasteraktionen vom dauerhaften Seitenstamm, sodass Composer-Neudarstellungen keine Steuerelemente trennen. Die Ereigniserstellung filtert zunächst alle Kalender mit der üblichen Schreibregel; bleibt kein Ziel übrig, erscheint die lokalisierte Meldung für fehlende beschreibbare Kalender statt des Formulars. Öffentliche beschreibbare Freigaben authentifizieren Ereignisänderungen mit ihrem begrenzten Gast-Token.

### Integration in die Share-Shell

Calendar folgt dem bewährten Lebenszyklus für Meeting-Freigaben: Share entfernt seinen Lade-Composer und übergibt Seitenstamm, aufgelösten Kontext, Übersetzungen und Abbruchsignal an Calendar. Calendar besitzt danach eine vollständige `createPageComposer`-Seite mit Standard-Kopfzeile, Theme-Steuerung und Fußzeile, aber ohne Kontonavigation. Das einzelne Kalenderelement importiert Formular-, Popup-, Zeitstempel- und Ansichtsabhängigkeiten direkt; Ereignisänderungen werden mit dem übergebenen begrenzten Gast-Token authentifiziert.

### Verfügbarkeitsstatus

Kalendertermine aktualisieren die Verfügbarkeit eines Benutzers, wenn sie beginnen oder im aktuellen Zeitraum erstellt werden. Ein danach manuell gewählter Status hat Vorrang, bis ein weiterer Termin beginnt. Benutzer können kalendergesteuerte Statusaktualisierungen unter Benutzereinstellungen → Allgemein deaktivieren.

### Alte Kalenderaufrufe stoppen

Beim Verlassen des Kalenders wird überholte Initialisierung vor Änderungen an Seite oder URL beendet. Das Routensignal erreicht den Seitenaufbau; verspätete Kalender-, Ereignis- und Einladungsantworten können eine bereits ersetzte Zielseite nicht erneut aufbauen. Abgebrochene Initialisierung zeigt keine verspätete Fehlermeldung und startet den Verfügbarkeitstimer nicht erneut.

### Kalender schneller laden

Der Kalender lädt Einladungen gleichzeitig mit der Kalenderliste und startet Ereignisabfragen, sobald die Liste bereitsteht. Der Seitenaufbau wartet weiterhin auf die erforderlichen Abfragen. Bei Fehlern der Einladungsabfrage bleibt die bisherige leere Einladungsliste erhalten. Jede Navigation lädt aktuelle Daten. Abbruchprüfungen verhindern den Aufbau überholter Seiten durch verspätete Antworten.

### Erinnerungen auswählen

Mehrere Erinnerungen lassen sich mit den üblichen sichtbaren Kontrollkästchen auswählen und gemeinsam speichern. Werden alle abgewählt, bleiben Erinnerungen auch bei Kalenderstandardwerten deaktiviert. Bestehende benutzerdefinierte Zeitabstände bleiben beim Bearbeiten verfügbar.

Beim Erstellen verwendet ein fehlendes `reminderOffsetsMinutes` die Kalenderstandardwerte; ein ausdrücklich leeres Array deaktiviert Erinnerungen. Änderungen ohne dieses Feld erhalten die bestehende Auswahl.

### Offline-Assets und Kalender

Dieses Verhalten beschreibt der [gemeinsame Vertrag](/docs/features/technical).

### Dauerhaft vorgemerkte Änderungen

Vorgemerkte neue Termine und spätere Änderungen erscheinen in zwischengespeicherten Listen und Detailfenstern. Gleichzeitige Übermittlungen teilen sich eine Anfrage. Fehler optionaler Aktivitätserfassung, Verfügbarkeitsanzeige oder Ansichtsaktualisierung machen einen gespeicherten Termin nicht zu einer fehlgeschlagenen Erstellung. Die Übertragung verwendet dieselbe Termin-UUID und die aktuellen Serverberechtigungen.

### Offline-Statusdarstellung

Der Calendar-Provider bereitet das verzögert geladene Stylesheet für Ereignisstatus vor der ersten Offlineverwendung vor. Gemeinsame Popup-, Toast- und Geheimnis-Sichtbarkeitsstile bereitet der Host vor. Dadurch lassen sich gespeicherte Ereignisse öffnen, ohne ihre Details zuvor online geöffnet zu haben.

### Zuverlässige Freigaben und Tests

Dieses Verhalten beschreibt der [gemeinsame Vertrag](/docs/gateways/share/technical).

### Prüfung und Lebenszyklus

Dieses Verhalten beschreibt der [gemeinsame Vertrag](/docs/gateways/share/technical).

### Browsereigene Aktionen

Lesezugriffe und Änderungen für Gastkalender verwenden die lebenszyklusgebundene Capability `calendar:sharedClient` und benannte Flows `calendar:shared:*`. Anfragen behalten die ausdrückliche Gastberechtigung bei, kombinieren Seiten- und Anbieterabbruch und gelangen nie in die Ausgangswarteschlange des Kontos. Verbraucher setzen den Freigabe-Endpunkt nicht selbst zusammen.

Calendar erkennt `meetings:createMeeting` beim aktiven Browseranbieter. Der Anbieter besitzt die Erstellungsanfrage und das Ziel; Calendar löst eine gültige HTTP(S)-URL für das Ereignis auf, ohne Modul-ID oder Route zu kennen. Fehlende Anbieter werden abgewiesen; offline bleibt die Besprechungsoption deaktiviert.

### Anpassbare Arbeitsflächen

Schmale Kalenderflächen zeigen eine Terminliste mit allen Ereignissen und dem gewählten Datum sowie einer kompakten Ansichts- und Datumsauswahl. Breite Flächen behalten Kalendergitter. Das Datumsfeld erreicht leere Tage ohne Scrollen durch einen Monat. Geteilte Kalender nutzen dieselben Darstellungen und beachten Nur-Lese-Rechte.

Datumssprünge und die native Ansichtsauswahl verwenden dieselbe Calendar-eigene Steuerung für Konto- und Freigabeseiten. Ungültige Eingaben ändern die Ansicht nicht; am Ende des Seitenlebenszyklus werden die Listener entfernt.

Zeitraumanzeigen nutzen für Konto- und Freigabeseiten dieselbe am Seitenstamm delegierte Steuerung: Ein Monatstitel wählt den Monat im aktuellen Jahr, eine Wochennummer ihre Woche und eine Tagesanzeige ihr Datum. Ansicht und Datum ändern sich gemeinsam, ohne Bearbeitungsrechte zu gewähren. Wochennummern sind waagerecht; nur bei einer eigenen Spaltenbreite bis 3rem stellt eine Containerabfrage sie senkrecht dar.

Vorheriger, nächster und aktueller Zeitraum verwenden auf Konto- und Freigabeseiten denselben Renderer und dieselbe delegierte Steuerung. Die Rückkehr zum aktuellen Zeitraum liest die Uhr beim Klick und behält die Ansicht. Text, Titel und zugängliche Beschriftung folgen immer der gewählten Ansicht, unabhängig von der Panelbreite. Kompakte Layouts können ein Symbol anzeigen, behalten aber die ansichtsspezifische zugängliche Beschriftung. Monatspfeile wählen den ersten Tag des Nachbarmonats, damit Monatsenden keinen Monat überspringen; Jahrespfeile wählen den 1. Januar des Nachbarjahres.

### Lesbare mobile Inhalte

Der Kalenderbereich passt in den verfügbaren Bildschirm. Bedienelemente, Terminlisten, Ganztagszeilen und Zeitraster werden auch bei geringer Bildschirmhöhe gemeinsam gescrollt. Das Symbol zum Hinzufügen neben jedem Datum bietet eine 44px große Touchfläche und eine zugängliche Beschriftung.

Kalenderzeilen in der Seitenleiste bleiben Menüeinträge. Neuer Kalender behält ein 44px-Touchziel und themengerechtes Hover-Feedback.

Die Zeitraumüberschrift geteilter Kalender folgt auch nach responsivem Neuzeichnen dem aktuellen Datum und der gewählten Ansicht.

Ansichtsschaltflächen aktualisieren ihre sichtbare Auswahl und den gedrückten Zustand für jede Datumsdarstellung gemeinsam. Ansichtsschaltflächen halten ihre sichtbaren und gedrückten Auswahlzustände synchron.

### Typisierte Kalendergrenzen

Beim Start verwendet der Kalender die Protokollierungs- und Routenschnittstellen des Hosts. Der Kalenderspeicher reiht Schreibvorgänge in eine Warteschlange ein. Die ICS- und CalDAV-Adapter registrieren ihre HTTP-Routen über den Adapterkontext des Kalender-Gateways.

### Geltungsbereich der Anmeldung

Gemeinsames Verhalten: [Auth](/docs/gateways/auth/technical).

### Anpassbare Terminplanung

Neuer Termin und Ereignis bearbeiten nutzen auf Computern einen breiteren Dialog. Beginn und Ende sowie Status und Wiederholung stehen bei ausreichendem Platz nebeneinander. Titel, Beschreibung, Kalender, Teilnehmer und Erinnerungen behalten die volle Breite. Auf schmalen Bildschirmen folgen die Felder untereinander in Lesereihenfolge. Der Dialog scrollt innerhalb des sichtbaren Bereichs und behält Speichern, Abbrechen und den Schutz ungespeicherter Änderungen. Ganztägig bleibt direkt nach Ende. Datumsprüfung, schreibbare Kalender, verfügbare Besprechungen und offline vorgemerkte Änderungen folgen denselben Verträgen.

Wochenüberschriften brechen innerhalb ihrer Tagesspalten um. Kompakte Beschriftungen richten sich nach der Kalenderbreite, auch neben einer Desktop-Seitenleiste. Ganztags- und Zeitraster im Tagesmodus teilen sich die minimale Zeilenhöhe. Kompakte Termine behalten engere Abstände. Ausstehende Einladungen zeigen diagonale Streifen und reduzierte Deckkraft über dem Hintergrund für Belegt, Frei oder Vorläufig sowie einen gestrichelten Rahmen. Beide Zustände bleiben beim Darüberfahren erhalten.

Die Terminplanung behält ihr Ziel auf einem echten Erstellungsplatz und erklärt das breitere Formular, die kompakte Lesereihenfolge und das Scrollen. Der Terminschritt erklärt gestreifte ausstehende Einladungen. Anleitungs-IDs, sechs Schritte, highlightNext-Werte und Seitenlebensdauer bleiben unverändert. Leere Kalender behalten Datumsnavigation und Erstellungsziele.

Ganztägige Termine verwenden ein exklusives Enddatum und folgen den ausgewählten Kalendertagen über Zeitzonen hinweg. In der Tages- und Wochenansicht stehen sie über dem Stundenraster. Die Vorschauen in der Tages-, Wochen- und Monatsansicht lassen sich für weitere Termine aufklappen. Die Agenda zeigt alle Einträge pro Tag. In der Jahresansicht sind Tage mit ganztägigen Terminen markiert und lassen sich für Details öffnen.

Beim Zeigen auf ein Datum im Raster oder beim Fokussieren öffnet sich eine Kalendervorschau mit den Terminen des Tages. Einzelne Terminkarten zeigen ihren eigenen Eintrag. Ganztägige Termine sind ohne Uhrzeit gekennzeichnet. Escape schließt die Vorschau. Die Wochennummern in der Jahresansicht stehen in einer Zeile.

### Bestätigte Kontolöschung

In `deprovision-user` → `cleanup-dependencies` löst die Komponente `auth:deprovisionOutcome` Version 1 über `system:contracts` auf und ruft `deletedAccount(input, stageResults)` mit den Originalobjekten desselben Aufrufs auf. Nur eine Auth-eigene Bestätigung der dauerhaft ausgeführten Löschung berechtigt dazu, die Kalenderaktivität des Kontos zu entfernen. Kopierte Ergebnisse, Deaktivierungs- oder Archivierungsergebnisse sowie fehlende oder nicht verfügbare Bestätigungen berechtigen nicht zu dieser Bereinigung.

## Sicherheit

Kalenderänderungen brauchen Eigentum oder übertragenes Bearbeitungsrecht. Freigaben prüfen Bereich, Ablauf und Schutz; Erinnerungen nutzen die beim Start registrierte Kategorie.

## Referenz

### Technische Spezifikation

| Seite / Bereich | Anleitung         | Zugriff             |
| --------------- | ----------------- | ------------------- |
| `/calendar`     | Kalenderanleitung | Angemeldeter Nutzer |

Dieses Verhalten beschreibt der [gemeinsame Vertrag](/docs/adapters/social/messages/technical).

Die Datumsnavigation hebt auch ohne Termine die sichtbaren Datumsaktionen hervor. Die Terminplanung zeigt einen echten Erstellungsplatz statt erneut den ganzen Kalender.

Die Schritte für Datum und Terminerstellung verwenden die Bedienelemente der aktiven Kalenderdarstellung. Agenda und Raster beschreibt [Kalender](/docs/gateways/calendar).
