# Technical Reference

The HTTP host dispatches registered routes and serves component discovery and versioned documentation.

## Interfaces

`GET /api/v1/system/healthcheck` is the lightweight liveness probe. `GET /api/v1/system/health` includes component health. `GET /api/v1/ui/capability-providers` filters providers by session and declared access; anonymous callers receive explicitly public providers without a role policy.

Documentation methods, response fields and language selection are specified by the [server reference](/docs/components/api/technical). Domain endpoints are owned by [Auth](/docs/gateways/auth/technical), [Calendar](/docs/gateways/calendar/technical), [Share](/docs/gateways/share/technical) and their peers.

## Configuration

The source runtime reads `PORT` (default `3000`) and `LISTEN_HOST` (default `0.0.0.0`). `COGNIS_GATEWAYS_ROOT` and `COGNIS_ADAPTERS_ROOT` override discovery paths. Container settings and connection fields are described in [DevOps](/docs/devops/technical); database driver configuration belongs to [DB](/docs/gateways/db/technical).

## Behavior

Bootstrap loads registered gateway routes and UI descriptors. Core routes dispatch HTTP requests; domain owners implement validation, persistence and authorization. Browser discovery is session-sensitive and is refreshed on identity changes. Public liveness does not execute slow optional health contributors.

Component-declared session GET responses handled by the read cache include `x-cognis-read-source: live` only for the call that starts its transport read, `shared` for a call that joins an already-started in-flight read, or `cached` for a saved or component-restored result. A shared response does not establish a new read boundary; a later call that starts another transport read is `live`, even if its payload is identical. The marker follows the actual result, not the connection state at completion. It leaves the existing response status, headers and projected payload unchanged. A cache consumer can observe the same per-call provenance through the optional fifth argument: `read(key, load, canCache, refresh, onSource)`. The callback receives `live`, `shared` or `cached` on success; ordinary reads still return their original values. Cached foreground reads retain their source even when background revalidation finishes. Older or explicitly replaced snapshots remain `cached`, including when returned to a caller that joined an in-flight read. Snapshot metadata shares the existing bounded cache, account/session invalidation and owner cleanup.

Undeclared requests, guest credentials, explicit Authorization headers and `bufferOffline: false` bypasses return the original Response unchanged. Status-zero error or opaque Responses also pass through unchanged without an added marker. Managed HTTP error subscribers receive independent body streams. These values describe the client read outcome, not a server revision or an authorization decision; existing ownership and access checks still apply.

### Administration Decisions

Component Disable dialogs put neutral Cancel first and use a danger-styled Disable action. Enable remains constructive. Cancel, the close control and Escape leave component state unchanged. Pending controls cannot start the same operation again; leaving the component view, replacing the Administration page or changing the active session cancels unsubmitted work. Already submitted requests cannot be undone. A rejected request stops dependent changes. If a result is uncertain or a later refresh fails after accepted changes, the affected control remains unavailable until Administration is reloaded to read current status. Dirty-section navigation keeps Stay neutral and Discard and Leave destructive; only the latter removes the draft.

Individually locked adapters remain managed by their gateway. Gateway actions do not submit individual changes for them or offer them as adapter Enable choices.

## Security

Bearer/session claims and route policy are checked before protected work. Roles alone do not replace resource checks. Credentials, private payloads and authorization decisions must not appear in public documentation or diagnostic URLs.

## Reference

- [src/api/main.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/main.ts)
- [src/api/server.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/server.ts)
- [src/api/reuse/route-registry.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/reuse/route-registry.ts)
- [src/api/routes/docs/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/routes/docs/index.ts)
