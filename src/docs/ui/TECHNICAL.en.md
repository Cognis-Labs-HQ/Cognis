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

An online-only live page may register its currently mounted content through `ctx.capabilities.get("offline:registerLiveView")(root, { signal, active, view })`. The predicate is true only while its live session is active; the view callback returns the owned content descendant. While disconnected, the host keeps that mount, hides and makes its content inert, and resumes after shared connectivity/session recovery for the same route and identity. It does not make routes available for offline navigation, cache private content, or authorize requests. The owner must continue read-only reconnection checks and respect the server's session expiry.

The SPA router loads declared pages and cancels superseded mounts; direct URLs use the same page entrypoints. Core shell assets are separate from gateway/adapter-owned pages.

The service worker caches public assets, not private API responses or authenticated documents. Mutable public resources may return cached bytes while an on-demand network refresh runs, bounded to once per minute. Content-hashed resources reuse immutable bytes. Worker updates wait for existing controlled tabs to close. Connection recovery offers a guarded refresh.

The browser sets a shared storage quota for the site. The worker keeps up to 128 optional public files of at most 1 MiB each, separately from the boot files and module revisions. It checks available space when possible and pauses writes under pressure. If required permissions cannot be saved, protected offline navigation stays blocked. The next retry checks current consent. Cache cleanup leaves private snapshots and queued changes alone. The worker checks whether each file is still cached at write time so delayed refreshes count toward the same limit.

Private offline snapshots and queued writes belong to their authenticated account/session and owner. Public cached code does not grant offline resource access. Shared banners, loading feedback and popups follow the host lifetime; provider failures are logged through the gateway.

`showToast()` creates the notification and returns its dismiss function without waiting for `toast.css`. Concurrent calls share one load operation. Each attempt times out after five seconds. The loader retries once on error or timeout and removes only the failed `<link>` elements it created. If both attempts fail, the next call starts a new load. The animation callback skips dismissed notifications.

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

Settings and registration share the same transfer tables. `createTransferTables` in `src/ui/reuse/transfer-tables.js` renders each pair and handles Enter and Space transfers, focus restoration and insertion order. Callers provide the catalog, selection, eligibility rules and change callback. The tables use `bindListDropzones` in `src/ui/reuse/dropzones.js` for native dragging, touch and pen input, destination markers and pointer capture. `cancel()` clears a gesture before rerender; `dispose()` or the supplied signal removes its listeners. Cancellation, lost capture, Escape, leaving the page and invalid drops do not submit edits. Eligibility failures release the gesture before propagating; capture release cannot commit after cancellation, owner disposal or row replacement. The Settings language tutorial retains its available/preferred list targets and explains the same drag and Save workflow.

### Message Style Preview

Appearance shows a labeled, fictional conversation below Message Style. Incoming and outgoing samples use the Messages presentation with participant labels and localized dates and times. Switching the style previews the unsaved choice; Save applies it and Discard restores the saved layout. The appearance tutorial includes the preview only while it is available. The sample has no links, profile actions, receipts or real conversation data. If Messages is unavailable, the selector and ordinary preference workflow remain usable. Repeated section renders retain pending choices, and leaving Settings cancels unfinished rendering.

Message Style previews require a ready version 2 presentation provider. If Profile or Messages becomes unavailable, only the sample is hidden; the selector and unsaved choice remain usable. The current choice reappears automatically when its providers recover. The optional preview tutorial step follows the same visible region. Deploy matching Settings, Messages 2.8.1 and Profile 3.0.19 assets together.

### Module Lifecycle Outcomes

Enable and Disable remain busy while the mutation request and any follow-up state check run. A state read establishes the current observed state, not whether this request committed. Leaving Modules does not cancel an already sent mutation, and its old page cannot show late feedback or update a replacement view. Account changes invalidate queued work and late results. A lost response triggers one fresh state read with a five-second deadline, never an automatic mutation retry. If the result remains unknown, Check State replaces lifecycle actions; later reads and SPA visits keep actions locked while the opposite state is observed; actions return only after the requested state is observed. Optional setup guidance and cancelled catalog refreshes cannot turn an acknowledged enable into a rejection. Required configuration cancellation still rolls back once. A lost rollback response is reconciled as disabled only when an authoritative read shows disabled; otherwise its outcome remains unknown.

The marketplace tutorials include Check State only when its enabled control is present, skip ordinary lifecycle actions while their result is unknown, and retain their existing owner and completion IDs. Configuration openings retain their existing popup and tutorial lifetimes. The Modules page is part of the host UI.

