# UI, localization, tutorials and Study guidance

### UI and Study feedback

- Use page composer, existing buttons, themed selects, SVG icons, popup/discard confirmation, profile previews and notification conventions. Do not override composer/shell classes in feature CSS.
- Keep URLs free of query data, credentials and incidental page state. Preserve sidebar geometry and moved drawing-pad position across overlays. Close the drawing pad when leaving Explore.
- Carousels append repeated placements. Hover highlights every matching placement, previews only primary pronunciation/definition, and horizontal dragging has drop indicators.
- Resolve every reference to a real canonical UUID. Preserve authored composition, sentence structure, transformations and pronunciation segments across edits and nested creation.
- Dictionary matches of the same composition combine alternate readings/definitions. Distinct compositions are optional choices. Preserve authoritative readings and common-result order; only suppress proven redundant echoes. Enforce field limits before saving.
- Characters and particles remain provider-owned. Recursive dictionary enrichment starts at the permitted writing-unit layer. Hidden pronunciation cards follow provider content rules and resolve their own kana dependencies.
- Keep requests' original card context through relocations; clear it only on deletion. Distinguish genuine new content from scope oscillations. Admin-authorized operations run immediately unless the operation explicitly requires review/confirmation.
- Batch delete has one confirmation. Downgrading shared visibility requires confirmation/review and complete cascade handling; notify affected users in the Study category. Success creates/requests show a toast.
- Browse pages show all visible items, concise empty states, sort/favourite controls and clean selected-detail results. Keep preview favourites clear of child hints, toast successful favourite changes, and use Escape to exit multi-selection. Show one contextual favourite control during study. Deck exports are available only to their creator or an administrator. Flashcards own their adapter, use Cognis sharing, and permit provider starter decks.

### Guided actions and forms

- Use the shared `btn-prompt` class from `src/ui/styles/reuse/buttons.css` for the enabled action that advances a guided task. For popup footer actions set `prompt: true`. Keep button consequence styling independent. Transfer the pulse when the task changes, as with Show Answer and Next Card. Tutorial chooser alternatives may pulse together. Keep ordinary navigation, answer choices, optional actions, destructive confirmations, Skip and Cancel quiet. Respect reduced motion and test disabled, busy and active states in the browser.
- Use the shared `btn-confirm btn-add` SVG button for icon-only create actions with a localized accessible name. Keep secondary alternatives such as Use User Password on the left and neutral. Enter must invoke the intended primary action. Use `btn-cancel` for Discard and tutorial Skip, `btn-confirm` for keeping edits in the discard dialog and `btn-neutral` for invite email and token actions.
- Scope Enter and validation to the active form or test section. SMTP Test Recipient triggers Test, never Save Settings. Exclude transient test input and sends from dirty tracking. Let fields grow and align buttons with inputs. Verify compact widths, vertical role lists and usable table actions. Clear notification drafts only after successful submission.
- Enforce SMTP throttling at the API and expose cooldowns through the shared `button-countdown.js` helper. Prevent duplicate in-flight requests and unbounded queues. Report rejection and retry timing explicitly. Keep one sender’s activity from silently blocking other users.

### Administration and live activation

- Report success and failure for every component status change, including dependencies and cascades. Refresh affected navigation, routes and unseen changelogs immediately after activation. The first available Study language must enable Study without a reload. Fresh visits to Modules start at the catalogue.
- Distinguish required and optional dependencies in metadata, tooltips and prompts. Show dependency guidance once on enable across an install and enable sequence. Declare required terms-of-service dependencies consistently across SSO providers. Reuse valid saved SSO configuration and open setup only for missing or invalid values. Refresh the live catalogue by UUID as each dependency action completes. Use `ui:pageComposer:targetUrl` with a local path, section ID and optional ordered target IDs for external module settings and other links that expand and scroll to elements. Give clickable settings an accessible, motion-aware cue.
- Registration owns the Available and Active lists. Public and SSO providers contribute choices via ctx. Gate new-account creation on the active provider without blocking existing logins. Use All Users as a select-all checkbox over the current ctx roles in the broadcast table. Reflect partial selections and submit only checked roles. CLI password changes should invalidate sessions through the shared credential validity mechanism.

### Tutorial coverage and maintenance

- Treat tutorial provider removal during discovery as normal teardown. Avoid repeated error toasts from mutation-driven refreshes.

