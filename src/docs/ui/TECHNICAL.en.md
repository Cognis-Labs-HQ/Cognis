# Technical Reference

The browser host owns routing, shared presentation, localization and public-asset recovery.

## Interfaces

`uiCtx.capabilities` resolves active browser providers; `bindCapability(id)` defers bounded startup calls until registration. `ui:log` sends diagnostics to [Logging](/docs/gateways/logging/technical). Owners mount page content with an AbortSignal and release registrations on disposal. [Page Composer](/docs/page-composer/technical), [Tutorials](/docs/tutorials/technical) and [component windows](/docs/focus-control/technical) specify their own public UI contracts.

### Shared Form Headings

The shared form builder groups each field heading and its required marker in one text container. Labels can wrap in narrow forms. A nonbreaking space keeps the required marker inline with its label. Native control labels, required attributes, rich label links and tooltip buttons retain their roles. `setFieldRequired` updates the same heading for text, select, textarea, checkbox and radio fields.
The heading prevents a break between its content and marker while the inner label content permits wrapping, including long unbroken words.

## Configuration

Language, theme and font come from account Settings. Shared labels use flat `ui.reuse.*` keys; component catalogs use their owner namespace. The resolver tries the selected language and then English; an absent English key is an error. Visual surfaces use theme tokens. [Profile](/docs/adapters/social/profile/technical) owns account preference persistence.

### Password Form Labels

Cross-component password forms use `ui.reuse.password_requirements` and `ui.reuse.passwords_match` from the host XML catalogs. Auth and Registration consume the same keys in English, German, Indonesian and Japanese.

## Behavior

The SPA router loads declared pages and cancels superseded mounts; direct URLs use the same page entrypoints. Core shell assets are separate from gateway/adapter-owned pages.

The service worker caches public assets, not private API responses or authenticated documents. Mutable public resources may return cached bytes while an on-demand network refresh runs, bounded to once per minute. Content-hashed resources reuse immutable bytes. Worker updates wait for existing controlled tabs to close. Connection recovery offers a guarded refresh.

Private offline snapshots and queued writes belong to their authenticated account/session and owner. Public cached code does not grant offline resource access. Shared banners, loading feedback and popups follow the host lifetime; provider failures are logged through the gateway.

Toast feedback loads its shared stylesheet without delaying notification creation or dismissal. Concurrent notifications share a loading cycle with at most two five-second attempts. A failed cycle permits a later notification to retry. Existing external links are preserved; only failed links created by the toast loader are removed. Dismissal during loading remains final. Page tutorial targets and progression are unchanged.

Implicit submissions from attached forms are handled in place and cannot submit a browser document request. Component submit handlers still receive the event. Internal redirects use the SPA router. Navigation to server-rendered pages checks for unsaved changes and rechecks offline availability when resumed.

`openPopup({ signal })` scopes a popup to its owner. Aborting the signal closes the popup and any discard decision and releases listeners, timers, form tracking and scroll locks. Owner disposal does not ask whether to retain content belonging to an expired page or identity. Concurrent cancel paths share one discard decision.

Page overlays mount at the document body to keep viewport positioning independent of workspace backdrop filters and containing blocks. The drawing pad remains bounded to the visible page and retains its dragged position while scrolling.

### Keyboard Popup Navigation

Every popup has its own accessible heading, including nested unsaved-change confirmations and multi-page dialogs. Tab and Shift+Tab stay inside the active dialog. Keeping a draft returns focus to its editor; closing the last dialog returns focus to its available opening control, or to the page when that control is gone. Empty dialogs keep focus until controls become available. Navigation cancellation releases popup focus ownership without moving focus back onto the old page. Closing animations do not retain keyboard ownership. These shared controls also apply to dialogs opened from guided tutorials.

### Scoped Tutorial Focus

The additive `ui:popupFocus` capability coordinates popup owners through `register(overlay, handlers)`, `delegate(overlay, { signal, surfaces, contains, focus, onRevoke })`, and `restore(overlay, preferred)`. Registration belongs to the popup renderer. A tutorial delegates only the exact active popup accepted by its current step; the delegate supplies its allowed targets and controls, connected same-document surfaces, and focus callback. The required abort signal, removal of a delegated surface, or popup dismissal revokes the delegation. A newer popup keeps exclusive focus, including before its opening animation. Closing or replaying a tutorial restores ordinary popup keyboard handling without reopening a dismissed page. The `openPopup` options remain unchanged.

The required `onRevoke` callback removes delegated event handlers synchronously before focus is returned.

Delegated callbacks are synchronous, and `contains` must return a boolean. A thrown error, invalid predicate value, asynchronous return, or recursive focus attempt revokes the delegation, records safe diagnostic metadata, and restores ordinary popup focus handling. Callback and logging failures cannot interrupt popup dismissal or leave its result pending.

### Language list gestures

Drag a language row, or its handle on a touch screen, into the preferred list at the desired position. Drops on a row insert before or after its midpoint; drops in the remaining table area append. English stays available as a preferred fallback. Changes remain a draft until Save; Discard restores the saved order. Offline mode permits reordering preferred languages but not changing membership.

Settings native dragging and touch/pen handles share `bindListDropzones` in `src/ui/app/settings/dropzones.js`. The Settings controller owns selectors, eligibility and the drop callback; the helper owns destination hit testing, indicators, capture and cancellation. `cancel()` clears a gesture before rerender; `dispose()` or the supplied signal removes its listeners. Cancellation, lost capture, Escape, leaving the page and invalid drops do not submit edits. Eligibility failures release the gesture before propagating; capture release cannot commit after cancellation, owner disposal or row replacement. The Settings language tutorial retains its available/preferred list targets and explains the same drag and Save workflow.

### Message Style Preview

Appearance shows a labeled, fictional conversation below Message Style. Incoming and outgoing samples use the Messages presentation with participant labels and localized dates and times. Switching the style previews the unsaved choice; Save applies it and Discard restores the saved layout. The appearance tutorial includes the preview only while it is available. The sample has no links, profile actions, receipts or real conversation data. If Messages is unavailable, the selector and ordinary preference workflow remain usable. Repeated section renders retain pending choices, and leaving Settings cancels unfinished rendering.

Message Style previews require a ready version 2 presentation provider. If Profile or Messages becomes unavailable, only the sample is hidden; the selector and unsaved choice remain usable. The current choice reappears automatically when its providers recover. The optional preview tutorial step follows the same visible region. Deploy matching Settings, Messages 2.8.1 and Profile 3.0.19 assets together.

## Security

Owners validate permissions before data reads and mutations; hidden navigation is only presentation. Do not put account payloads, credentials or private HTML into public cache APIs. Rich text must pass the appropriate renderer.

## Reference

- [src/ui/reuse/ui-ctx.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/ui-ctx.js)
- [src/ui/reuse/app-router.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/app-router.js)
- [src/ui/reuse/i18n.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/i18n.js)
- [src/ui/public/sw.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/public/sw.js)
- [src/ui/reuse/form-builder.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/form-builder.js)
- [src/ui/reuse/popup.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/popup.js)
- [src/ui/reuse/page-overlay.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/page-overlay.js)