A reconciled lifecycle event is marked as observed-state, distinct from an acknowledged-response event. An observed state does not prove that this request committed. The API has no durable operation receipt: unresolved client ownership is retained across SPA mounts, not a full browser reload. After a reload only the current server state is available; the current state cannot establish the terminal outcome of the earlier request.

A module cannot satisfy a dependency while its lifecycle action is pending or its result is unresolved, including disable and setup rollback. Repeated actions and SPA mounts retain this restriction, and queued activations check readiness again when execution begins without repeating an optional-dependency choice. Observed enablement remains separate from completed setup; rejected rollback also leaves setup incomplete. Saving settings can confirm setup but cannot resolve an uncertain mutation. An authoritative expected disabled state permits ordinary explicit enable recovery.

Settings and update/channel actions use the same account-bound pending and outcome checks, including temporary enable/disable and rollback. Every enable and restoration rechecks selected dependencies. Installation restoration is permitted only after definite submission rejection or an acknowledged terminal job result. Lost submission or status responses and missing job receipts remain unknown, with no restore or retry. An installation with a lost result stays blocked for the page session: Check State refreshes the catalog but cannot establish job completion. A full reload discards this local uncertainty without proving completion; durable job receipts and recovery across full reloads are unavailable.

### Popup Action Contracts

Enter and Space activate the focused native control, so choosing Cancel never selects another footer action. The unsaved-changes dialog initially focuses safe Cancel; Discard uses danger styling. Holding Enter does not repeat popup activation. A pending action cannot be submitted again; explicit Close and Cancel remain available, and stale or closing controls cannot invoke callbacks.

Plain Enter in a single-line text, search, email, URL, telephone or password field outside a native form uses the first available footer action declared with `variant: "confirm"`. The current action descriptor supplies this constructive outcome; CSS classes and action IDs do not grant default authority. Callers must classify destructive outcomes as `cancel` and safe dismissal as `neutral`. Native form submission, buttons, links, textareas, editable content, selects, composite widgets, modified keys and IME composition keep their own handling. Disabled, hidden, inert and removed controls are ineligible.

Initial and switched-page footers render native `button type="button"` controls with exactly one shared consequence class. Neutral actions, including Done, retain popup-specific neutral appearance and participate in shared wrapping and touch-target styles. Pages may add or remove a footer, and replacement body actions use the same callback lifecycle. Existing tutorial targets, labels, completion IDs and replay behavior remain unchanged; tutorial Next and Back retain their own keyboard actions. The shared host popup has no independent component version or manifest.

Registered body completion controls may be deliberately hidden and activated programmatically, as in email verification. They never become keyboard defaults and still obey enabled, inert, pending and popup-lifetime checks.

Form-builder dialogs with `includeSubmitButton: false` declare `data-form-submit="external"`. Their fields may use the constructive footer action, whose callback retains validation responsibility. A native submit button or image input associated with that form takes precedence, including controls outside the form element.

### Cancel Before Submission

The shared UI offline client carries a caller’s AbortSignal through registered request stages, pending-queue reads and delivery waits. Cancellation before a network request or durable queue write starts prevents that new action. The outbox checks cancellation again inside its storage lock.

The additive contracts are `deliverOrQueue(ctx, owner, id, payload, send, { signal } = {})` and `outbox.submit(owner, id, payload, { signal } = {})`. Existing callers without a signal and durable replay keep their behavior. A later abort never removes an accepted queue record or undoes a request already sent; a lost acknowledgement may leave an uncertain result and must not invite blind resubmission.

These contracts belong to shared UI assets, not a gateway or adapter package. Ship the updated shared assets with Profile 4.0.1. Profile, Messages, Calendar and Notify email use the shared HTTP client; Study drawing, library, favourites and Flashcards also use the optional delivery helper. Their no-signal calls keep the existing contract. No Calendar runtime behavior is customized.

### Search Selection Contract

Select a result with the pointer or Enter and wait for its action to finish. Each popup permits only one selection callback while pending. While Search’s owner remains active, a thrown error or rejected promise keeps the query, category and multi-selection intact and shows a localized toast. Check the destination before retrying: failed feedback does not prove that an operation was not dispatched. An unavailable result asks you to search again.

`openSearchPopup` and `createSearchBar` accept an optional `signal` and pass a selection context as the callback’s second argument, including `context.signal`. Synchronous callbacks and successful `undefined` returns keep their existing behavior; promises are awaited before successful dismissal. Strict `false` is an additive cancellation result that keeps Search open without an error while its owner remains active. Footer actions use native `click` activation, including keyboard and browser activation; `mousedown` does not invoke the selection callback.

