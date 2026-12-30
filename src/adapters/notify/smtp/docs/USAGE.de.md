# Anwendung

Praktische Abläufe für E-Mail-Zustellung.

## Voraussetzungen

Administratoren benötigen SMTP-Zugang und eine erlaubte Absenderadresse.

## Beispiele

Öffne unter Administration → Benachrichtigungen die SMTP-Einstellungen. Gib Host, Port, Verschlüsselung und Absender an. Lege die **Codelänge** für die E-Mail-Bestätigung und die Zwei-Faktor-Anmeldung per E-Mail fest. Gib einen Testempfänger ein und drücke die Eingabetaste. Der Test verwendet die Formularwerte. Übernimm diese mit **Einstellungen speichern**.

```sh
cognisctl email:list --help
cognisctl email:add --help
cognisctl email:remove --help
cognisctl email:primary --help
cognisctl email:verify:send --help
```

## Erwartete Ergebnisse

Ein erfolgreicher Test bestätigt diese Zustellung; Kontomails beachten weiterhin Bestätigung und Kategorien.

## Fehlerbehebung

Prüfe Testfehler, TLS-Modus, Zugangsdaten und Postfach. Erfolgreiche Verbindung garantiert keine Posteingangszustellung.