Every UI-facing component must have a component-owned, page- or URL-bound tutorial explaining user goals, useful actions and expected outcomes. Cover user and administrator surfaces, optional controls and empty states with appropriate audience restrictions, conditions and dependencies. Review existing tutorials for every new feature or UI change and update affected steps, targets, branches, translations and coverage documentation in the same change. Set each step’s `highlightNext` flag explicitly: true for explanations requiring Next/Finish, false for interaction- or wait-driven progression. Keep copy user-first, avoid implementation details and irrelevant reassurance, and verify real progression, replay, restart, accessibility and lifecycle cleanup through public contracts.

Keep tutorial strings and feature coverage documentation inside the owning component. Host pages must register with their own public catalogs even when all optional components are absent; document coverage in the owning component’s existing documentation instead of creating a separate aggregate tutorial inventory. Match XML sibling indentation and preserve translation values when formatting. Localization namespaces, including tutorials, use lowercase period-delimited words even when a module ID contains hyphens. Keep immutable module IDs, UUIDs, capabilities and tutorial completion IDs unchanged; never relax namespace validation to admit invalid translation keys.

Each stage must focus a distinct, concrete control or region; do not repeat the same highlighted area for separate explanations. Follow the visual UI order unless an interaction dependency requires a different sequence. Bind discovery to the active view or section, including same-URL state; never force page navigation just to present an introductory guide. Use stable example cards, meaningful empty states and optional branches for real detail views. Resolve only the active owned overlay; closing DOM retained for animation must never count as a new detail surface or supply optional controls. Use the public targetAvailable condition for optional stages instead of traversing another component's modal markup. Do not explain hidden Save/Discard controls without facilitating the corresponding changes.

Check targets against the rendered UI in both populated and empty states. A selector must identify one visible, concrete region; distinguish repeated sections with owner-defined semantic markers and keep highlights fitted to their controls. Omit unavailable optional actions from the step count. Explicitly enrolled languages alone receive language-module guides; a direct visit does not establish enrollment. Use interaction branches for opening details and settings, with Next bypassing unopened branches and Back returning to their start. When an owner prevents a native click default, an explicit advance.accept callback must validate the resulting state. Keep each explanation useful: say what the user can do and what happens, rather than describing implementation safeguards. Tutorial chooser actions use the same motion-aware breathing cue as Next.

Related card steps share a stable targetScope container: the favourite control and card details must refer to the same example after reordering. targetScope is a page-owned CSS selector, reused by related steps, and cannot be combined with portal. Verify computed animation colours for tutorial choices outside an active tutorial layer; Cancel stays unanimated. Configuration examples must have an editable field in their declared schema; an endpoint alone does not establish configurability. Omit room-management stages when no room exists and keep Profile social actions before its adjacent post stages.

Example targets and shared card scopes reset for each new replay session, while Back and Restart retain the current session’s example. Test replay after hiding an old card without disconnecting it. A queued control must not be replaced in a guide by a nearby label: omit the stage while the real control cannot be shown. Adapter editors opened through the injected popup API share host-owned content targets and transient lifetimes, including custom editors and multi-page forms. Preserve their onOpen callback and close protection; nested confirmation dialogs retain their own modal identity.

Keep tutorial owner/IDs stable across content and package updates. Account completion must never be invalidated by revisions; only the page-header ? control replays a completed guide. Persist completion in the application database for the authenticated account, never as browser-local progress or ordinary resettable preferences. Await account completion reads before automatic discovery and acknowledge successful completion only after database persistence. Test fresh browsers, account switches, migration and failed reads/writes; a persistence failure must not be treated as an unseen or successfully completed guide.

Use the shared `ui:floatingMenus` queue and its staged flows for floating actions. Bind menu ownership to its page/component lifetime, preserve tutorial reservations across steps, and let page menus wait for the tutorial to yield rather than independently changing toolbar visibility.

### UI app page structure

Each page entry point lives in its own subdirectory under `src/ui/app/` as `index.js`, alongside any sub-modules it owns. The directory name is the page name; sub-modules drop any shared prefix. For example:

```
app/
  settings/
    index.js          ← was settings.js
    font-prefs.js     ← was settings-font-prefs.js
    language-prefs.js ← was settings-language-prefs.js
  administration/
    index.js
  page-builder/
    index.js
  demo-puppeteer/
    index.js
```

Apply this layout to every new page and sub-module; never place a page entry point directly in `app/` as a flat `.js` file.

### UI pages must use createPageComposer

Every UI page must be assembled exclusively through `createPageComposer` from `src/ui/reuse/page-composer/index.js`. The composer owns layout, the toolbar, page context, the content grid, and element rendering. No page entry point may bypass it by writing directly to `#app`, constructing its own toolbar, floating menu, or content wrapper by hand, or rendering content to the page outside of the composer's `elements` and `toolbar` arrays.

