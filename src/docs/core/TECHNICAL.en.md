# Technical Reference

Core defines ctx execution, component lifecycle and provider-neutral type contracts.

## Interfaces

`createCtx()` exposes capability registration/lookup and staged flows. `ctx.flow.exists`, `extend` and `run` operate on named flows; run results contain `data` and `stageResults`. `system:contracts` is the versioned runtime contract registry; domain owners define their contracts there. `AuthAccountStore`, `AccessRole` and `RoleAccessPolicy` are exported types, not automatically registered capability IDs.

### Public Type Contracts

The Core export provides one canonical `AccessRole` type. Module manifests declare optional `requiresCapabilities` alongside the capabilities they provide, and account listings expose the stable `accountId` used by account-scoped consumers. Component owners retain their names and localization metadata in UI provider descriptors.

File namespace definitions accept readonly `allowComponents` lists. Flow helpers accept an undefined stage-results collection without changing result selection or authorization.

### Gateway Bootstrap Failures

`GatewayRegistry.hasBootstrapFailure(id)` distinguishes a discovered gateway that failed to import or initialize from an optional gateway that is absent. The host records failures without creating executable registrations. Early registration, rollback, disable and re-enable do not clear this evidence; only a complete successful bootstrap does. Required gateway failures still abort startup. Invalid or missing manifests without a usable identity remain outside this signal. Policy consumers may honor deliberate administrative disablement while rejecting failed enabled initialization.

## Configuration

The host supplies stores and registries. Module manifests declare stable UUIDs, dependencies and entrypoints. Database transport configuration belongs to [DB](/docs/gateways/db/technical); role ordering and exact-role checks are defined in [Access Policy](/docs/acl-matrix/technical).

## Behavior

Gateway and module services load enabled contributions within owner scopes. Disposal removes owned registrations; failed bootstrap rolls them back. A flow executes its declared stages in order, collecting stage results for subsequent handlers. Module installation, enablement and removal follow the host’s module lifecycle rather than importing sibling implementations.

The database gateway reconciles installed schemas with the declarations owned by each component. Request handlers, gateways, adapters, modules and browser code consume the current contract.

## Security

Core lifecycle and structural contract resolution do not authorize a resource operation. The owner must validate the current account, role and resource before executing protected work. External modules receive scoped public contracts rather than unrestricted host internals.

## Reference

- [src/core/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/core/index.ts)
- [src/core/ctx/types.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/core/ctx/types.ts)
- [src/core/contracts/auth-account.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/core/contracts/auth-account.ts)
- [src/core/contracts/access-policy.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/core/contracts/access-policy.ts)
