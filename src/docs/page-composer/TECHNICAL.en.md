# Technical Reference

Page Composer manages element layout, responsive presentation, owned DOM lifetime and optional layout/draft persistence.

## Interfaces

The browser capability `ui:pageComposer:targetUrl` accepts `{ path, sectionId, targetIds }`. Supply a local path and a section ID or an ordered list of target IDs. Invalid input returns `null`. Pass the URL to `ui:navigate` to open the section, expand enclosing details and scroll to the last target. IDs match `data-composer-target`, `data-collapsible-section`, `data-composer-element` or a DOM ID.

createPageComposer(root, options) creates the page lifecycle. Elements supply content and owned render callbacks; init mounts the shared shell and refresh updates descriptors while preserving registered lifetimes.

Composer-owned editor helpers expose the following contracts. Their source headers include call examples; pages normally consume them through `createPageComposer`.

| Helper                                                                                                                              | Contract                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| [`createLayoutSaveHandler`](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/page-composer/layout-save.js)           | Creates a coalesced staged save handler; see the persistence contract below.                                |
| [`stageLayoutReset`](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/page-composer/layout-save.js)                  | Stages default placements and visibility without saving or changing the Discard snapshot.                   |
| [`commitLayoutEdit`](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/page-composer/layout-save.js)                  | Commits live editor state with guarded interaction and retryable failure.                                   |
| [`bindComposerPointerDrag`](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/page-composer/pointer-drag.js)          | Owns pointer capture, edge scrolling, drop/cancel callbacks and gesture cleanup.                            |
| [`RESIZE_EDGES / resizePlacement`](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/page-composer/resize-model.js)   | Describes eight edges/corners and computes snapped, bounded geometry without collision checks.              |
| [`resolveResizeAvailability`](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/page-composer/resize-availability.js) | Returns a legal-direction CSS cursor or `null` for each edge/corner.                                        |
| [`appendResizeControls`](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/page-composer/resize-controls.js)          | Binds owner-supplied geometry and collision checks to resize previews and placement updates; does not save. |
| [`findGridSwap / applyGridSwap`](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/page-composer/swap-model.js)       | Finds an admissible exchange target and atomically commits both positions after live validation.            |

## Configuration

createPageComposer accepts elements, pageManifest, i18n, signal and layout options. Viewport-filling elements opt in to the documented responsive layout contract; persisted layout preferences use the page preferenceKey.

## Behavior

### Overview

`createPageComposer` is the layout orchestration utility used by all Cognis pages. Individual page modules declare _what_ to render — a list of named content blocks called elements — and the composer handles how those blocks are arranged, persisted, navigated, and re-rendered. This separation means that adding a new widget to a page does not require writing any grid, drag-and-drop, or persistence code.

Pages that enable customisation present their elements in a free-form resizable and draggable grid. Users can move and resize widgets; their arrangement is saved to the preferences API and restored on next visit. Pages that disable customisation render elements in a fixed order using the same element declaration format, so the calling code is identical either way.

The composer also handles sub-page navigation (one element visible at a time, deep-linkable via URL hash), nested sub-composers for complex sections, persistent toolbar slots, and floating menu overlays. All of these are opt-in through the options object passed to `createPageComposer`.

Use the public `createPageComposer` entry point. The low-level `createEditorPanelHandlers` helper requires the composer-owned `state.editSession`.

### Responsibilities

- Render a set of named elements into a parent DOM node.
- Manage a free-form 90 px grid when `allowCustomization: true`.
- Persist and restore element placement and visibility via the preferences API.
- Drive sub-page navigation when `subPageNavigation: true`.
- Mount nested sub-composers for elements with `subComposerOptions`.
- Provide persistent toolbar and floating menu slots.
- Call `onRender` after every content render so pages can bind events.
- Expose `refresh(elements)` for in-place element definition swaps.

Not responsible for: fetching data, managing authentication, or rendering application chrome outside the composer's parent node.

### Elements

An element is a named content block declared as a plain object:

```js
{
  id: 'my-widget',
  label: i18n.translate('ui.reuse.settings'),
  render: () => renderSettingsContent(),
  gridSize: { default: [4, 3], min: [2, 2] },
  pinned: false,
}
```