Bypassing the composer is always wrong, even when the page appears to work. Doing so silently breaks theming, accessibility, user layout preferences, and any future infrastructure built into the composer. All of these are non-negotiable requirements for every page in the application.

Every page must pass a `pageContext` object to `createPageComposer` with both a `title` and a `subtitle`. The title is the page name; the subtitle is a concise description of the page's purpose that appears in the global topbar below the title. Both fields must be resolved through i18n keys — never hardcode user-facing text. A page without a subtitle is non-compliant.

### UI page navigation must use the app router

All navigation between dashboard-shell pages uses the client-side router in `src/ui/reuse/app-router.js`. The router intercepts clicks on internal navigation links, uses `history.pushState()` to update the URL, and mounts the new page's content in place via each page's `mount()` function — no full browser reload.

Every dashboard page (`src/ui/app/*/index.js`) must:

1. **Export an async mount function**: `export async function mount(root, { signal } = {}) { ... }`. The `signal` parameter is an `AbortSignal` provided by the router; pass it as `{ signal }` to any `window.addEventListener(...)` calls the page registers (e.g. `popstate`, `beforeunload`) so they are automatically removed when the user navigates away.
2. **Call mount directly for initial browser loads**: use `await mountWhenDirect(mount)` from `src/ui/reuse/page-entry.js` at the page entrypoint so a direct load follows the same owner lifetime and skips duplicate mounting during SPA navigation.
3. **Register with the router**: every new dashboard page must contribute a matching route through the owning SPA route contract. The router combines its core `STATIC_ROUTES` with registered route data; modules do not edit the static host table.

Never add new top-level navigation using `window.location.href =`, `window.location.replace()`, or `window.location.reload()` for navigation between dashboard pages. Auth-page redirects (`/login`, `/register`, etc.) are exempt since they are outside the dashboard shell.

### Study language modules

Study language modules are not gateways or adapters: they are optional external content modules. Publish the language descriptor under `study:language:<code>` (BCP 47) through ctx in module bootstrap. The Study gateway discovers enabled contributions and owns their lifecycle, normalization, child-route synchronization, navigation and permissions. Providers own language data and dictionary enrichment, not host layout or refresh policy. Use the current [Study language-framework specification](../../src/docs/study-language-framework/TECHNICAL.en.md) and [Library specification](../../src/adapters/study/library/docs/TECHNICAL.en.md).

### Study routing authority flow

Study routing authority is strictly one-directional:

- Language modules inform the Study gateway through their declared language descriptor, child components and owned child routes.
- The Study gateway informs the UI/app router through its declared contract and API surfaces.
- The app router must not hardcode Study or language-module internals (language IDs, component IDs, module asset paths, or module-specific route assumptions).

It is fine to rely on sane URI shape conventions (for example `/study/<segment>`), but canonical Study child-route data and load metadata must come from the Study gateway, not directly from language-module implementation details.

The Library is a schema-driven, layered, deep-linked register of language data. Providers author their own data and references, subject to the canonical Library schema and permission contracts. A typical language uses these layers; do not hard-code these names or assumptions into a neutral host:

1. **Characters** — the atomic writing units (e.g. hiragana, katakana). For CJK languages, compound symbols such as Kanji are NOT characters; they belong in alt_characters.
2. **Alt characters** _(optional)_ — compound or logographic symbols (e.g. Kanji) that map to one or more base characters or combinations thereof. Each alt_character is uniquely identifiable and can reference other alt_characters.
3. **Definitions** — language-scoped meaning records. A definition is a short phrase in the learner's UI language that describes a concept. Definitions are referenced by words and sentences rather than embedded.
4. **Words** — one or more characters or alt_characters forming a meaningful unit, mapped to one or more definitions ranked by commonality.
5. **Sentences** — ordered sequences of words with an optional explicit definition reference; if no explicit definition, meaning is derived from each word's primary definition.

**The Library is the single canonical source of truth for authored language data.** Never hardcode characters, words, definitions or sentences in a child component's UI/server code. A provider's data-only content pack has a manifest, schema, content root containing record arrays organized by declared layer, explicit stable IDs and relationships, and optional owned assets. Library validates, ingests and persists the complete graph. Consumers read authorized canonical records through the Study/Library capability or UI client/API, including `/api/v1/study/languages/:code/library/:layer` when registered by its owner. User-authored and classroom records share the same canonical Library; never introduce parallel data limited to packaged content. Adding authored language content changes provider data, not generic UI/server logic.

