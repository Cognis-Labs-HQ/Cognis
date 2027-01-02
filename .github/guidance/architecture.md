# Architecture and security guidance

### Extension-first contracts

Gateway adapter loaders must expose `system:contracts` through ctx and execute adapter definition hooks in adapter-owned bootstrap scopes. Optional adapters define their own contracts; gateways must not declare those contracts on their behalf. Support `defineContracts(ctx)` alongside normal adapter bootstrap hooks, with initialization rollback and parent lifecycle cleanup.

Supported modes, providers, factories and policy choices must be contributed through ctx registries with their own executable handlers and discoverable metadata. Consumers render and execute registered choices; never add provider-ID switches, fixed option lists, or feature-specific enums to host code to admit another implementation. Keep registration within the owning bootstrap lifetime, reject duplicates, dispose and reactivate registrations correctly, and fail closed when a configured security policy has no working implementation.

Domain owners declare versioned runtime capability contracts through `system:contracts`. External modules, gateways and adapters use the same mechanism; extending a contract must not require adding a domain file to Core. Provider-owned public TypeScript declarations are optional authoring aids, not a registration prerequisite. Registrations must include executable handlers and UI metadata (localized labels, configuration fields and interaction behavior); hosts must not infer that behavior from provider names. Core owns only generic contract/flow infrastructure. Verification, delivery, rendering and transport policy belong to their feature owner or an intentionally shared reuse module. Do not import a sibling implementation to obtain its contract.

These instructions guide contributions to Cognis. Product-facing technical guidance resides in the component’s in-app reference.

### UI consumers use gateway client functions

When browser code needs data owned by a gateway, export the request function
from that gateway's UI client module and consume that function instead of
issuing a gateway API request directly from another page or module. This keeps
endpoint knowledge and response handling within the owning gateway.

### Keep URLs clean and non-sensitive

Avoid query parameters and fragments for transient server-owned workflow state.
URLs must remain short, readable, and safe to expose in browser history, logs,
analytics, referrer headers, and screenshots. Never place opaque attempt IDs,
internal expiry timestamps, authorization decisions, or similar implementation
state in a URL. Keep that state behind an HttpOnly, SameSite cookie and retrieve
non-sensitive presentation metadata through the owning gateway's UI client. Use
path segments or query parameters only for intentionally shareable resource
identity, explicit user-controlled filtering, or a user-facing one-time link
whose credential is intrinsically part of the shared link.

### API result limits are caller-controlled

Never impose arbitrary result-count limits in routes, services, stores, streams,
client buffers or renderers. Without an explicit caller limit, return and ingest
every matching record. Apply authorization and filters before limiting results.
For a specific subset, use the shared `apiFetch(path, { limit })` option.
Validate the query parameter with `readResultLimit` in
`src/api/reuse/result-limit.ts`. Reject invalid values. Never silently default
or clamp them. Use the shared pagination utility for long lists. Page size
controls presentation only. Keep every result reachable, including live
arrivals. Test beyond any previous cutoff and cover omitted, explicit and
invalid limits. Documented storage, security and transport constraints must
not silently truncate query results.

### User-specific secrets belong in the keyring

Use `src/adapters/auth/keyring/ui/keyring.js` as the canonical storage and retrieval surface
for passwords, encryption keys, and other user-specific secrets. Never add a
new plaintext `localStorage`, `sessionStorage`, preference, or component-owned
secret cache. Components that generate or receive a secret must contribute it
to the keyring immediately with a stable capability-owned identifier and useful
metadata. Retrieval must use the keyring resolver so an invalid edited value is
removed and the user is prompted, or an authoritative source is consulted,
without permanently breaking access.

### Route handlers must be thin and provider-agnostic

Route handlers should be unassuming about the details of any backing service or gateway. The goal is plug-and-play provider support: switching a provider (e.g. database, auth, file storage) should require only an environment variable change — the core codebase never knows the difference. All concrete interactions are encapsulated behind gateway/adapter abstractions.

