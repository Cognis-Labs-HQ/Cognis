# Gewählte Lernsprache Öffnen

**Feature-Zweig:** feature-study-selected-entry

## Direkter Explore-Einstieg

Beim Öffnen von `/study` oder `/study/` erscheint direkt Explore für die ausgewählte verfügbare Sprache. Die aktive Sprachschaltfläche zeigt die auf der Seite geladene Sprache an. Study speichert sie im Browser-Cookie `cognis_study_language` unter `/study`. Beide Einstiegs-URLs verwenden die gespeicherte Sprache, wenn ihr Anbieter verfügbar ist, auch ohne Lernanmeldung. Bei einem fehlenden oder ungültigen Cookie oder einem nicht verfügbaren Anbieter wird die erste verfügbare angemeldete Sprache geöffnet. Ohne gültige Auswahl oder Anmeldung öffnet sich online die Sprachauswahl. Ein fehlender Katalog oder Explore-Anbieter führt zur bestehenden Nicht-verfügbar-Seite. Fehlende Offline-Metadaten zeigen die leere Study-Seite im Page Composer.

## Navigation Und Leitfäden

Der Ablauf `study:navigation:enter` enthält die Stufen `resolve` und `navigate`. Er verwendet das gemeinsame Study-Navigationsmodell und Anbieterschemata und ruft anschließend `ui:navigate` mit ersetztem Verlaufseintrag und aufgelöster Sprache auf. Direkte Links zu Inhalten, Kartensätzen, Library und anderen Study-Seiten bleiben erhalten. Ausstehende Auflösungen werden beim Seitenwechsel, Abbruch oder Entfernen des Anbieters verworfen; Änderungen an Anmeldung oder Anbietern lösen eine neue Auflösung aus. Zugriffsverweigerungen werden weitergegeben, Navigationsabbrüche respektiert und während des Wartens erscheint kein Sprachverzeichnis.

Das frühere, ausschließlich zum Sprachverzeichnis gehörende Anleitungsziel `modules` entfällt. Externe Leitfäden müssen die aktuelle Navigation oder eigene Inhalte statt des entfernten Verzeichnisses verwenden.

## Commits

- [cc25a65](https://github.com/Cognis-Labs-HQ/Cognis/commit/cc25a6568920324c31a1812c02e3790c7d12e791)
- [2de2715](https://github.com/Cognis-Labs-HQ/Cognis/commit/2de2715bf0f046d950eed9f294e3dfd6f815f043)
- [bf407ef](https://github.com/Cognis-Labs-HQ/Cognis/commit/bf407ef2b0a68e6bdaa05c3e8ace44f544cb0488)
- [aea21af](https://github.com/Cognis-Labs-HQ/Cognis/commit/aea21af67ac61ff988b27fd636091a77a5998c5c)
- [5d3175b](https://github.com/Cognis-Labs-HQ/Cognis/commit/5d3175bcd4e9000853c361b1386182e699a37315)
- [4b53634](https://github.com/Cognis-Labs-HQ/Cognis/commit/4b53634921bb84725f3cfc4aefa40cadc7d441dc)
- [e6cc723](https://github.com/Cognis-Labs-HQ/Cognis/commit/e6cc723681e816fe2b769418740fd607e36becec)
- [f414fbb](https://github.com/Cognis-Labs-HQ/Cognis/commit/f414fbbe1b8c6097ca9c0958afb86c4a2b881af1)
- [045bd72](https://github.com/Cognis-Labs-HQ/Cognis/commit/045bd7224d4312fd0ed7696cc45ea4c39142b9db)