| Field                | Required | Description                                                                                                               |
| -------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------- |
| `id`                 | Yes      | Unique string identifier; also used as the DOM `id`                                                                       |
| `label`              | Yes      | Human-readable label shown in the editing panel                                                                           |
| `render`             | Yes      | Function returning an HTML string for the element's content                                                               |
| `gridSize`           | No       | `{ default: [w,h], min: [w,h], max?: [w,h] \| 'full' \| 'half' \| ['half'\|number, 'half'\|number] }` in 90 px grid units |
| `pinned`             | No       | When `true`, the element cannot be removed by the user                                                                    |
| `subComposerOptions` | No       | Mounts a nested composer inside this element                                                                              |

### Grid layout

Saved profiles for the current grid retain explicit widths, heights and gaps rather than redistributing spare row width. Main and nested renderers share fractional grid metrics; nested saved grids retain their editor track spacing. Composer documents and content panels reserve scrollbar space so finishing an edit does not select a different column profile. `snapDragPlacement` moves only the dragged candidate upward until the next occupied row or the origin; it never jumps across another card. Yellow previews show that destination and pointer release commits it before Done. Done writes the visible layout without a final packing pass. `resizeLimitAxes` reports horizontal and vertical limit crossings before clamping, including mixed corner gestures; orange feedback leaves each axis within its own bounds.

Mouse, touch and keyboard exchanges share `previewGridSwap`, `findGridSwap` and `applyGridSwap` from `swap-model.js`. Horizontal exchanges preserve the pair’s outer left/right edges and the intervening gap while keeping each element’s width and height. Adjacent equal-height elements can exchange even when their widths differ. Different heights are allowed only when both complete resulting rectangles clear all other visible elements, including tiles above or below either destination, and each other. Vertically stacked exchanges retain their destination origins. Rectangle intersection checks scale with placement count instead of occupied grid area. Commit rechecks live placement, visibility and grid bounds before atomically changing either position; previews never mutate layout. The shared dropzone line uses the theme’s green accent for a legal exchange and red danger colour for a blocked one. `previewGridSwap` takes the same arguments and returns `{ target, valid }` for feedback, including blocked or ambiguous hovered targets, or `null` outside any tile.

Both helpers receive current state through `gridColumns`, `layout.placements` and `layout.hidden`. `findGridSwap(state, col, row, w, h, sourceId)` returns the current target placement or `null`; `applyGridSwap(state, sourceId, targetId)` returns a boolean and changes neither position when rejected. Keyboard binders inject both `findSwapCandidate` and `commitSwap`; Composer supplies these operations from the shared swap model.

Element defaults and minimum widths must include room for card padding and their content. Dashboard branding uses at least three grid columns; account details use a two-row default, and welcome/last-login cards retain at least three columns. When current width bounds cannot fit a saved row, Composer repacks it within those bounds without overwriting the stored profile. Main and nested views use the same rule. Normalized rows must keep every card within the declared grid columns; rows that fail this validation are repacked.

Main and nested editors share eight-direction resizing through `resize-model.js` and `resize-controls.js`. Left and top handles adjust the origin while preserving the opposite edge. Pointer deltas snap to grid increments; size limits, grid boundaries and collision checks apply to every direction. Touch targets remain 44px, with removal controls inset to leave corner handles accessible.

Editable grid rows have a 90 px base height; columns share the available content width, with 8 px gaps between tracks. `gridSize.max: 'full'` spans the element across all available columns. `gridSize.max: 'half'` spans the element across half the available columns. Mixed forms like `['half', n]` (half-width, numeric max height) are also supported.

`gridSize.max: 'fill'` (or `['fill', height]`) uses the remaining row width when initially placed; it does not require a full-width row. Width validation and repacking use the declared minimum and available grid width. A valid saved remainder width survives viewing, editing, Done and reloading. Shift plus Left/Right resizes fill elements within the same minimum, grid and collision bounds as pointer resizing. `max: 'full'` still requires every column.

Array declarations support `['full', 'fill']` for full width and filling the available height, or `['full', n]` for full width with a numeric height limit. Both main and nested composers honor these dimensions on narrow and wide grids. During edge scrolling, provisional row minimums are applied before grid height is written; the grid and preview grow together without an intermediate smaller extent. After growth, nested drag previews remeasure their container because an ancestor may have lost its previous scroll offset.