Close, Escape, route or page teardown, provider lifetime ending and account changes invalidate pending UI settlement. Unregistering a result provider invalidates selections it owns. A stale completion cannot close a replacement popup or show late feedback, but cancellation cannot undo an already dispatched operation. Callers must pass their owner signal and honor the callback signal before dispatching work.

Navbar selection propagates `navigateTo` returning `false` before route teardown, preserving Search without an error when navigation is refused. Once `route-will-change` or `pagehide` fires, Search is dismissed as lifecycle cancellation even if the destination later fails to mount. Outcome feedback then belongs to the destination or router, not the dismissed Search popup.

The workspace tutorial explains selection, waiting and safe retry while preserving its targets, completion IDs, Next, Back and replay. Search is shared UI without an independently versioned package or manifest.

### Contextual Help

Use `renderInfoTooltip(localizedText, localizedLabel, optionalId)` beside the existing label or heading. Resolve help text and the button label through the owning XML catalog; keep descriptions as plain text. The shared owner has no independent component version.

Hover or focus the information button to read its help. Help stays open while its button has focus or the pointer is on the button or panel. Entering another help button selects that explanation; leaving it restores another still-active focused or hovered explanation. Escape dismisses help without moving focus or consuming other Escape handlers. The dismissed interaction must end before that button opens help again. Scroll and resize still dismiss the panel.
When keyboard focus switches explanations while the pointer remains on the shared panel, that panel interaction belongs to the newly displayed explanation until a pointer departure or dismissal.

The non-focusable panel uses `role="tooltip"`; the active button adds its panel ID to `aria-describedby` without replacing other descriptions. Removing the button releases its help. A document replacement releases old listeners and observations, and leaving the page clears its active help. The fixed, themed panel retains its placement rules and a transparent pointer bridge across the gap, without delayed callbacks.

### Form Validation

Fields evaluated as invalid expose `aria-invalid="true"`. Their `aria-describedby` includes the existing localized criteria that are currently unmet, alongside any descriptions supplied by the caller. Correcting a field removes only the builder's invalid state and description references. Untouched controls and indeterminate (`null`) criteria do not acquire an invalid ARIA state before evaluation. Existing required, optional and validation-return rules still apply; native constraint validity and tab selection are separate from custom criteria.

Each rendered criterion has a unique ID, including when multiple forms use the same field names. The controller's `detach()` and the attachment's abort signal remove owned event listeners and ARIA state; explicit controller validation remains available. Page and popup owners must end the attachment when their form lifetime ends. No field values are recorded by this presentation behavior.

Caller changes to `aria-invalid`, including removal, are retained across later invalid checks and correction or cleanup. A caller writing the same `true` value is indistinguishable from the builder's existing value. If a custom criterion ends the attachment, the interrupted field or whole-form evaluation still returns its validation result but does not update presentation after cleanup. A deliberate validation call after cleanup starts a new evaluation and can be cleaned up again.

### Tutorial coverage

Follow the requirements shown for a field, correct unmet criteria and retry the owner's action. Registration administration and Security tutorials retain their existing controls, targets, completion IDs and navigation. The Security guide already explains meeting password requirements, confirmation and cancellation. Shared validation adds no new tutorial action or step. The shared UI has no independently versioned package or manifest.

### Settings Email Actions

Set as primary uses constructive styling and Remove uses destructive styling. Both actions share one pending lock across the email list, including same-page redraws. Explicit rejection, an acknowledged change, a queued change and an unconfirmed result have distinct localized toasts. A saved change is not reported as failed when refreshing its list fails. Leaving the page, changing account or removing the provider suppresses stale completion feedback.

Refresh checks the list without repeating a mutation. Accepted and unknown outcomes use the public Notify client's online-only, non-buffered read with `cache: "no-store"`, excluding cached bodies, shared pending reads and outbox projections. A valid list must show the requested removal or primary selection before the action lock clears. Queued outcomes continue to use Notify's normal projected list and are never presented as server-confirmed. Failed, malformed, offline or unchanged recovery reads retain the lock and guidance. If an unknown result remains unresolved, reopen Settings and review the current list before starting a new change. This lock belongs to the current page; reopening does not prove the earlier outcome, and no durable mutation receipt is added.

The existing General tutorial keeps its email-list target, owner and completion ID in populated and empty states, with updated pending, queued and Refresh guidance in all four languages. Verification, resend, Add, password and account-lifecycle action handlers retain their existing behavior. Shared UI assets have no separate package version.

