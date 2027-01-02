# Structure, documentation and delivery guidance

### Reusable code directories

Use `reuse/` as the name for any directory that holds cross-cutting utilities within a given layer or component family. Never name such a directory `shared/`, `utils/`, `helpers/`, or `common/` — these names are generic and do not express purpose. Each layer of the codebase that needs intra-layer sharing uses `reuse/` at its own root:

- `src/api/reuse/` — shared utilities for the API layer (e.g. token helpers, JSON parsing)
- `src/ui/reuse/` — reusable UI logic and components
- `src/ui/styles/reuse/` — shared CSS primitives

Promote code reactively: when writing a new feature in area B, if you notice similar logic already exists in area A, move it to `reuse/`, update area A to import it, and use it in area B. The threshold for promotion is any parameterisable snippet of 5 or more lines that provides distinct enough functionality to be worth a named function.

Files inside a `reuse/` directory must also be generically named for the reusable abstraction they provide. If a file name needs a feature- or adapter-specific prefix (for example `social-...`), it does not belong in `reuse/`; keep it beside that feature instead.

Any file that exists for one product surface (for example release-changelog popups or popup-only style bundles) is not true reuse and must live in a purpose-constrained directory outside `reuse/`.

Components, including adapters, may own a `reuse/` directory for parameterizable logic shared by multiple surfaces within that component. Keep single-surface logic beside its feature; reuse must reduce duplication rather than add forwarding wrappers.

DB adapters and the DB gateway must not own feature stores for other gateways/adapters (for example auth/profile/notify-specific stores). Feature-specific persistence code belongs to the owning gateway or owning adapter and is consumed through capabilities.

For every reusable module, document its public exports, parameters, return values, meaningful constraints and a concrete integration example where useful in the owning TECHNICAL reference. Use types, descriptive names and executable tests to express intent. Do not add JSDoc or equivalent source comments.

### Route file organisation

Route handler files live in subdirectories named after their domain, mirroring the `src/ui/app/` convention. Each handler is `index.ts` inside that directory (e.g. `src/api/routes/users/index.ts`, `src/api/routes/modules/index.ts`). Never place a route handler as a flat `*-routes.ts` file directly inside `routes/`.

Never use redundant prefixes or suffixes in file names when the directory path already provides the context. A file at `gateways/notifications.ts` does not need to be named `notification-gateway.ts`; a file at `routes/users/index.ts` does not need to live at `routes/user-routes.ts`; files inside `adapters/notify/smtp/` do not need the `smtp-` prefix. When a file would need a feature or adapter prefix to disambiguate it, that is a signal to place it in a subdirectory and give it a generic name instead (e.g. `message-builders.ts` inside `smtp/`, not `smtp-message-builders.ts` at a higher level).

When related files share a subject prefix, group them under that subject and drop the prefix: `thread/dom.js`, `thread/data.js`, not `thread-dom.js`, `thread-data.js`. Apply the rule to tests, styles and fixture groups as well as implementation. Do not add a directory repeating the parent, split arbitrary hyphenated names or create one directory per unrelated file. Keep owner and role boundaries meaningful; migrate every import, export, caller and discovery path with no forwarding aliases.

### Concise fixture and test paths

Do not check in redundant nested source-tree scaffolding or needlessly repetitive
paths. Store test fixtures in concise, purpose-specific layouts; do not mirror
`src/ui/public/pages/` or another project tree beneath an existing source-tree
fixture directory. When a test genuinely exercises production path resolution,
copy static fixture assets into the minimal required temporary layout using an
explicit data mapping. Keep executable fixtures static and preserve the actual
build/discovery behavior. Keep meaningful package, provider, and schema layout
segments when those segments are themselves the contract under test.

Group related tests by their descriptive subject instead of repeating a prefix
on every filename: use `src/tooling/tests/ui-build/entrypoints.test.js`, not
`src/tooling/tests/ui-build-entrypoints.test.js`. Reuse an existing subject
directory and omit context already supplied by its path. Do not split arbitrary
hyphenated names or add a directory that merely repeats its parent. Update every
caller, import, discovery rule, and configuration when moving files; do not retain
compatibility copies, aliases, or forwarding files to avoid those updates.

### Core contract file organisation

In `src/core/contracts/`, use domain subdirectories instead of feature prefixes in flat file names. For example, prefer `src/core/contracts/profile/media-flow-catalog.ts` over `src/core/contracts/profile-media-flow-catalog.ts`.

### Adapter directory structure

Adapters live under `src/adapters/<gateway-id>/<adapter-id>/`. For example, the SMTP notification adapter lives at `src/adapters/notify/smtp/`, and the MariaDB database adapter at `src/adapters/db/mariadb/`. This lets a gateway find all of its adapters consistently by scanning `src/adapters/<gateway-id>/`. Never nest an adapter under a flat path like `src/adapters/notify-smtp/`.