In edit mode, hover effects, overflow scrolling, and animations inside each element are suppressed so the cell interior can be dragged without activating embedded controls. Resize handles and removal controls retain their own interactions. A coloured axis line highlights a valid exchange before the pointer is released.

Edit mode uses fixed row tracks and the same gap-aware pixel geometry for cards, drag previews and resize handles, including half-grid placements. The scrolling content reserves its scrollbar gutter before measurement; pointer coordinates exclude the shared content inset. Elements panels size to their contents within the viewport, and their measured width controls initial placement and subsequent clamping. The height limit is applied before measuring width so internal scrollbars are included in horizontal positioning.

Pointer capture preserves the grabbed point through scrolling rather than centering a card under the pointer. Main and nested editors share pointer identity checks, edge scrolling, cancellation and capture cleanup. Pointer cancellation or unmounting discards provisional movement and grid growth. Touch resize and remove controls provide 44px targets; minimizing Elements hides its body and actions until expanded. Edit mode remains active until saving succeeds, so responsive redraws cannot restore an older layout during a pending write.

Resize handles appear only when the element has a legal size change within its limits and the occupied grid. Shrinking remains available beside other elements. Cursors distinguish expansion, shrinking and mixed-axis corner moves; attempts that overlap another tile show `not-allowed`. Element removal uses the shared `btn-cancel` appearance.

### Sub-page navigation

When `subPageNavigation: true`, only one element is visible at a time. Toolbar buttons with `[data-composer-scroll]` act as section selectors. The active section is stored in the URL hash for deep-links.

### Sub-composers

Setting `subComposerOptions` on an element mounts a nested composer inside that element's section:

```js
{
  id: 'appearance',
  subComposerOptions: {
    heading: 'Appearance',
    elements: [...],
    onRender: () => bindAppearanceControls(),
    columns: 2,
  },
}
```

Pass `columns: 2` to render the sub-composer grid with two equal-width columns.

### Toolbar

The `toolbar` array declares panels in the page header. Each item provides a `render()` function injected once during `init()`. Toolbar DOM is persistent — attach event listeners after `await composer.init()`, not in `onRender`.

### Floating menu

The `floatingMenu` array renders entries inside a `.floating-toolbar` overlay. Each entry is wrapped in a named DOM slot (`data-floating-slot`). Access a slot via `composer.getFloatingSlot(id)` — never query `.floating-toolbar` directly.

```js
const slot = composer.getFloatingSlot("save-bar");
slot.hidden = false;
```

### `onRender` callback

`onRender` is called after every content render, including the initial render during `init()` and subsequent re-renders driven by `ResizeObserver`. Use it to bind events to content elements that are recreated on each render. Do not attach listeners to toolbar or floating-menu DOM in `onRender` — those nodes are persistent and must be wired once after `init()`.

### DOM parking

DOM parking is disabled by default. Set `enableDomParking: true` on the page composer only when media DOM must survive composer re-renders. When enabled, cards containing iframes or other media are parked and restored as intact DOM; this is intended for stateful embeds such as Jitsi Meet. Ordinary pages should rely on fresh rendering and transient form-state restoration so updated content is not hidden by a stale parked tree. `refresh(elements)` updates element definitions and placement while retaining existing card DOM. Use `refreshElements(ids)` to regenerate changed content through Composer; layout-only updates retain controls and drafts.

### Persistence

Layout writes run through `ui:pageComposer:saveLayout` with `validate`, `persist` and `notify` stages. Concurrent saves for the same preference key share one immutable request snapshot. Done and the layout shortcut show localized success or error toasts. Reset only stages default placements and visibility; it does not write preferences, emit save feedback or change the discard snapshot. HTTP errors and missing sessions cannot report success. While saving, editing controls are inert; a failed write restores the pending layout and keeps editing active for retry. Page cancellation aborts persistence and suppresses late feedback. Diagnostics use `ui:log`.

