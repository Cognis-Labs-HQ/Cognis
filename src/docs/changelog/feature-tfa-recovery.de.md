# Wiederherstellung der TFA-Anmeldung

**Feature-Zweig:** feature-tfa-recovery

## Wiederherstellungs- und Admin-Codes

Anmeldeabfragen bieten unverbrauchte Wiederherstellungscodes und gültige einmalige Admin-Codes bei erforderlicher TFA an. Der optionale Adapter stellt an die Kontoinstanz gebundene, einmalige 24-Stunden-Codes aus. Ein bestätigter Transportfehler des einzigen Faktors darf nur ohne Ersatzmethode eine gebundene primär authentifizierte Anmeldung abschließen; ungültige Prüfung, Abbruch, veraltete Vorgänge und fehlende Richtlinien bleiben gesperrt.

## Commits

- [cde5ac4](https://github.com/Cognis-Labs-HQ/Cognis/commit/cde5ac4c306db1e375401eb11a7b7e4723abb503)
- [71cc113](https://github.com/Cognis-Labs-HQ/Cognis/commit/71cc113d546d6dc45a00c0688b0213404e2109f7)
