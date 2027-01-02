# Stabile Composer-Rasterbreite

**Feature Branch:** maintenance-685-grid-width

## Breite des gerahmten Arbeitsbereichs

Die Shell misst das Layout-Ansichtsfenster beim Einhängen und bei Größenänderungen. Eine vorübergehende Dialog-Scrollsperre ändert die Sollbreite nicht. Der gerahmte Arbeitsbereich der obersten Ebene behält seine ansichtsfensterbezogene Breite, sofern die vorhandenen Außenabstände eine klassische Dokumentbildlaufleiste aufnehmen. Bei schmalen Breiten gleicht der vollbreite Arbeitsbereich den tatsächlichen Dokumentbreitenverlust über den vorhandenen horizontalen Innenabstand aus, begrenzt durch null und den Sicherheitsbereich. Die verfügbare Containerbreite begrenzt die Breite weiterhin. Eingebettete Shells behalten das lokale Breitenverhältnis; das Dokument verwendet automatische Bildlaufleisten ohne reservierten Platz. Gespeicherte Haupt- und verschachtelte Rasterprofile und Kartenbreiten bleiben stabil, wenn sich nur der Dokumentüberlauf ändert. Eine tatsächliche Größenänderung des Ansichtsfensters oder des verschachtelten Containers kann ein anderes gespeichertes Profil auswählen.

## Commits

- [44b59e7](https://github.com/Cognis-Labs-HQ/Cognis/commit/44b59e7b7a275b15cc07f5f6f8ac801caaccf477)
- [d7e8c59](https://github.com/Cognis-Labs-HQ/Cognis/commit/d7e8c594628d25bf0993b3248d600a2d9ed375b2)
- [e09a106](https://github.com/Cognis-Labs-HQ/Cognis/commit/e09a106d0fdbfed2892bcc299d7a1511c6564042)
- [98b843a](https://github.com/Cognis-Labs-HQ/Cognis/commit/98b843a0a95bef50b6240262690d78cc6b160889)