`createLayoutSaveHandler({ctx, save, notify, i18n, signal})` returns `update(key, profiles, columns, layout)`. The injected `save(key, profiles, columns, layout, signal)` must resolve with updated profiles and reject failed writes. `update` resolves to those profiles or `null` for persistence failure/page cancellation; flow and translation errors reject. Its ctx must support flow registration/execution and capabilities. `notify` uses the shared toast signature; `i18n.translate` supplies the success/error keys.

`stageLayoutReset({state, initialize, render})` replaces the editable draft with initialized defaults, leaves `layoutSnapshot` and saved profiles untouched, and keeps editing active. It returns false while saving, outside editing or after page cancellation. `commitLayoutEdit({state, save, finish?, render})` commits the current draft with interaction disabled. `save()` returns a boolean and updates owner profiles on success. Failure retains the draft, including a staged reset, so the user may retry Done or Discard back to the pre-edit layout. Success advances `layoutSnapshot` and calls `finish` when supplied. Optional `container` or `contentGrid`, `elementsPanel` and `signal` control interaction and page lifetime. Unexpected callback errors propagate after interaction is restored.

Layouts use `PUT /api/v1/social/users/:accountId/preferences/:preferenceKey` with body `{ layout: profiles }`. `profiles.layoutsByGrid` maps `cols-<count>` keys to `{ placements: [{id, col, row, w, h}], hidden: [] }` layouts. The corresponding GET returns the serialized profiles in `data.layoutJson`. Saving requires the current account and access token.

Form drafts are also persisted in `localStorage` per user, page path, and composer preference key. This keeps typed inputs when the page reloads or when a responsive re-render rebuilds the element cards. Persistent form draft storage is opt-in: only fields whose closest ancestor carries `data-composer-include-form-memory="true"` are written to localStorage. Fields without an opted-in ancestor are still captured in the transient in-memory snapshot so they survive responsive re-renders within the same session, but they are never written to persistent storage. Sensitive fields (`password`, `file`, `hidden`, and identifiers containing `password`/`secret`/`token`) are always excluded from persistent draft storage regardless of opt-in status.

Cards with larger forms (6 or more persistable fields) include a **Reset Draft** button. This button clears the persisted draft for that card and resets the current fields to their default values.

### Theme-aware pointer controls

The shared pointer-style button uses the standard theme foreground (`--text`) for mouse, laser and crosshair icons, including in embedded component pages. Participant pointer colours remain unchanged.

### Responsive Layout

Page Composer uses the available content width, not device names. At 640 CSS pixels or less, ordinary cards form a full-width reading column with content-sized rows; the desktop arrangement remains intact. Embedded frameless surfaces retain their own sizing. Wider panes preserve the grid and per-column saved profiles.

The layout editor remains available on phones and tablets. Touch resize handles and remove controls stay visible. Use Add in the elements panel without dragging; focus a widget and use arrow keys to move it or Shift plus arrow keys to resize. Cancelling a pointer gesture does not commit it. Nested editors use the full container width, and resizing a nested view retains its existing form controls.

Below 900 CSS pixels, the toolbar opens as a drawer. Filters and other in-place buttons remain usable while it is open; navigation closes it. Escape or the backdrop dismisses the drawer and restores focus. Navigation, toolbar, search and popup surfaces share scroll locking so nested overlays do not leave the page locked or scrolling behind a dialog.

The workspace tutorial highlights the visible navigation toggle on narrow screens and explains touch and keyboard layout controls. Browser regression scenarios cover 320, 390, 768, 1024 and 1440 CSS pixels, rotation, keyboard input and repeated mounts. Run `COGNIS_BROWSER_TESTS=1 node --test src/ui/tests/page-composer/responsive-browser.test.js` on a machine where Chromium can launch. Browser emulation does not establish iOS Safari, installed PWA or real-device keyboard behavior.

On phones, branding and the page title share the first header row; navigation and account controls occupy the second. The subtitle remains available to assistive technology, and the smallest screens show the brand icon to leave room for long titles. Closed toolbar controls scroll beneath the sticky header. Floating action menus use compact spacing while retaining 44-pixel touch targets. Tutorial controls have an opaque background and a clearly outlined target; short screens allow the explanation to use header space while preserving the footer boundary. Mobile text follows the selected font and size rather than shrinking the whole page.

