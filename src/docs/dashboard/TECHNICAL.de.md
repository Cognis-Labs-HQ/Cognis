# Dashboard

Die Digitaluhr mit Datum bleibt im Dashboard aktiv.

## Schnittstellen

Das Dashboard wird unter `/dashboard` eingebunden und zeigt seine Karten über Page Composer an.

## Konfiguration

Page Composer speichert die Anordnung unter `dashboard-layout`. Die Standardanordnung gilt für Konten ohne gespeichertes Layout.

## Verhalten

Jede sichtbare Uhr wird einmal pro Sekunde mit Ihrer aktuellen Zeitzone und Zeitformat-Einstellung aktualisiert. Beim Umordnen der Karten oder Ändern der Bildschirmgröße bleibt pro Anzeige genau eine Uhr aktiv. Das Ausblenden einer Uhr oder Verlassen des Dashboards beendet ihre Aktualisierungen; beim erneuten Anzeigen startet sie wieder. Wenn der Browserverlauf das Dashboard wiederherstellt, aktualisieren sich sichtbare Uhren mit der wiederhergestellten Seite.

## Sicherheit

Die Anordnung wird für das angemeldete Konto gespeichert. Die Berechtigungen der zuständigen Komponente bestimmen den Zugriff auf ihre Widgets.

## Referenz

[Dashboard](/dashboard) · [Page Composer](/docs/page-composer)
