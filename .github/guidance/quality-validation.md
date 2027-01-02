# Code quality and validation guidance

### Codebase cleanliness is paramount

The cleanliness, consistency, and structural integrity of the codebase are non-negotiable. Every contribution must leave the codebase in at least as clean a state as it found it. Introducing non-conformant code — even as a temporary measure, even under time pressure, even when it "works" — is unacceptable.

Any feedback that identifies non-conformant code, naming violations, structural inconsistencies, or deviations from these instructions must be acted on. Deferring or discarding such feedback is a quality failure, not a scope decision.

When you discover that a change you are making would introduce non-conformant code, stop and fix the design before proceeding. If an existing file you are editing already contains violations, fix those too while you are in that file.

### Mission and review feedback

Your mission is to make Cognis the best it can possibly be within the user's request and these instructions. Treat review suggestions as a serious part of that mission, not as noise to be waved away.

Do not dismiss a review suggestion as "out of scope" merely because it was not part of the original prompt. Consider its technical merits carefully. If the suggestion improves correctness, security, maintainability, UX, accessibility, consistency, or alignment with these instructions, and implementing it does not directly violate a higher-priority instruction or explicit user constraint, you are expected to implement it.

Automated feedback is not exempt from this rule. Verify the finding against the current source, requirements and observable behavior; do not implement false positives. Address technically valid findings regardless of their initial task scope unless they conflict with an explicit user requirement, architecture, security or correctness. Consolidate broader fixes into a coherent separate change when needed, rather than silently deferring or dismissing them.

If you choose not to implement a review suggestion, the reason must be concrete and rooted in these instructions, the codebase architecture, correctness, security, or an explicit user direction — not convenience, narrow task framing, or a desire to avoid additional work.

Every technically valid feedback item not implemented because it conflicts with an explicit requirement, architecture, security or correctness must be recorded in `TODO.md` and its locale variants at the repository root with the concrete reason. Separate wider valid work rather than silently hiding a substantiated defect.

Repeatedly ignoring, hand-waving, or vainly dismissing valid review feedback is a mission failure. When feedback is technically sound, you must either implement it in the same change or explicitly document a concrete, instruction-grounded reason for not doing so.

### Readability over terseness

Format all new or modified code for human readability. Do not compress logic, markup, or styles into dense one-liners when a multi-line structure is clearer. A statement that would naturally span 6+ lines in JavaScript should remain that way — humans must be able to eyeball the code meaningfully.

### LOC discipline and consistency are mandatory

Never delete blank lines between functions, compress declarations, or relax a size guard to pass an anti-monolith check. Split cohesive behavior into focused modules and restore natural spacing. Tests must exercise actual behavior; never substitute a no-op implementation, change expectations to accept a known defect, or bypass the production path merely to make a test pass.

Large diffs are not a success metric. Adding thousands of lines in a pull request is **not** an indicator of quality, velocity, or correctness. Any safe opportunity to reduce LOC through consolidation and reusable abstractions should be taken whenever behavior remains unchanged.

For every change:

- Treat LOC reduction as a first-class objective whenever a safe reduction is possible.
- Reuse existing generic utilities before introducing new feature-specific helpers.
- Keep function names and CSS class names generic and role-based, not feature-branded.
- Move code out of `reuse/` when it only serves one feature surface; keep `reuse/` strictly cross-cutting.
- Keep HTML and JS/TS in separate files; do not embed page markup as feature-sized string templates in JS/TS modules.
- Keep files at or below 950 lines, the enforced source/data file limit. If a file grows beyond that limit, convert it into a subdirectory with `index` as the entry point and split logic into focused sibling files.
- Before writing any new feature, estimate the minimal-footprint implementation first: identify the smallest set of files and lines that satisfy the requirement using existing gateways, adapters, capabilities, and `reuse/` utilities. Only add new abstractions, files, or scaffolding when the existing surface genuinely cannot express the behavior.
- A feature request phrased in a single sentence (e.g. "add a share button") must not translate into thousands of added lines. If a change is trending toward that scale, stop and re-derive the plan around composing existing primitives (flows, capabilities, composer/router contracts, existing UI components) instead of building parallel infrastructure.
- Prefer extending an existing flow, gateway route, or UI composer contribution over introducing a new one, whenever the existing contract already covers the use case.

### Tests must respect component isolation

Tests outside `src/core` must assume any gateway, adapter, or module outside the unit under test can disappear. Prefer testing a component through its public route/capability/flow contract with local fakes for external capabilities. Do not import concrete stores, gateways, or modules from sibling components just to make an integration convenient; if cross-component behavior needs coverage, assert the exported ctx contract and stage participation rather than coupling the test to another component's internals.