- Never call a database driver, auth library, or external service directly from a route handler.
- Route handlers orchestrate; gateways/adapters execute.
- Apply this principle across all subsystems, not just the database layer.

### Adapter abstractions across subsystems

Prefer gateway/adapter abstractions at every seam where a concrete implementation might change. This extends beyond the DB layer to auth providers, file storage, queues, and any other pluggable subsystem.

### Capabilities must be use-case neutral

Capabilities shared between components must describe the generic facility they
provide, not one caller's current use of it. Provider contracts, payload fields,
events, documentation, styles, and strings must remain unassuming about feature-
specific consumers. Callers supply their own labels, icons, action identifiers,
and other presentation or behavior metadata; the providing component only
validates and renders the neutral contract.

### Ctx capability naming

All ctx capability and flow names must use camel case within each colon-delimited segment; do not introduce kebab-case names (for example, use `messages:formatRoomEvent`, not `messages:format-room-event`).

### Ctx is the capability backbone

Use `ctx` as the only cross-component import surface for both core-to-component and inter-component interactions. When core, a gateway, an adapter, a module, or a route needs something owned elsewhere, it must obtain that capability through `ctx` (or a request/route context built from `ctx`) instead of importing another component's internals or receiving ad-hoc side-channel references.

For runtime modules specifically, treat `ctx` as the full system bus: module bootstrap is the only entrypoint allowed to expose module capabilities, and traditional direct imports between modules/core internals are forbidden.

- Register exported capabilities through `ctx.capabilities`.
- Consume capabilities by querying `ctx`/`ctx.capabilities`, including optional dependency checks.
- Use `ctx` to detect whether another component is present; do not hardcode adapter-to-adapter imports for availability checks.
- When a subsystem exposes multiple provider tracks or outputs, model that selection through capabilities and ctx-backed contracts rather than hardcoded branches.

### Advertise only implemented capabilities

Never advertise or register a capability, UI action, route, or flow that lacks a working implementation. Register every flow invoked by an exposed operation before making that operation available. Metadata, buttons, and capability declarations are promises of executable behavior, not placeholders. Verify each exposed operation through the real registered runtime, including authorization, persistence, and failure handling; tests with a no-op flow runner do not establish that the flow exists. If an optional implementation is unavailable, omit its advertised capability and action rather than exposing a control that fails when invoked.

### Flows and staged injection are mandatory for orchestration

Treat all meaningful operations as named `ctx` flows with explicit stages. A flow can represent backend operations (create user, login, change password, send message, create meeting) and UI construction operations (construct login page, construct settings page).

- Register every orchestration pipeline as a flow with ordered stage IDs.
- Components must extend behavior by injecting stage hooks into flows, not by editing unrelated internals.
- Treat flows as the preferred lattice for interactions between otherwise-isolated components: a caller invokes a generic ctx capability or flow, and the owning component contributes behavior through stages rather than being imported directly.
- When editing an existing cross-component operation, prefer moving component-specific choreography into the existing owning flow and removable hooks; do not add new branching or direct imports.
- Flow hooks must be removable so disabling a component cleanly unhooks its behavior.
- Flows may call other flows through `ctx` to compose behavior (for example login page flow calling login flow, login flow calling LDAP flow).
- Provider-specific choices (like LDAP availability) must be expressed as flow hook participation and capability checks, not hardcoded route/UI branches.

When introducing new behavior, first decide which flow owns it, then decide which stage receives the hook. Direct cross-component imports are still forbidden even for core-owned orchestration logic.

### Each gateway is the sole authority for its adapter type

A gateway is the only component that may interact directly with its adapters. No route handler, service, or utility outside a gateway may hold a reference to a concrete adapter instance or call its methods directly. All capabilities of an adapter must be obtained by calling methods on the owning gateway. Passing a raw adapter instance around (e.g. `smtpSender`, a raw DB driver, a concrete auth client) anywhere outside the gateway violates this principle and must never be introduced.

