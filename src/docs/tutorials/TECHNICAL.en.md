# Technical Reference

The tutorial host discovers page-bound guides, resolves owned targets and persists completion for the authenticated account.

## Interfaces

Components resolve `ui:tutorials` from browser ctx. The host installs it through installTutorials; registration and session actions execute named `ui:tutorial:*` flows. Page Composer contributes page-bound guides rather than components importing tutorial internals.

## Configuration

Guides declare stable owner/guide/step identities, localized strings, page matching, visible targets and explicit highlightNext. Optional branches use targetAvailable and signals scoped to the opening action; language guides require enrollment.

## Behavior

An open popover stops ancestor clipping for tutorial targets. Viewport limits and scroll containers within the popover still apply.

Page discovery waits for account completion state and skips completed guides. Header replay starts a new session without clearing completion. Back and Restart retain the session example; cancelled openings and unmounted pages dispose pending targets. Completion is acknowledged only after persistence succeeds.

A step declaring a `popup` selector permits the matching active dialog to retain focus while the target is still loading. Once the target resolves, the step delegates focus within that dialog. An unrelated dialog cancels the presentation and does not inherit its focus ownership.

## Security

Guide visibility and step conditions respect account roles and current resource access. A failed completion read is an error, not permission to replay automatically; private progress is stored per authenticated account.

## Reference

- [src/ui/reuse/tutorials/index.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/tutorials/index.js)
- [src/ui/reuse/tutorials/runtime.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/tutorials/runtime.js)
- [W3C modal-dialog keyboard interaction](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)