A language descriptor can advertise **child components**, independently deliverable study features such as Hiragana Alphabet or Kanji Explorer. Their `LanguageChildComponent` descriptors supply a stable ID, localized label (or label key), `pageUrl`, optional script/style URLs, order and minimum role. Register the actual owned route and assets through the module/Study contracts; a descriptor alone is not an executable route. Older examples that show `ctx.registerChildRoute()` inside a language bootstrap describe the owning registration principle; use the active contract for the installed external module. Nested functionality uses client-side sub-navigation where only its top-level page is registered.

The Study gateway exposes `GET /api/v1/study/languages/:code/modules` for available child components. Study UI builds the selected-language sub-navigation from that owner-authoritative response. Host-provided learning surfaces continue working when a language contributes no additional browser page; no direct language/module-specific imports in the router. The current [Study framework specification](../../src/docs/study-language-framework/TECHNICAL.en.md) defines the descriptor and ownership.

For Study sub-navigation behavior:

- Show the **Library** entry to admin/owner users even when the currently selected language does not register a native Library child component.
- The Library page derives its active language from the user's current sub-navigation selection; do not add a separate language selector on the Library page itself.
- Treat Library records as holistic data with language as a field on records, rather than splitting behavior by hardcoded language-specific routes.
- Register a **Classroom** child component for every language module so teachers and students can access language-scoped classroom views.

### Button consequence styling

Button classes must communicate the consequence of the action consistently:

- An action with any potentially destructive consequence must use `btn-cancel`.
- An action with a creative consequence must use `btn-confirm`.
- Every other action must use `btn-neutral`.

Choose the class from the action's consequence, never from visual preference.

### Prefer links over buttons

Always prefer an `<a>` element over a `<button>` when the control can be represented as navigation to a URL. Use a `<button>` only when there is a specific semantic reason, such as submitting a form, changing in-page state, or performing an action that has no navigation target.

## Symbols and icons

SVG icons must always be stored as standalone asset files rather than embedded
as SVG markup in JavaScript, TypeScript, HTML, or CSS. Reuse the same asset
wherever an icon appears; callers that contribute icon markup to a neutral
capability must load that markup from the owning component's asset file. Paired `-light` and `-dark` image variants are strongly recommended so icons remain legible in every theme.

When applying a symbol or icon (e.g. as a UI label, button decoration, or status indicator), check https://www.w3schools.com/charsets/ref_utf_symbols.asp first. It provides the most expansive set of UTF symbol codes and should be the primary reference for selecting an appropriate character.

Unicode emoji should be avoided for interface icons because their rendering varies by platform and cannot be themed consistently. Prefer reusable SVG assets with explicit light and dark variants; use Unicode symbols only when no suitable SVG asset exists and the symbol's textual meaning is intentional.

## Avatar interaction rule

Any UI avatar that represents a user must support the same interaction model everywhere in the dashboard shell: hovering the avatar shows the standard profile preview card, and clicking the avatar navigates to that user's profile page (`/profile/:handle`). Treat this as a universal requirement across pages, adapters, and modules.

---

## i18n requirements

Hardcoded English user-facing strings are forbidden under all circumstances, including fallback text, errors, empty states, accessibility labels, tooltips, toasts, and consent dialogs. Resolve every user-facing string through XML language keys. If the user’s preferred language does not provide a non-empty value, resolve the same key from the English XML resources. If the English key is also absent or empty, fail explicitly with a missing-translation error. Never substitute literal English, display the raw key, return an empty string, or catch and suppress that missing-translation failure to keep rendering. Tests must cover both the preferred-language-to-English fallback and failure when the English fallback key is unavailable.

