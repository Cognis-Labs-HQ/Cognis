# Reliable Calendar and Browser Tests

**Feature Branch:** feature-calendar-loader-linking

## Link Shared Imports Once

Calendar popup tests now load each local module once and link the complete dependency graph before evaluation. A controlled overlapping-import test covers delayed file reads so shared dependencies cannot cause intermittent module-link failures. Calendar runtime behavior is unchanged.

## Wait for Chromium to Start

Browser tests wait for Chromium to finish writing its debugging port. If startup stalls, the launcher tries once more with a fresh profile within the existing time budget. Layout checks still run only once.

## Commits

- [983792a](https://github.com/Cognis-Labs-HQ/Cognis/commit/983792abacfce6de3bda6ec69a6b9b85c8c1e634)
- [4d339be](https://github.com/Cognis-Labs-HQ/Cognis/commit/4d339be40ee44f2cf72f78490d809ca2da2fcac0)