### Module directory structure

Runtime extension modules use one consistent root, whether installed for execution or authored in their own repository. Follow the canonical external module template: `manifest.json`, `routes.json`, `package.json`, `bootstrap.js`, `ui/`, and the module's own API entrypoint when it exposes server handlers. Put domain route implementations under `api/routes/<domain>/index.js`; features do not move host-owned routing or static resources into an extension.

Keep framework internals in their documented owner structure. Installed language content and other external packages do not belong in a hard-coded host source directory. Host discovers contributions via ctx and module lifecycle contracts; a feature remains removable without source edits to the host.

### Versioned manifests for gateways, adapters, and modules

Every gateway, adapter, and module must carry a `package.json` (or equivalent manifest) with a `version` field. Any change to the code, schema, or API within that component's scope must be accompanied by a version bump. This prevents silent drift between components that depend on each other. Use the versioned manifests and Administration as the authoritative installed versions; [the Versions topic](../../src/docs/versions/TECHNICAL.en.md) describes their contract.

Gateway bootstrap registration must derive its runtime version from the gateway's own `manifest.json`; never duplicate the version in a hardcoded registry value. Use `readGatewayManifestVersion(import.meta.url, manifestPath)` from `src/gateways/reuse/manifest-version.ts` during bootstrap and pass the returned version to `gatewayRegistry.register(...)`.

Version updates are atomic repository-wide changes. When bumping a component, update its version in every adjacent `manifest.json` and `package.json`, update `package-lock.json`, raise dependency specifications in every adjacent manifest or package that consumes the new version, and update affected localized version documentation and owner changelog entries where their version statements change. Run `npm ci --ignore-scripts` afterward to prove that the lockfile resolves only local Cognis workspaces and published external packages; an internal `@cognis/*` registry lookup means the version update is incomplete.

Component package dependencies on other Cognis components must use flexible tested-ceiling version ranges instead of exact pins. Use `<=<tested-version>` for every internal `@cognis/*` component dependency so newer installed components can be detected as potentially untested without blocking older compatible patch lines at install time. Runtime lifecycle surfaces must treat missing or disabled declared required dependencies as component errors, disable the affected component power control, and present a red exclamation warning with the expected and installed versions when the installed component is newer than the declared tested ceiling.

External-module provider-version reports are diagnostic metadata, not an enforced minimum or tested ceiling; use their actual dependency/capability contract. Required and locked components remain protected. Optional providers must not disable unrelated behavior. Do not bump component versions for documentation-only corrections that leave code/schema/API unchanged. Regenerate and verify affected package hashes after final edits.

### Branch and pull request names

Branch names may contain only ASCII letters, numbers, hyphens (`-`), and underscores (`_`). Pull request names may additionally contain whitespace. No other special characters are legal in either name.

### Changelog entries

Store changelog entries under `src/docs/changelog/` (one shared directory for all changelog files) instead of a root `CHANGELOG.md`.

Each pull request must add exactly one branch-named changelog set, consolidate all work and stacked-branch notes into that set, and never create extra sets for follow-up fixes, reviews or local branch renames. The pull request head branch is authoritative. Every pull request change must add changelog files for that PR in every supported app language (de, en, id, ja). Use the filename pattern `<branch-name-without-copilot-prefix>.<lang>.md` for each language (for example, branch `copilot/cleanup-strings-and-codebase` produces `cleanup-strings-and-codebase.en.md`, `cleanup-strings-and-codebase.de.md`, `cleanup-strings-and-codebase.id.md`, and `cleanup-strings-and-codebase.ja.md`).

Changelog entry structure is mandatory:

- `# ...` — changelog title (release summary title)
- `**Feature Branch:** ...` — the source branch, placed directly after the title; localize the label as `Feature-Zweig`, `Cabang Fitur`, or `機能ブランチ` in the corresponding language file
- `## ...` — one change point per heading (these are shown as dot-point summary items in release popups)
- body content under each `##` — full details shown on the changelogs page only
- `## Commits` — the final section containing a Markdown list of full GitHub commit links; localize this heading in each language file

Commit link labels use short references (for example, the first seven characters), never a full commit SHA; preserve the immutable full SHA in the destination URL.

Commit-list items must be contiguous: never place blank lines between commit links in a changelog's final commit section.

The final commit section is bookkeeping metadata, not a release-summary change point. Do not omit the feature-branch line or commit section merely because the title, change headings, and bodies are already present. Use `N/A` as the branch and leave the commit list empty only for changelogs that do not belong to a feature branch.

Every implementation commit whose work is described by the current pull request's changelog must ensure that the changelog's commit list links the immediately preceding implementation commit. When a user requests this provenance update immediately before implementation, finish the work with a dedicated final commit that changes only the localized changelog files to record the prior implementation commit; that bookkeeping commit must not add unrelated changes or link itself.

