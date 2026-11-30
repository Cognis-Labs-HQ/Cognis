# Abgesicherte Anmeldungen

**Feature-Zweig:** feature-auth-session-assurance

## Sitzungsabschluss verzögern

Vollständige Authentifizierung vor Profilaktivierung und gewöhnlicher Tokenausstellung verlangen. Bei Lebenszyklus- oder TFA-Prüffehlern sicher ablehnen, ausdrückliche administrative Deaktivierung beibehalten und Wiederherstellungscodes bei Anbieterausfällen verfügbar halten.

## Abschlussgrenzen prüfen

Gestufte Eigentümerverträge, atomaren Verbrauch von Anmeldeversuchen, Schutz vor gleichzeitiger Einrichtung, übersetzte Fehler und komponenteneigene Offline-Regressionstests ergänzen. Primäre Anmeldeerweiterungen laufen vor der Prüfung; abgeschlossene Anmeldungen verwenden jetzt `auth:login`.

## Initialisierungsfehler erhalten

Core 0.6.4 erfasst Bootstrap-Fehler gefundener Gateways getrennt von ausführbaren Registrierungen. Auth unterscheidet echte optionale Abwesenheit und bewusste Deaktivierung von fehlgeschlagener Initialisierung. Auth 2.2.5 und TFA 1.3.7 verwenden abschließende Fähigkeiten nach allen erweiterbaren Richtlinienprüfungen, mit operationsbezogenem Tokenwiderruf und dokumentierten nichttransaktionalen Lebenszyklusgrenzen.

## Katalog bei Übersetzungsfehlern anzeigen

Für eine fehlende erforderliche Modulübersetzung und ein nicht verfügbares Sprachpaket gibt es unterschiedliche lokalisierte Fehlermeldungen. Der betroffene Eintrag behält seine Modul-ID und Bedienelemente. Filterbezeichnungen stammen aus erfolgreich lokalisierten Modulen. Beim Aktualisieren des Katalogs wird die Darstellung erneut geladen.

## Anmeldung vor Ausgabe der TFA-Abfrage autorisieren

Auth 2.2.15 berücksichtigt eine endgültige Ablehnung nach der TFA-Prüfung und verwirft den ausstehenden Anmeldeversuch oder das Einrichtungstoken. Externe Module registrieren statische Dateien mit `ctx.registerStaticDirectory`.

## TFA-Richtlinien vor Erstellung der Abfrage anwenden

TFA 1.3.15 gibt endgültigen Richtlinienablehnungen Vorrang vor ausstehenden Abfragen und erstellt Anmeldeversuche oder Einrichtungstokens erst nach Abschluss der Prüfungshooks.

## Commits

- [16c520f](https://github.com/Cognis-Labs-HQ/Cognis/commit/16c520fe40b0feebf51fe58f0f3ae080dd44a428)
- [32aa5b9](https://github.com/Cognis-Labs-HQ/Cognis/commit/32aa5b9d708571c0df436924b1ebe45ee8ec690e)