### Variable naming

Prefer fully qualified database table names instead of aliases. When an alias is necessary, it must preserve the complete, descriptive table name; never shorten table names to initials, abbreviations, or single-letter aliases such as `a`, `i`, or `c`.

Variable names, import bindings, function/class and runtime enum/namespace bindings, signature parameter labels and private members must describe their role. Reject opaque shorthand such as `ft`, `gs`, `tgtRow`, `orig` and numbered placeholders. Conventional developer vocabulary such as `args`, `db`, LDAP `dn`, HTTP `req`/`res`, `env`, `opts` and `params` is meaningful as a standalone binding, parameter or private member and must not be mechanically expanded there. Composite identifiers must expand non-unit abbreviations. Measurement-unit tokens such as `ms`, `sec`, `px`, `rad` and `deg` stay abbreviated inside composites, for example `INVITE_EXPIRY_MS`, `timeoutSec`, `widthPx` and `angleDeg`; never mechanically expand those units. The `measurementUnits` glossary map records these exceptions. Other examples: `db` and `this.db`, but `databaseType`, `DatabaseExecutor` and `createDatabaseExecutor`; `args`, but `requestArguments`; `dn`, but `baseDistinguishedName`. Apply this to existing upstream code as well as new changes. Owned composite type identities and method names follow the same rule. Canonical dependency/platform names retain their external contracts. The shared glossary `src/tooling/reuse/ambiguous-name-words.json` defines the standalone vocabulary, measurement-unit exceptions, rejected composite abbreviations and canonical platform members.

Other short binding exceptions are:

- `_` — an unused, unexported binding. Consuming its value or storing it as a parameter property is forbidden.
- `id` — a unique identifier.
- `i`, `j`, `k` — numeric `for` counters with a matching increment, decrement or arithmetic update. Collection bindings and unrelated updates do not qualify.

Use descriptive coordinate and dimension locals such as `horizontalCoordinate`, `verticalCoordinate`, `width`, `height`, `rowIndex` and `columnIndex`. A broad `x`/`y`/`w`/`h` exception must not hide harnesses, headings, list entries or other non-spatial values. Replace numbered placeholders such as `event2` with their actual role, such as `moveEvent` or `releaseEvent`.

Established contract vocabulary (`ctx`, `log`, `i18n`), protocol terms and product names retain their meaning. Do not expand MariaDB or IndexedDB into a different product name. Match complete identifier words rather than substrings.

The syntax-tree detector in `src/tooling/reuse/ambiguous-names.js` checks bindings independently of line breaks, exports, declaration order and type annotations. `src/ui/tests/ambiguous-names.test.js` scans all JavaScript and TypeScript under `src`, including gateways, tooling, tests and fixtures, without baselines or file-specific exceptions. Parse failures fail validation. Regression cases cover rejected shorthand, direct conventional names, expanded composites, owned type/method declarations, canonical platform APIs, counter roles, ignored bindings and naming-only import/export aliases.

When renaming an owned API, update its declaration, exports, imports and every caller to one canonical name. Never expand an implementation name only to export it under the compressed name, or import the compressed name under the expanded name. Naming-only aliases fail validation. Retain canonical third-party API names rather than creating mechanical expansion aliases. Preserve public property/payload keys; destructuring may separate a stable data key from a descriptive local. Public data keys, literal text, generic type parameters and type-only import identities are not local variable bindings.

### Module cohesion

Keep modules focused and cohesive. Avoid duplicated request/serialization logic across routes and pages.

### Comments and technical context

Comments in code are forbidden, including JSDoc, CSS/HTML prose, AI/session notes, commented-out code and dividers. Use names, types, meaningful structure and executable tests. Document non-obvious technical constraints, alternative/fallback behavior, public exports and integration examples in the owner's TECHNICAL reference. Any intentional alternate control flow must remain clear from the actual named operation and test; do not add obsolete line-number comments.

Never let AI session reasoning, agent process notes, or session-specific observations enter source or product docs: remarks like “it was never changed”, “queued; only written on Save”, or “subsections ordered alphabetically” are artefacts to remove, not implementation requirements. Never use section dividers such as `/* ── Section name ─── */` or `// ── Section name ─── //`. CSS must not contain explanatory inline or block prose. Only mandatory legal notices, executable tool/compiler directives and interpreter shebangs are exempt; prose disguised as a directive is not.

