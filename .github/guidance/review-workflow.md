# Review and workflow guidance

## Persistent Review Preferences

Read this section before changing Cognis or its modules. Apply these preferences proactively while implementing and reviewing; do not wait for another review comment. They supplement the AI instructions and do not authorize unrelated changes.

### Ownership and integration

- Keep code, routes, tests, styles, CLI contributions and lifecycle cleanup in their owning component. An optional component must be removable without breaking its siblings or core.
- Treat ctx as the backbone of every supported application action, on the server and in the browser. Declare and execute named staged flows for reads, navigation, practice, imports, exports and mutations; register capabilities through ctx and fail when required contracts are unavailable. Add behavioral contract tests that fail if actions bypass their declared flow or component boundary.
- Use injected ctx capabilities and registered flows across component boundaries. Never instantiate another component's concrete services or import its private implementation, including in tests.
- Only publish capabilities that are fully implemented, registered and tested. Check the actual host capability used by bootstrap, disable and uninstall; reject unavailable contracts rather than falling back to broader or older APIs.
- Core owns host behavior and policy; modules provide language data and dictionary enrichment. Modules must not dictate app navigation, permissions or query-cache refresh schedules.
- Do not change core, routing, page shell or composer-owned classes merely to make a feature work. Diagnose missing styles, initialization and lifecycle handling in the owning page first. Intentional shared features require their own evidence and regression coverage.
- Keep browser providers scoped to module lifetime and canvas instances scoped to page lifetime. Share provider ownership through ctx across bundled and directly served loader instances. Enforce exclusive integration-source bindings in the resource provider, and provide administrator recovery without guessing which historical reference to retain.
- Unhook contributed UI/backend functions and event handlers when disabled or unmounted. Roll back registrations on failed bootstrap. Capture the browser provider owner from its registering bootstrap scope before asset URL rewriting; a static-directory alias is not component identity.

### Reuse, clarity and scope

- Search existing reuse before implementing a helper. Move parameterizable duplicated logic of five or more lines into the narrowest appropriate component-owned `reuse/` abstraction, with direct consumers.
- Remove duplicate variable definitions and duplicated fixture setup. Generic shared labels belong in reuse and retain all supported translations.
- Avoid forwarding-only shims, speculative compatibility branches and unnecessary abstractions. Keep route handlers thin; preserve meaningful named operation stages and transaction boundaries.
- Preserve blank lines between functions, methods and declaration groups. Never remove newlines, compress declarations, raise size thresholds or weaken tests to disguise a large file or PR. Split files by coherent responsibility.
- Keep large markup in feature templates and styles in their owning stylesheet. Small reusable controls may render their own bounded markup.
- Review the whole PR and adjacent functionality, not only the reported symptom. Keep changes proportional to the feature, and explain unavoidable generated data separately.
- Trace callers, capability consumers and lifecycle hooks before deleting apparently obsolete code. Record the concrete reason for discarding another owner’s code. Preserve active Study progress, XP, achievements, leaderboard and quota integrations. Keep DB driver changes out of feature fixes unless evidence demonstrates a driver defect.
- Scope caches to their owning component, bound their keys, coalesce concurrent loads and evict failed promises so retries remain possible.
- Forbid generic user-facing errors such as “Could not complete registration.” Map known failures to localized explanations that name the affected field or operation and give a useful next action. When the cause is unavailable, state what could not be verified and tell the user how to retry or recover. Keep internal diagnostics in structured logs.
- Decode entities and interpolate placeholders in a single pass each; inserted values remain opaque data. Use the existing localized catalog and explicit fallback policy rather than recursive replacement or hardcoded messages.
- Reuse uniform cryptographic sampling for shuffles and selections. Reject out-of-range samples instead of reducing arbitrary random integers modulo the range.

### Verification and documentation

- Test observable behavior through real registered flow execution and public-contract fakes. Source-only assertions are supplemental; they cannot prove a capability works. Never use silent no-op runners, unrelated tests or altered assertions to hide failures.
- Keep executable test fixtures static and configurable values in data files. Load actual module exports through explicit dependency boundaries instead of generating executable source, rewriting exports or evaluating symbol names.
- Read the linked review and search existing reuse before patching. Batch independent checks; rerun passed checks when relevant code changes or unresolved evidence warrants it. Compare type diagnostics against the same base revision to distinguish existing failures from regressions.
- Distinguish source fixes, passing local regressions, completed security jobs and confirmed alert clearance. Do not claim a clean CodeQL result from an older run or job completion alone.
- Check cold/direct navigation, repeated SPA mounts, disabled/uninstalled providers, admin/user permissions, pending/approved requests, transactional failures and dictionary/card duplication.
- Keep versions, manifests, lockfiles, dependency ceilings and all four localized documents/changelogs synchronized. Document capabilities, constraints and lifecycle behavior accurately. Regenerate and verify provider package hashes after the final edits.
- Avoid raw provider payloads in UI, unsafe error metadata and silent catches. Use appropriate user-facing errors and structured safe logs.
- Route browser, worker and server diagnostics through the logging gateway. The gateway alone chooses browser-console and server outputs; only its own initialization may use a direct console fallback. Use stable diagnostic event identifiers and safe structured metadata for error and fatal logs. Review every changed browser, worker, server and CLI error log for hardcoded prose, including logging-gateway initialization and fallback output. Keep human-facing explanations in the relevant localized resources. Test the gateway boundary, output policy and lifecycle cleanup.