### Administration Control Labels

Security associates the session timeout, validation mode and approval switches with their visible translated headings. The timeout amount keeps the Default Login Session Timeout name; its Unit selector includes that context and its own visible label. Information buttons stay outside the control labels. Security values still follow the existing Save and Discard workflow.

The shared switch styling keeps the native checkbox exposed rather than using `display: none`, with a focus outline on the visible slider. This also applies to Broadcasts, whose existing labels and in-memory drafts remain unchanged. Native checked and disabled states remain authoritative; component-row sizes and protected switches retain their existing rules.

### Popup Opening Lifetime

`onOpen` runs synchronously after the dialog is attached and before its opening animation. If initial construction throws, `openPopup` rejects with that same error after removing the failed dialog and releasing its focus, event handlers, timers, dirty tracker and scroll lease. Failed construction does not request cancellation approval or show a discard confirmation. A close or owner abort that already settled the result remains final. Promise-returning initializers are not awaited.

A live parent dialog or a newer opening retains its own focus and scroll ownership. Image Preview uses this same cleanup when its synchronous setup fails; translation errors remain explicit. Normal opening and closing animations, mandatory dialogs, action callbacks, dirty confirmation and repeated page callbacks retain their existing contracts. Exceptions from later page callbacks are not initial-opening failures.

Existing tutorial targets, owner and completion IDs, Next, Back, Restart and replay remain unchanged. A failed child returns ownership to the accepted live parent tutorial; cleanup never enrolls a failed dialog as a new tutorial target. Shared UI has no independently versioned package or manifest.

### Carousel Activation Lifetime

Horizontal carousels keep selection order, pressed state and selection counts together. Carousels with the same identifier aggregate their selected values, and the Add action can append an item without selecting it. Focus and pointer previews remain owned by the mounted carousel.

Pass the owner's `AbortSignal` to `mountHorizontalCarousels`. `onActivate` may return immediately or resolve a promise with an item's value and label; returning `false` vetoes selection. Synchronous results remain synchronous. Once that signal is aborted, pending activation results cannot change item identity, labels, selection, ARIA state or counters, and cannot notify the retired owner through `onChange`. Retirement inside activation, ordering or change callbacks also stops subsequent widget work, preserving a newer mount on the same retained root. A signal already aborted at mount leaves the root untouched. This does not cancel or roll back work performed inside owner callbacks.

Existing creation tutorials retain their editor content, section and footer targets, completion identifiers and Next, Back and replay progression. Carousel selection adds no separate guide or action. Shared carousel assets have no independent component package version.

### Action Menu Lifetime and Keys

`openHamburgerMenu(button, { items, signal })` returns `Promise<string|null>`. The optional `signal` binds preparation and the open menu to its current page or component. Capture that mount's signal before awaiting the result. A selected enabled item returns its existing action ID; dismissal, cancellation, invoker removal or replacement by a newer opening returns `null`. Empty lists and lists with no enabled actions return `null`. Cancellation also applies while the stylesheet or menu queue is pending. Moving focus away from the opening button or menu cancels the opening, including while stylesheets or queue access are pending. Retained old controls cannot select an action or close a newer menu.

Action menus use `ui:floatingMenus` at priority 50 and wait for higher-priority tutorial reservations to yield. A higher-priority reservation taking over an already open menu dismisses that menu without restoring focus. Pending and open surfaces share lifecycle ownership through `ui:transientSurfaces`; bundled and directly served callers use the same ownership. Users and Modules retain their existing tutorial targets and action handling. This shared UI contract has no independent package version.

Opening focuses the first enabled item. Arrow Down and Arrow Up move through enabled items; Home and End reach the first and last. Escape dismisses and restores focus only to the still-current, connected opening button. Tab dismisses while preserving normal focus traversal. Outside pointer dismissal does not move focus back to the opening button. Disabled actions cannot select. Existing localized labels, escaped HTML values, danger styling and responsive positioning remain supported.

Menus opened by controls inside a popup use the existing `ui:popupFocus` delegated ownership. Menu navigation and Escape operate on the menu without closing its parent popup. Moving focus to another control inside that popup dismisses the menu and preserves the new focus. Opening a nested popup or closing the parent revokes the menu’s ownership. Popup contracts remain unchanged.

### Popup Preparation

An already-aborted `openPopup` returns `null` without acquiring resources. Aborting during stylesheet or locale preparation also returns `null` promptly, without canceling another opening or the shared locale initialization. No failed or canceled opening acquires a modal, focus ownership or scroll lease. Locale failures remain explicit and permit a later initialization attempt.

