# Technische Referenz

Öffentliche Schnittstellen und Betriebsregeln von Öffentliche Freigabelinks.

## Schnittstellen

createShareAdapter liefert Methode link, öffentliche Seite und Dialog. prepare leert Empfänger; Token und Rechte gehören Share.

## Konfiguration

Freigaben enthalten accessControls, Ablauf und optionales Passwort. allowedPermissions begrenzt den Dialog; externe Zustellkonten werden nicht eingerichtet.

## Verhalten

Lassen Sie den Freigabedialog geöffnet, während SMTP die Zustellung erneut versucht. Anschließend bleiben nur Adressen mit fehlgeschlagener Zustellung für einen weiteren Versuch im Dialog. Das Schließen beendet die Abfragen. Bereits eingereichte Nachrichten werden weiter zugestellt.

Geht die Antwort beim Versand einer Freigabe verloren, rufen Sie das Ergebnis im selben Dialog erneut ab. Nach Ablauf der Frist leert der Dialog die Empfängerliste. Prüfen Sie vor dem erneuten Versand, wer den Link erhalten hat.

Popup-Styles lösen Bildressourcen relativ zum Stylesheet innerhalb des veröffentlichten statischen Adapterverzeichnisses auf. Das E-Mail-Symbol bleibt Eigentum dieses Adapters und wird von ihm ausgeliefert.

### Adapter für Linkfreigaben

Der Adapter deklariert das Link-Popup samt Fähigkeiten über `navbarPlugins`. Das Gateway lädt die deklarierten Beiträge und deaktiviert sie mit ihrem Adapter.

### Verwendungsbeispiele

Erstellt öffentliche, ablaufende Links über das Share-Gateway. Der Adapter verwaltet die linkspezifische Eingabeaufbereitung und die Link-Seite im Gateway-Popup.

## Sicherheit

Linkbesitzer erhalten nur den erlaubten Inhaltsbereich. Ablauf, Passwort und Widerruf werden beim Zugriff geprüft; Aufrufergrenzen beschränken wählbare Rechte.

## Referenz

### Technische Spezifikation

Der Adapter validiert methodenspezifische Empfänger- oder Token-Eingaben, übergibt die Orchestrierung freigegebener Ressourcen an das Share-Gateway und bleibt nur aktiv, solange das zuständige Gateway und der Adapterlebenszyklus aktiviert sind.

Aufrufer können im Freigabedialog `allowedPermissions: ["read"]` festlegen, um nur implementierte Berechtigungen anzubieten. Benutzerauswahl und Änderungen berücksichtigen diese Liste. Die Ressource muss dieselben Berechtigungen im Autorisierungsablauf durchsetzen.
