# Module Channel Recovery

**Feature Branch:** feature-deleted-module-channel

## Keep Catalog Content Consistent

Catalog refresh pins manifests and assets to one commit, so deleting a merged branch cannot separate a module from its translations. Channel listings must provide complete 40- or 64-character hexadecimal commit IDs; abbreviated IDs are rejected before catalog content is read.

## Recover Deleted Selections

Deleted channels resolve to the current default branch while valid choices and installed provenance are preserved. Incomplete or malformed provider reads retain the previous complete catalog for retry. Private repository access failures remain visible when branch, release or manifest reads are denied; cached content and the saved channel remain intact.

## Keep available updates visible

Catalog refresh follows GitHub pagination and reuses verified versions for unchanged commits. A failed refresh keeps the latest saved updates.

## Keep popups styled

Popups can use a fresh stylesheet even when the browser cannot save it. Incomplete responses leave the previous styles intact.

## Commits

- [1218f77](https://github.com/Cognis-Labs-HQ/Cognis/commit/1218f77880f555ba45174a29d375c3bee5825622)
- [d43df50](https://github.com/Cognis-Labs-HQ/Cognis/commit/d43df50371d28231e72fcdfa41ba26b6c4b3fedf)
- [a9b746c](https://github.com/Cognis-Labs-HQ/Cognis/commit/a9b746c2ce4a6d0d28ab9ce6a603d333d8d7a528)
- [83719cd](https://github.com/Cognis-Labs-HQ/Cognis/commit/83719cdff9d3e598d4a7f2069140ac43e71b4429)
- [b8c721a](https://github.com/Cognis-Labs-HQ/Cognis/commit/b8c721a134f27bd53fa43cd45cf375fba5b9c59e)