Popup styles share `ui:popupPreparation` across bundled and directly served callers. Each explicit opening shares one attempt bounded to five seconds, including up to one second for a cached complete sheet or an active cache refresh. Missing, unhealthy, empty, rejected or stalled cache reads fall back to the network within that attempt. Healthy existing links are reused; pending links are observed. Failure removes only owned links, preserves adopted links and excludes failed links from later attempts. Timeout and load failure reject `openPopup`, rather than reporting a dismissal or opening an unstyled blocking dialog. Live waiters receive one localized error toast per failed attempt. Canceled waiters never publish delayed feedback. A later explicit opening retries; there is no automatic retry loop.

`primePopupStylesheet()` still refreshes the complete sheet for offline recovery, coalesces concurrent refreshes and logs failures without rejecting. Refreshes have a five-second bound. Late operations cannot install or replace DOM styles after expiry; Cache Storage writes already submitted to the browser cannot be revoked. Priming failure does not disable future modal recovery. Anchored previews retain their synchronous controller, consume preparation failures, hide a failed preview and retry on later `show`; `hide` and `destroy` fence delayed feedback. Existing runtime-error resource handling recognizes owned stylesheet failures without recursively reporting them.

Tutorial targets, completion IDs, actions, Next, Back, Restart and replay are unchanged. Visible modal focus, nested dialogs, discard confirmation, action handling, timeout and rollback contracts remain unchanged. Shared UI has no independent package version.

The five-second bound applies only to the stylesheet attempt, not total `openPopup` preparation. Strict locale initialization retains its existing lifetime without a new timeout; it can delay localized failure feedback and rejection, but the opening signal still cancels promptly. Healthy anchored previews do not initialize modal locale resources.

### Floating window gestures

`ui:makeFloatingWindow`

Shared behavior: [Floating Controls](/docs/focus-control/technical).

Caller cancellation or provider removal releases a pending image preview without waiting for locale or popup stylesheet preparation. Late preparation cannot reopen the canceled viewer or show its failure feedback. Other callers continue sharing preparation normally.

The public open action rejects with AbortError on cancellation; deliberate Close still completes normally. Replacing a thumbnail under the same live caller signal preserves its original-image snapshot. Without a caller signal, the viewer remains provider-owned; unrelated route changes do not close it. Image URLs stay caller-owned. Existing Library tutorial targets and actions are unchanged; cancellation adds no user step.

### Structured content buttons

Use `renderStructuredContent(groups)` from `src/ui/reuse/structured-content.js` for declarative Settings and Administration contributions. Supply localized text and accessible labels from the owning component.

```js
renderStructuredContent([
    {
        items: [
            {
                type: "button",
                id: "inspect",
                text: inspectLabel,
                variant: "neutral",
            },
        ],
    },
]);
```

The button descriptor maps `variant: 'confirm'` to `btn-confirm` and `variant: 'danger'` to `btn-cancel`. Omitted, `neutral`, and other variant values use `btn-neutral`; unknown values are not rejected. Each button has exactly one consequence class alongside `structured-content__button` and `btn-animated`. Owners explicitly choose creative or destructive variants; labels and IDs never determine consequences.

Native `type="button"`, escaped text and attributes (`id`, `name`, `ariaLabel`, `disabled`, `checked`), groups and dividers are preserved. The renderer returns markup without invoking actions or submitting forms. Event handling and temporary disabled state remain caller-owned; descriptors do not expose loading or arbitrary class APIs. The host must load the existing shared button and structured-content styles. Canonical classes participate in shared wrapping, inherited-font and coarse-pointer sizing rules.

Settings and Administration guides keep their existing targets and progression: this renderer adds no action or tutorial step. Contribution owners remain responsible for their own actions and guides.

### Native layout actions

Shared behavior: [Page Composer](/docs/page-composer/technical).

### Side-menu selection

The `ui:sideMenu` capability exposes `createSideMenu` for grouped selections. Each item renders a native `button type="button"`: selecting an item updates its active state, calls `onSelect` with its ID and scrolls to its optional `targetId`, without submitting an enclosing form. Labels and identifiers are escaped. Genuine navigation links remain owned by their callers.

Pass the owning lifetime’s abort signal to `mount(root, { signal })` and abort it before mounting again. Collapsible groups retain their open state under `storageKeyPrefix`; fixed groups have no toggle. Docs, Changelogs, Flashcards and Library guides retain their existing navigation targets and steps.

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