Run the shared shell and tutorial checks with `COGNIS_BROWSER_TESTS=1 node --test src/ui/tests/page-composer/*.test.js`. To check built-in pages through direct and SPA navigation, provide an isolated running instance through `COGNIS_CORE_BROWSER_URL` and a JSON credentials file (`username`, `password`, `provider`) through `COGNIS_BROWSER_CREDENTIALS`, then run `COGNIS_BROWSER_TESTS=1 node --test src/ui/tests/integration/core-pages-browser.test.js`. This suite expects a dedicated admin account and enabled built-in gateways; it excludes external module pages.

### Responsive Workspaces

The page composer owns presentation selection. Every element renderer receives an immutable context with `compact`, `layout`, `drawer` and `touch`. Selection uses the card’s available inner width, including changes caused by sidebars or nested layouts. Declare `responsive: true` when an element needs different markup at a presentation boundary; ordinary stateful elements keep their DOM. Use `onResize(presentation)` for geometry updates. Page code does not need viewport queries or resize listeners.

Desktop toolbars use a bounded shared column so content retains useful space. The column respects the selected text size; phones and tablets use the Composer drawer.

The shared `layout` values are `compact` (up to 640px), `medium` (up to 900px), and `regular`, measured inside the card. Dense surfaces such as Calendar use the agenda in both constrained presentations.

Composer-owned `data-composer-layout`, `data-composer-drawer` and `data-composer-touch` styling hooks cover layout and input changes. Both standard and nested composition receive the same context. The composer observes content and cards, restores form state, and releases observers and listeners when the page ends. The page host aborts the active mount on `pagehide`. A persisted `pageshow` remounts the direct entry or current SPA route with a fresh signal, so page-scoped providers dispose with the old mount and are acquired by the restored page.

Layout updates notify `onResize`; `onRender` attaches behavior to generated content. Layout-only changes retain the bindings of unchanged controls. Explicit content refreshes mount the requested elements once.

For live viewport checks against an isolated instance, set `COGNIS_BROWSER_TESTS=1`, `COGNIS_CORE_BROWSER_URL` and `COGNIS_BROWSER_CREDENTIALS`. The optional `COGNIS_BROWSER_BYPASS_SERVICE_WORKER=1` isolates rendering from the service-worker cache; offline and PWA behavior require separate checks.

### Page and Sidebar Navigation

Use the Pages grid in the main header to switch destinations. It opens a compact page switcher with keyboard focus containment and Escape dismissal. Page sidebars use the same double-chevron SVG control in the top left, supplied by Page Composer. Messages uses this control for conversations.

`stackAt: "medium"` requests a flowing single column through the shared tablet boundary. `readingOrder` declares the element order for that presentation without changing saved desktop layouts. Existing form nodes and drafts survive layout changes.

Single fixed pages use `fillViewport: true`. Mark their primary reading area with `data-composer-viewport-body`; Composer reserves 20rem for that area and measures the surrounding padding and controls separately. It fits the remaining viewport when space permits and lets the page scroll when the minimum cannot fit. Resizing controls, replacing content and enlarging text recalculate the minimum. Scrolling the document does not increase the fitted height. Composer owns the sidebar button; `openToolbar(trigger)` and `closeToolbar()` remain available for deliberate actions.

Use `contentScrolling: false` for ordinary documents that grow with their content. For a fixed surface that owns scrolling, use `fillViewport: "pane"`. The workspace fits between the header and footer, and the element provides the scrollable area. Calendar uses this mode for its controls and events.

Shared popups accept `surface: "reader"` for reading content. This surface consumes Composer presentation hooks, keeps its header and footer outside the scrolling body, and releases presentation observers when dismissed.

The header and footer share one shell width, so their outer edges align on phones, tablets and desktop.

Elements can declare a stable `data-composer-header` host. Composer places its sidebar control there, retaining the same button and focus behavior across redraws. Keep asynchronously replaced content inside a child of that host. The `data-composer-sidebar-trigger` styling hook identifies the shared control. Calendar and Messages use this slot to leave more vertical space for content.

Composer disables browser scroll anchoring throughout its grid content so width changes retain nested scroll offsets. Content owners control scrolling when they append or replace content.