- Resolve all user-facing text via language keys from XML resources; do not hardcode UI copy in JS/HTML.
- The entire app must respect the user's selected font preference from Settings. Do not hardcode or import external fonts in ways that bypass user font settings.
- Route all user-facing date/time output through `src/ui/reuse/timestamp.js` (for example `formatDate` / `formatDateTime`), including Administration surfaces that render DB-backed values.
- Use flat `ui.reuse.*` keys for all cross-component labels and generic phrases (for example `save`, `confirm`, `message`, `users`, `settings`, `modules`, `language`, `error`). Do not introduce `ui.reuse` sub-namespaces.
- Basic phrases must never be monopolized inside feature, gateway, adapter, or module domains. Before adding a non-`ui.reuse.*` key, check whether the text is reusable; if yes, use or add a `ui.reuse.*` key and remove duplicates from specific domains.
- Keep non-`ui.reuse.*` keys only for truly domain-specific strings that cannot reasonably be reused outside that domain.
- Module-owned locale keys must be namespaced as `module.<moduleId>.*` and loaded without leaking into global namespaces. Preserve the manifest module ID as one segment, including hyphens: `module.terms-of-service.admin.title`. Only the suffix after the module ID uses period-delimited words.
- For docs, prefer language-suffixed markdown files (`*.en.md`, `*.de.md`, `*.id.md`, `*.ja.md`) and resolve by language key first, then fallback.
- Documentation language parity is mandatory: when changing any `*.md` doc that has translated variants, update the corresponding language files in the same change so content stays in sync across supported languages.
- Keep every docs markdown H1 title (`# ...`) at or below 30 characters so docs navigation labels stay compact without runtime truncation rules.
- Every string value in a `strings.xml` file must be written in the language that file represents. When adding or updating keys in non-English files (e.g. `de/strings.xml`, `ja/strings.xml`, `id/strings.xml`), translate the value into that file's language. Never copy an English string value verbatim into a non-English file. The only exceptions are values that are legitimately language-neutral: brand names (`Cognis`), universal technical acronyms (`LDAP`, `TLS`, `STARTTLS`), format placeholders (`example.com, company.org`), and the Latin tagline (`Disce. Loquere. Vive.`). When in doubt, translate.
- All page titles (keys ending in `page_title`), section headings (keys ending in `.title`), and English `ui.reuse.*` label keys must use Title Case where they are label-style text. This rule applies to English (`en/strings.xml`) only; other languages follow their own capitalization conventions. A test in `src/ui/tests/title-case.test.js` enforces this for the English file.

### Study Tutorial Responsibilities

Keep Study overview guides focused on navigation and general features. Language guides must explore real module content through the public study:libraryTutorials contract, replacing the generic guide on the matching enrolled language view. Registration and discovery never navigate; only an explicit launch may enter content. Send new Library content notifications only to enabled accounts learning the language. Check enrollment again for remembered languages, deep links and Library reads. Keep language settings reachable from stale links. Preserve the active layer and omit unavailable card creation steps through targetAvailable so the last eligible step offers Finish. Use stable card examples, attach drawing/editor surfaces to branch lifetimes, and test Next-skipping, Back, Restart, enrollment and provider removal without automatically saving cards.

Row-specific tutorial actions must use owner-authorized target availability conditions. Verify the displayed count in empty search, requests and administration lists through an actual tutorial session, rather than registration or source assertions alone.

Capture browser provider ownership from its registering bootstrap scope, before URL rewriting; a static-directory alias is not a component identity. Preserve host adapter required and locked protection. Distinguish dependency-blocked availability from explicit disablement before skipping lifecycle operations. Validate request body shapes and classify client errors before attributing failures or counting automatic shutdowns; retain attribution for genuine implementation errors.

JSON endpoints that accept arrays must explicitly select their expected shape. Preserve each existing endpoint’s payload format when tightening request validation.

Bind a transient opening to its group at the trigger step, before the user can click. Attaching a lifetime only after the popup target resolves leaves pending work outside cleanup. Preserve page lifetime for ordinary openings, share pending ownership through ctx across bundled and direct imports, and test cancellation during retrieval, composition and popup preparation. An older completion must not clear a newer opening.

Module configuration guides consume owner-published targets, bind pending settings preparation to their branch before a click, and preserve close protection. Keep readiness separate from write permission, and test actual read-only paths/counts and delayed-popup cancellation.

Popup test fakes must preserve the production API split: onOpen receives a protected dismissal callback, while requestClose is supplied to onAction. Adapter tutorial modal selectors must match identities published by the owning injected popup wrapper, including both gateway and adapter, for generic and custom editors.

Adapter popup wrappers must bind captured tutorial lifetimes directly before calling the underlying popup, not rely on a later transient-target attachment or on custom editors consuming a signal. Test aborts before onOpen and after opening without attaching a target, preserve protected close decisions, and remove abort listeners on settlement.

Capture settings branch ownership in the click handler before temporary module enablement, and pass the captured signal explicitly through preparation even after its registry binding is removed. Restore temporary enablement on cancellation. Distinguish a tutorial branch abort, which requests protected dismissal and may retain the editor, from disposal of the owning page/account, which closes expired owner state. Popup onOpen runs for every setPage: limit pre-opening abort guards to the first opening, and preserve later custom page initialization after a protected keep decision. Keep existing adapter opener fixtures synchronized with required gateway/adapter identity so provider translation coverage remains executable.

An older opening completion or release must not revoke a newer scope. Keep actual gateway/adapter identity and each nested confirmation’s own modal identity. When target preparation fails or cancellation begins, do not initialize custom content after the first cancelled opening; if the user keeps the editor, preserve later page callbacks and teardown when settled.