### Evidence and representative reviews

These durable preferences derive from the maintainer’s Cognis PR reviews and Study feedback. The [complete original instruction revision](https://github.com/Cognis-Labs-HQ/Cognis/blob/103c154ba05da7f3198b3739011c2b1110514c34/.github/copilot-instructions.md) preserves their original context and source-linked review archive. GitHub is the portable source of the feedback; do not assume a historical workspace archive exists. Use the original revision to recover review context, not to revive rules superseded by the current ctx-only, documentation or no-comments policy. All ten original representative reviews and subsequently added source-linked lessons remain standing precedents.

Representative source reviews:

- [#226: duplication, test integrity, size and spacing](https://github.com/Cognis-Labs-HQ/Cognis/pull/226#pullrequestreview-5453771603)
- [#196: no convenience changes to core/router](https://github.com/Cognis-Labs-HQ/Cognis/pull/196#pullrequestreview-5273631083)
- [#172: immediate disable cleanup](https://github.com/Cognis-Labs-HQ/Cognis/pull/172#pullrequestreview-5000121369)
- [#128: prevent spurious newline removal](https://github.com/Cognis-Labs-HQ/Cognis/pull/128#pullrequestreview-4814252284)
- [#106: shared search conventions](https://github.com/Cognis-Labs-HQ/Cognis/pull/106#pullrequestreview-4770189279)
- [#99: gateway and adapter CLI ownership](https://github.com/Cognis-Labs-HQ/Cognis/pull/99#pullrequestreview-4750770814)
- [#80: explicit reuse dependencies](https://github.com/Cognis-Labs-HQ/Cognis/pull/80#pullrequestreview-4727685799)
- [#62: split files without gaming limits](https://github.com/Cognis-Labs-HQ/Cognis/pull/62#pullrequestreview-4719732992)
- [#54: ctx integration and proportional changes](https://github.com/Cognis-Labs-HQ/Cognis/pull/54#pullrequestreview-4444490335)
- [#8: retain lessons for future work](https://github.com/Cognis-Labs-HQ/Cognis/pull/8#pullrequestreview-4351935184)

- [#606: subject-directory file naming](https://github.com/Cognis-Labs-HQ/Cognis/pull/606#pullrequestreview-6589812118): Group related files in subject subdirectories, not repeated filename prefixes: `thread/dom.js`, `thread/data.js`, not `thread-dom.js`, `thread-data.js`. Omit redundant path context; do not split arbitrary compounds. Use the same rule for tests and fixtures and update callers and discovery paths without aliases.

Apply [GitHub's review customization guidance](https://docs.github.com/en/copilot/tutorials/customize-code-review) for concise concrete review criteria. Preserve source-linked examples and their practical acceptance cases instead of copying whole historical conversations into product documentation.

## Session startup and efficient validation

Use Node.js 24 or newer, the repository's package scripts and `rg` for targeted source discovery. Install missing tools once. Do not reinstall tools or project dependencies on every change. When dependencies are absent or the lockfile changes, run `npm ci --ignore-scripts` for a clean locked install, then use existing scripts.

Before editing, identify the exact branch/base, owning component and actual problem, read relevant source, tests, owner specifications and detailed guidance, then plan the smallest correct change using existing capabilities, flows, Composer/router components and public contracts. Preserve unrelated working-tree edits.

Run focused regression tests, lint, typecheck and documentation checks before builds. Stage new files for `npm run check:comments -- --base <PR-base>`. Batch independent checks and rerun prior passes only when their inputs have changed or evidence requires it. Use the actual installed/runtime/browser entrypoint when relevant. Do not spend GitHub Actions minutes until local changes are finalized. Compare the same base revision when diagnosing existing errors. Inspect the complete final diff and record exact validation, limitations and provenance; no merge or deployment without authorization.