This applies across every subsystem: the notification gateway owns its notification adapters, the database gateway owns its DB adapters, the auth gateway owns its auth adapters, and so on. Any component needing a capability must go through the gateway, never the adapter.

### Avoid hardcoded core-to-gateway coupling

Core/shared registries and contracts must not import concrete internals from a
named gateway (for example importing directly from `src/gateways/auth/guard.ts`
inside `src/api/*` contracts). If behavior or metadata is cross-cutting, define
it in a neutral contract location and let gateways consume or re-export it.
When a capability is truly gateway-specific, depend on that gateway's declared
surface instead of duplicating gateway knowledge in core code.

### Route auth must be injected through route context

Core API route factories and module extension routers must receive auth/request helpers through a route context assembled from `ctx` capabilities. Route files must not import auth gateway internals directly; they consume `requireAuth`, session lookups, token lookups, and similar helpers through the injected route context.

Pass that same injected context through nested route factories. Declare required auth dependencies in the owning manifest and fail before registering routes if the capability is missing. Test that an injected denying guard governs every exposed route family; a default guard must not silently bypass it.

### External module skeleton

Every new external module must start from https://github.com/Cognis-Labs-HQ/cognis-module-template using template creation or a fork. Assign its own product UUID and metadata, retain the template's AGENTS.md baseline, and preserve module-specific guidance in a final appendix. The template is the canonical contributor skeleton; do not create parallel module layouts.

Use required root `manifest.json`, `package.json`, `routes.json` and `bootstrap.js`. Keep domain handlers under `api/routes/<domain>/index.js`, browser styles under `ui/styles/`, reusable markup under `ui/templates/`, locale XML under `ui/languages/<locale>/`, layer-owned tests beside their layer, assets under `ui/assets/`, and release notes under `docs/changelog/`. Implementation imports stay inside the module; host integration uses ctx. Existing entrypoint and route URLs remain stable during reorganizations. Jitsi Meet proves the standard through structure validation and executable public-contract tests.

Npm scripts are checkout-local; document `npm --prefix <module-checkout> test` when the working directory could be ambiguous. Installed operational commands use `cognisctl modules:<module-id>:<action>` and register through the external module's `cli/index.js`. Do not add aliases or run another module's npm scripts from core.

Browser providers export `mountProvider(scopedUiCtx)` without module-owned import-time registrations. Bind listeners to the scope's signal, return cleanup for other resources, and use `ui:navbarLinks` for host-owned navigation contributions. Server resources that return cleanup attach it with `ctx.registerDisposer`; tests must cover disable, failed bootstrap and re-enable. Declare core/gateway dependencies in `requires`, required external module dependencies in `hardDependencies`, optional external modules in `softDependencies` and only actual mandatory capability IDs in `requiresCapabilities`. Resolve optional capabilities through current ctx at use time so absent or disabled providers do not block unrelated features. See [the external integration contract](../../src/docs/modules/external/TECHNICAL.en.md). Keep core layout unchanged when the owning loader can handle lifecycle behavior.

### Route granularity and self-registration

Routes must be granular enough that disabling or removing a gateway, adapter, or module cannot create dead code or crashes elsewhere. Gateways and adapters should be able to register their own API routes as part of their setup, so that removing a component is as simple as not loading it. The server assembles the full route table from what is present, rather than from a hardcoded list of known subsystems. Avoid presumptive checks in server.ts for a specific named gateway or module.

For gateway-owned API spaces, each gateway must claim its canonical API prefix with `ctx.routeRegistry.registerPrefix("/api/v1/<gateway-id>", "<gateway-id>")` during bootstrap, and all gateway/adapter route registrations must carry a gateway ID (or default to the owning gateway ID). This guarantees disabled gateways return a deterministic `503 gateway_disabled` response for any request under their owned prefix instead of silently falling through to 404.

### Adapter admin controls must always exist