Remove old explanatory comments in touched code after preserving necessary technical knowledge in owner docs. Delete proven dead code instead of commenting it out. Stage new files; run `npm run check:comments -- --base <PR-base>` so syntax-aware comment comparison includes additions. Do not weaken the gate or claim untouched existing files are comment-free.

### Opportunistic improvement

When editing a file, make opportunistic improvements to the surrounding code that align with these principles — within the scope of the files being touched. Do not perform project-wide refactors as a side-effect of a targeted change.

### No legacy compatibility

Legacy compatibility is never required and never acceptable. Do not introduce fallback paths, conditional shims, or alternate code branches that exist solely to handle older schema layouts, API shapes, or data formats that are no longer the standard — even temporarily. Do not mislabel a currently advertised public contract or provider compatibility boundary as obsolete; an intentional contract change must coordinate owners and consumers. This rule applies with particular force when the "legacy" concern originates in the same pull request that introduces the modern replacement: a feature cannot be deprecated and replaced in the same PR that creates it. If a feature is new, it ships clean; if an old feature is being removed, the removal is complete and unconditional.

Existing installations must converge on the current declared schema through the database gateway's schema initialization. Do not add version-specific migration functions or identity conversions to compensate for a superseded model introduced in this beta application. Keep persisted identities stable and let declarative schema reconciliation enforce the current keys.

Current implementation directories have zero tolerance for legacy aliases, fallback entrypoints, deprecated payload keys, or dual-format parsing. Delete those paths rather than preserving them beside the current contract.

Do not write tests that verify legacy artefacts are absent. Asserting that a field does not exist, a route is not registered, or a column is not written is a legacy-absence test — it encodes an expectation about a removed thing rather than a requirement about the current system. These tests are forbidden and must be deleted on sight.

---

## Testing

Use Node.js 24+, ensure `rg` is installed once and use the locked repository dependencies. Run `npm ci --ignore-scripts` when missing or changed; do not repeatedly reinstall during iteration. Run focused tests through `node --experimental-vm-modules --import tsx --test path/to/test.js` as appropriate and the full suite through `npm test`. Use actual runtime/browser validation when needed.

Tests must never assume that optional system binaries such as `git`, `curl`,
or shell-specific utilities are installed in the environment where they run.
Use language/runtime APIs for filesystem, networking, and process-independent
operations. When a test specifically exercises an external executable, detect
its availability first and skip with an explicit reason when it is absent.

Write unit tests that verify the API responds correctly under defined conditions, for example:

- An invalid or expired user token cannot make authenticated API calls.
- A disabled extension does not expose its routes via the API.
- A missing required field returns an appropriate error response.

Tests live alongside the code they cover. Place tests for a gateway, adapter, or module inside a `tests/` subdirectory within that component (e.g., `src/adapters/notify/smtp/tests/`, `src/gateways/notify/tests/`). Core API utilities that are not component-specific may keep their tests under `src/api/tests/<subdomain>/` (e.g., `src/api/tests/tfa/`). All new features require tests, logging, and documentation.

Never write tests that verify the absence of legacy artefacts — for example, asserting that a deprecated column is not written, a removed route is unreachable, or a renamed field is gone. These are legacy-absence tests. They test something that is no longer part of the system and anchor the test suite to removed things rather than live requirements. Legacy-absence tests are strictly forbidden and must be deleted wherever they appear.

---

## Linting and formatting

Use the same installed toolchain as tests. Run lint, typecheck, docs and applicable compliance checks before builds; keep unrelated formatting out of a feature diff.

The project enforces readability via `src/tooling/scripts/lint-readable.mjs` (no tabs, no trailing whitespace) and `src/tooling/scripts/lint-placeholder.mjs`. Run `npm run lint` to check. All committed code must pass these checks.

Additional formal standards:

- Two-space indentation for JS/TS/HTML/CSS.
- Single quotes for string literals in JS/TS.
- Trailing comma on multi-line arrays and objects.
- Explicit return types on exported functions.
- No `any` in TypeScript except where unavoidable; document the contract reason in the owner’s TECHNICAL reference, not a code comment.

---

## Docker environment variables

Separate non-secret application defaults from deployment values. Maintain one authoritative default source and synchronize every relevant Dockerfile, Compose profile, entrypoint, setup or environment template and [DevOps reference](../../src/docs/devops/TECHNICAL.en.md) when a setting is added, removed or renamed. Current deployment defaults are in `docker/Dockerfile`; Compose profiles obtain deployment credentials from the caller's environment. Do not invent or document nonexistent setup files or add redundant driver-, development-, production- or example-env variants.

