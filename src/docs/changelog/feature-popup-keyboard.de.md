# Dialoge per Tastatur

**Feature-Zweig:** feature-popup-keyboard

## Tastaturnavigation in Dialogen

Jeder Dialog hat eine eigene zugängliche Überschrift, auch verschachtelte Rückfragen zu ungespeicherten Änderungen und mehrseitige Dialoge. Tab und Umschalt+Tab bleiben im aktiven Dialog. Beim Behalten eines Entwurfs kehrt der Fokus zum Editor zurück; beim Schließen des letzten Dialogs zur verfügbaren öffnenden Schaltfläche oder zur Seite, wenn diese fehlt. Leere Dialoge halten den Fokus, bis Bedienelemente verfügbar werden. Ein Abbruch beim Seitenwechsel gibt den Fokus frei, ohne ihn auf die alte Seite zurückzusetzen. Schließanimationen behalten keine Tastatursteuerung. Diese gemeinsamen Bedienelemente gelten auch für Dialoge aus geführten Tutorials.

Wenn du über einem Dialog mit Strg+F oder Cmd+F die globale Suche öffnest, erhält sie den Tastaturfokus. Mit Escape schließt du die Suche und kehrst zum vorherigen Steuerelement zurück.

## Fokus für Tutorial-Schritte

Die ergänzende Fähigkeit `ui:popupFocus` koordiniert Dialoge über `register(overlay, handlers)`, `delegate(overlay, { signal, surfaces, contains, focus, onRevoke })` und `restore(overlay, preferred)`. Die Registrierung gehört zum Dialogrenderer. Ein Tutorial delegiert nur den aktiven Dialog, den sein aktueller Schritt ausdrücklich akzeptiert. Es liefert zulässige Ziele und Bedienelemente, verbundene Oberflächen desselben Dokuments sowie eine Fokusfunktion. Das erforderliche Abbruchsignal, das Entfernen einer Oberfläche oder das Schließen des Dialogs beendet die Delegation. Ein neuerer Dialog behält den exklusiven Fokus, auch vor seiner Einblendanimation. Beim Beenden oder Wiederholen eines Tutorials gilt wieder die normale Tastatursteuerung, ohne eine verworfene Seite erneut zu öffnen. Die Optionen von `openPopup` bleiben unverändert.

Die erforderliche Funktion `onRevoke` entfernt delegierte Ereignisbehandler synchron, bevor der Fokus zurückgegeben wird. Ein Tutorial lässt den vorgesehenen Dialog beim Öffnen den Fokus übernehmen. Schließt eine geführte Aktion den Dialog, geht das Tutorial zum nächsten Schritt weiter, sofern der aktuelle Schritt nicht abgebrochen wurde.

Delegierte Funktionen arbeiten synchron; `contains` muss einen booleschen Wert zurückgeben. Ausnahmen, ungültige Rückgabewerte, asynchrone Ergebnisse oder rekursive Fokusversuche beenden die Delegation, protokollieren sichere Diagnosemetadaten und stellen die normale Fokussteuerung wieder her. Fehler in Funktionen oder Protokollierung dürfen das Schließen eines Dialogs nicht unterbrechen oder dessen Ergebnis offenlassen.

## Commits

- [4fff1ed](https://github.com/Cognis-Labs-HQ/Cognis/commit/4fff1ed5620f6cd3ca53799bbd0115032a1901b0)
- [be84854](https://github.com/Cognis-Labs-HQ/Cognis/commit/be848544b9653d6f7ccf80cee57a2b151a5eb1ed)
- [6af1b17](https://github.com/Cognis-Labs-HQ/Cognis/commit/6af1b1794f5a2bd89468926ade8a8926252d01c6)
- [56a7662](https://github.com/Cognis-Labs-HQ/Cognis/commit/56a766206422bc064fa1a186b051c8888ae3b357)
