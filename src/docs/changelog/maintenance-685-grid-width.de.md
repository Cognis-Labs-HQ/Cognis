# Stabile Composer-Rasterbreite

**Feature Branch:** maintenance-685-grid-width

## Breite des gerahmten Arbeitsbereichs

Der gerahmte Arbeitsbereich der obersten Ebene behält seine ansichtsfensterbezogene Breite, sofern die vorhandenen Außenabstände eine klassische Dokumentbildlaufleiste aufnehmen. Bei schmalen Breiten gleicht der vollbreite Arbeitsbereich den tatsächlichen Dokumentbreitenverlust über den vorhandenen horizontalen Innenabstand aus, begrenzt durch null und den Sicherheitsbereich. Die verfügbare Containerbreite begrenzt die Breite weiterhin. Eingebettete Shells behalten das lokale Breitenverhältnis; das Dokument verwendet automatische Bildlaufleisten ohne reservierten Platz. Gespeicherte Haupt- und verschachtelte Rasterprofile und Kartenbreiten bleiben stabil, wenn sich nur der Dokumentüberlauf ändert. Eine tatsächliche Größenänderung des Ansichtsfensters oder des verschachtelten Containers kann ein anderes gespeichertes Profil auswählen.