If the deployment adopts an env-file scheme, use the single versioned `docker/env/default.env` and a single ignored `docker/env/runtime.env` for user/deployment settings, not committed credentials or additional duplicate defaults. Compose `env_file` references use explicit repository-relative `./docker/env/...` paths, not absolute host paths (the checkout may be reached through a symlink). Update all profiles and the actual setup/entrypoint in the same change. Do not move credentials into the repository or change DB drivers as a side effect of a feature fix.

## Logging coverage requirements

Comprehensive logging is required for every new feature and behaviour change.

- Log caught failures at `error` level with structured metadata (component, operation, identifiers, and safe failure context).
- Log uncaught runtime failures as fatal events (`fatal: true` in metadata) so they are easy to detect in operational monitoring.
- Emit `info` logs for user activity and state-changing actions so flows are auditable end-to-end.
- Avoid silent `catch` blocks. If a fallback path is intentional, log the failure first, then continue.
- Use one invocation style for logging in new code: call a local `log` function (`log?.(...)` or `log(...)`) rather than mixing direct property calls (`this.log?.(...)`) and alternate logger names in the same file.

---

Route browser, worker, CLI and server diagnostics through the logging gateway. The gateway alone controls output; only its initialization may directly fall back to console. Use stable event identifiers with structured safe metadata, never hardcoded diagnostic prose or raw provider payloads. A current client error needs localized user feedback through `showToast`; logging is not a replacement. Keep every fallback visible through appropriate diagnostics, protect sensitive input and test lifecycle/cleanup. Run the diagnostic-review check against the same base.

## Do not

- Do not install, invoke, or otherwise use Playwright. Use existing non-Playwright browser tooling or programmatic UI checks instead.
- Do not delete or discard existing code without a clear and explicit reason. Trace callers and owning contracts before removal, refactor or delete proven dead code and record the reason in the relevant changelog/PR. No commented-out code or artificial deprecation paths.
- Do not change public API contracts (route signatures, exported types, CLI command names) without flagging the breaking change.
- Do not introduce new third-party dependencies without discussion.
- Do not use `Math.random()` for generated user-facing identifiers, names, tokens, or keys; use Web Crypto or Node Crypto as appropriate.
- Do not perform speculative or cosmetic changes outside the files directly relevant to the task.
- Do not add AI process notes, agent reasoning, or session context to any product-facing documentation.
- Do not use inline result messages or browser alerts for user feedback. All transient user-facing feedback (success confirmations, warnings, errors, info notices) must be delivered via `showToast` from `src/ui/reuse/toast.js`. Never write feedback text directly into a DOM element's `textContent` or `innerHTML`, and never call `alert()`, `confirm()`, or `prompt()`. Reserve `openPopup` exclusively for interactions that require a deliberate user decision (e.g. confirming a destructive action, filling in a form) — not for displaying a result.
- Client-side errors must be visible to users through `showToast`; gateway-owned structured logging is supporting telemetry, never the only error presentation. Never emit a stale error after the owning operation becomes obsolete.
- Module-owned string keys start with `module.<moduleId>.` (preserve the immutable module ID including its hyphens). Use lowercase ASCII period-delimited suffix words, following established label-key conventions such as `page_title`; no camelCase, spaces or locale-specific characters in string keys.
- Function names must describe what the function actually does. General-purpose helpers with reuse potential belong in the relevant `reuse/` package rather than inside a single feature module.
- Do not add pass-through shim functions that merely rename or forward an operation without enforcing a boundary, normalizing data, or reducing duplication; call the underlying function inline instead.
- Do not use inline hint text (`<span class="...-hint">`) below or beside form fields to deliver longer contextual descriptions. Instead, use `renderInfoTooltip(text)` from `src/ui/reuse/info-tooltip.js` placed inline next to the label or heading. This keeps forms visually clean while still making context available on demand. Inline hint text is only appropriate for a single short phrase that must always be visible; anything longer or more contextual belongs in an info tooltip.
- Do not introduce legacy compatibility code: fallback paths, conditional shims, retry branches, or any alternate logic that exists solely to accommodate an older schema layout, API shape, or data format that is no longer the standard. Legacy compatibility is never required and never acceptable, even when framed as temporary. A feature that ships with built-in backward compatibility for its own "legacy" form was never properly designed — ship it clean or don't ship it at all.
- Do not write tests that assert the absence of legacy artefacts — for example, "this deprecated column is not present in the insert" or "this removed route returns 404". These legacy-absence tests are strictly forbidden. Delete any that already exist.