Any adapter that appears in Administration must expose a config contract even when it has no configurable fields. An empty config is still a real config surface: the adapter's gateway routes must serve `GET` and `PUT` config handling without returning 404.

Administration-facing adapter metadata must also announce its control endpoints instead of relying on the UI to guess them. Always include the adapter's config, enable, and disable endpoints in the adapter listing payload; include a test endpoint when the adapter supports one.

### Component self-containment

Gateways, adapters, and modules are responsible for their own resources. This includes:

- **Routes**: each component registers its own API routes; the server auto-discovers them.
- **UI pages**: adapter-specific HTML pages and entry-point JS live inside the adapter directory, not under `src/ui/app/`.
- **Styles**: adapter-specific CSS lives inside the adapter, not under `src/ui/styles/`.
- **Strings (i18n)**: each component can carry its own `languages/<lang>/strings.xml`; the i18n loader merges these at startup. Core-level `src/ui/languages/` files must contain only keys that are genuinely cross-component.
- **User preferences**: adapters and gateways can contribute preference fields to the settings UI; the settings page is assembled from contributions rather than hardcoded sections.
- **Docs**: each component places its documentation under a `docs/` subdirectory. The docs route auto-discovers all `docs/` directories across the codebase and serves them dynamically. Do not hardcode doc paths in the docs route. Follow the enforced document contract in `src/docs/standard/TECHNICAL.en.md` and `src/tooling/reuse/documentation/structure.json`.
- Implementation contracts, developer integration examples and technical details belong in owner TECHNICAL docs; usage procedures belong in USAGE, not source-file overview comments. No explanatory source comments; express constraints in the owning technical reference, types and tests.

### Asset publication ownership

A component's assets belong within its own published asset space. Do not place a feature-specific image, font or template in core merely to make its URL resolve. Use the component's public static prefix and verify production asset publication. A core asset consumed exclusively by a component with its own asset space is a compliance failure. Core-owned and genuinely shared assets may remain in core. Ownership tests use generic component fixtures and must not special-case feature names or filenames.

### Auto-discovery over static wiring

Prefer scanning the filesystem to discover gateways, adapters, and modules over maintaining hardcoded import lists. The core should load gateways by discovering directories under `src/gateways/`; gateways should load adapters by discovering directories under `src/adapters/<gateway-id>/`. Static imports in core startup or `src/api/main.ts` that enumerate individual components by name work against this goal and create coupling.

### Bootstrap registries for unavoidable references

When a gateway, adapter, or module truly must add entries to a central bootstrap/import surface, do not append the reference directly inside the main bootstrap file. Instead, place the contribution in a dedicated sibling file under a bootstrap directory (for example `src/gateways/auth/bootstrap/*.ts`) and have `bootstrap/index.ts` blindly ingest every file in that directory. This keeps separate contributor PRs from colliding on one shared registry file and preserves an additive extension pattern.

## Security

API sanity and security are paramount.

- For every new feature, treat security as a primary acceptance criterion from the start, not a follow-up task. Design and implement with least privilege, secure defaults, and explicit abuse-case handling.
- Validate and sanitise all user-supplied input at the boundary (route/gateway entry point).
- Enforce authentication and authorisation checks before any business logic executes.
- Never expose internal error details to API consumers; log them server-side.
- Do not introduce new dependencies without flagging them for review.

### Runtime identity and provider availability

Capture capability-provider ownership from the registering bootstrap scope before rewriting the script URL to its compiled asset. An asset alias is not component identity. Preserve required and locked component protections. Distinguish dependency-blocked availability from explicit disablement. Classify invalid client inputs before attributing component failures or counting automatic shutdowns; retain ownership attribution for genuine implementation errors.

Validate request-body shapes at the boundary. JSON endpoints accepting arrays select that shape explicitly; tightening validation must preserve each existing payload format. Enforce the canonical actor, permissions and secure defaults before business logic. Test actual authorization, failure and cleanup through registered routes/capabilities, not only source assertions.