Shared sidebar insets adapt to available width, with one desktop gap and a rem-sized drawer that respects larger text. Feature controls can size themselves within the sidebar while retaining touch targets.

Shared side-menu entries use selected-row and keyboard-focus indicators. Sidebar spacing and scrolling belong to Composer rather than individual pages.

Toolbar menu buttons retain their own transparent resting surfaces and themed hover, selection and keyboard focus. Form fields keep their field styling; action buttons keep their semantic colors. Light surfaces use a text-tinted hover layer.

### Composer Panel Appearance

Composer uses the Messages panel surface for both the sidebar and main content. Each toolbar contribution is wrapped in a protected `composer-sidebar-section`; its outer content stays transparent and uses Composer spacing. Main cards do not add opaque backgrounds or shadows over the panel. Native menu rows share text, hover, selection and focus styling; explicit confirmation, cancel and neutral controls retain their semantic styles. Frameless and borderless embeds retain transparent surfaces. Page styles must not override protected panel classes or assign the shared `--toolbar-bg` token. The `composerSurfaces` cascade layer is reserved for the host.

Composer owns the content-section inset: 28px on wider screens and 14px at 640px or below, including viewport-filling pages. Frameless and borderless embeds remain flush. Sidebar list wrappers stay transparent and unpadded so menu entries do not acquire extra card surfaces. Page styles cannot assign `--composer-grid-inset` or override host padding.

### Font Loading

Shared text wraps within the available width before and after a font loads, without reducing the selected font size.

### Resource Draft Paths

The public form draft manager accepts an optional `resolveStoragePath(scopeKey)` dependency. Resource pages can return their canonical owned path so reading, saving and consuming a draft still address the same resource after navigation. The default remains the current page path. The authenticated account stays part of every storage key; the resolver does not change account isolation or field exclusions.

Layouts use `GET` and `PUT /api/v1/social/users/:account/preferences/:key`, where `:key` is the encoded `preferenceKey`. The PUT body is `{ layout: { layoutsByGrid: { "cols-N": { placements: [{id, col, row, w, h}], hidden: [] } } } }`, with `N` identifying the grid column count. GET returns the serialized profile collection in `data.layoutJson`. Saving one column profile preserves the other profiles.

**Done** submits an immutable snapshot of the current layout. In both main and nested editors, the editing session and leave protection remain active until the response acknowledges success. While Done or layout **Reset** is pending, layout mutations and repeated submissions are blocked, including add, hide, move, resize, reset and discard. A successful Done closes editing; a successful Reset establishes the submitted default layout as the new saved baseline while editing continues.

A save is acknowledged only by HTTP `200` with JSON `data.saved === true`. Other responses, including `202`, `204` and malformed acknowledgements, do not establish success. Without an account or access token, saving is refused without sending a write.

Failed or unconfirmed saves keep the draft protected and show a localized toast with recovery guidance in the owning view. Once the request finishes, retry deliberately with Done as a new request or discard the local draft. A request rejection or lost response leaves the server outcome unknown: it does not prove that no write occurred. Discard restores the previous local baseline and does not undo a possible server write. That baseline may come from default layout fallback rather than a confirmed server read. Failed or malformed initial reads still use the existing fallback; this is not evidence of server state. The composer does not automatically replay the request or reconcile it with a read. Resizing the viewport alone does not save a layout.

A retained nested editor can finish saving while its subpage is inactive without showing a late toast or changing another subpage's controls. Completion after the entire composer is torn down does not update the disposed view.

### Native layout actions

Main and nested layout panels use native `button type="button"` controls for Done, Discard and Reset. These actions do not submit an enclosing form or navigate. Pending layout submissions disable them through the existing editor lock; failed submissions restore the controls for an explicit retry. Done still saves and closes after acknowledgement, Discard restores the local baseline without writing, and Reset saves the default layout while editing continues. Existing action classes and the workspace tutorial target `#composer-edit-toggle` remain unchanged.

## Security

Composer controls presentation and owned DOM lifetime, not resource authorization. Page actions still require their owner's flows; markup and stylesheet contributions must respect the shared panel and menu boundaries.

## Reference

- [src/ui/reuse/page-composer/index.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/page-composer/index.js)