Translate each file into the language it represents — do not copy English text into non-English files (the same exceptions listed under i18n apply: brand names, universal technical acronyms, and the Latin tagline are language-neutral).

Do not append to or recreate a global monolithic changelog file. Existing changelog entry files in `src/docs/changelog/` are historical records and should remain immutable except for factual corrections.

### Component documentation contract

Repository contributor instructions and root-declared guidance companions are engineering instructions, not published application documentation. Their repository-relative links must resolve to existing source or guidance files; do not invent in-app routes or duplicate them into the four localized product-document bundles. The startup-guidance retention and link checks verify this separate contract. All other documentation remains subject to its established locale and pretty-link requirements.

Documentation must contain component-specific instructions verified against current source: methods, paths, configuration fields, defaults, permissions, persistence and integration limits. Do not treat a declared schema as a working transport implementation. Keep procedures in Usage and contracts in Technical; reject generic filler and broken source references.

GitHub source-file links must use the repository default-branch alias `blob/HEAD` (or `raw/HEAD` for raw files), never a commit, tag or named branch. These links follow current source even from archived documentation. Changelog commit links remain immutable provenance.

Documentation describes the current supported behavior. Do not append journal entries, implementation chronology, per-review notes, bug-fix headings or duplicated paragraphs. Revise the relevant section instead; record release history only in the single branch changelog set.

Before submitting documentation changes, read the full PR documentation diff in every locale alongside the surrounding headings. Check that each addition answers a reader’s question about the task or contract. Move procedures into Usage, link shared contracts to their owner, and group release notes by topic. Remove isolated descriptions of cosmetic fixes from reference pages.

Every component declares exactly `documentation.readme`, `documentation.usage` and `documentation.technical` in its owning manifest. These point to `docs/README.en.md`, `docs/USAGE.en.md` and `docs/TECHNICAL.en.md`. Every language, including English, uses its locale suffix: `.en.md`, `.de.md`, `.id.md` and `.ja.md`. Manifest paths identify the English member of a localized document family; readers must choose titles and all views using the active UI language before configured fallbacks.

- README is for non-technical readers: purpose, available tasks, access requirements, getting started and links to the other views. Do not include endpoints or implementation code. General product context and information that is neither user procedure nor developer reference belong in README/INFO.
- USAGE provides concrete CLI or procedural examples, prerequisites, expected results and troubleshooting. Do not invent commands or substitute generic assurances for procedures.
- TECHNICAL is a developer/API specification documenting public interface signatures, HTTP methods/paths and input/output/error shapes, types, configuration/defaults, permissions, lifecycle, invariants, data model and ownership; include concrete developer integrations with those contracts. Keep related facts together and link to their owner instead of repeating shared paragraphs. Do not write journal-like descriptions of changes, review responses, agents or validation. Source-verify facts against the current implementation, not declared schemas alone.

The exact localized H2 names and order are defined in `src/tooling/reuse/documentation/structure.json` and published as a complete role/language matrix in `src/docs/standard/TECHNICAL.<locale>.md`. Tests compare every published matrix with the schema so changes cannot silently leave the standard behind. Extra, missing, duplicate, reordered or empty sections and subsections fail validation. Begin with one nonempty H1 of at most 30 characters and an informative prose introduction. Use unindented ATX headings separated from content by blank lines; HTML and Setext headings are rejected. Comments cannot supply required content. Both backtick and tilde fences must balance, and headings must not skip levels. Info documents cannot contain implementation code under either fence syntax. Unsupported interfaces or settings require an explicit explanation of the actual boundary, not an empty section or template placeholder.

Core documentation is discovered by directory. Document basenames are case-sensitive: INFO, README, USAGE and TECHNICAL must be uppercase; lowercase and mixed-case variants fail validation. Each directory in `src/docs/` supplies `INFO.<locale>.md` for Info, `USAGE.<locale>.md` and `TECHNICAL.<locale>.md` in all four languages. Put an API topic in `src/docs/api/INFO.en.md`, never `src/docs/api.en.md`. Changelogs use their separate branch convention. Components continue to declare their own README/USAGE/TECHNICAL paths rather than depending on core discovery.

The Docs reader opens Info on a new topic and offers Info, Usage and Technical controls. One component version snapshots all three views atomically; view changes preserve that version. Tests enforce complete bundles, manifest pointers, localization, structural rules and core entry paths. Run `npm run check:docs`; PR CI additionally compares newly added changelogs to the head branch.

CSS `@import` statements must form a contiguous block, sorted alphabetically by target, with no blank lines inside and one blank line before ordinary rules. Preserve cascade behavior through the owning selectors and verify the renderings after ordering changes.

### User namespace

Use the `user:*` command namespace for account operations (`create`, `role`, `set-password`, `disable`, `enable`, `delete`). Expose user preference resets only via `user:preferences:clear`; avoid granular per-key mutations.
