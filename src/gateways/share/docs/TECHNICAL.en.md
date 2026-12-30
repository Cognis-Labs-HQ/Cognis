# Technical Reference

The public interfaces and operational rules of Sharing.

## Interfaces

For interactive resources, call `share:liveGuest(request, target)` with resourceType, resourceId and requiredCapability. Keep the returned subject and matches function on the server. Check membership on every action and discard the verifier when the seat ends. Revoking invitations blocks new admissions while seated guests still need their valid credential.

A live provider can approve direct access for verified account requesters. After the link, password, content requirements and live renderer are confirmed, Share records a 60-second account-bound admission. Call `share:liveAccount(request, { shareId, resourceType, resourceId, requiredCapability })` before admitting that account. It verifies the current session and unchanged active Share record; no guest credential is substituted. Subsequent actions require resource-owned membership and current account authentication. The live link is admission-only, not the lifetime of an admitted seat. For confirmed live account admissions, the Share page mounts the resource renderer with its Share context instead of redirecting to a generic destination. Invitation monitoring does not replace the resource's membership checks.

The Share update route reads the canonical persistence result even when an optional resource validation hook runs first and returns no result. Successful label, expiry and permission changes return the updated token instead of a false 404.

A live renderer may additionally declare `page.liveGuestAdmission: true` when the resource owns subsequent seat authorization through `share:liveGuest`. The browser ignores link-status 401, 403 and 404 responses and link-revocation notifications for that live guest. A 410 closure remains authoritative. The resource must verify its active membership and the current credential on every action and handle seat closure; static shares and other live renderers keep normal link monitoring.

### Shareable Manifest Contract

Shareable components declare a `share` block in their manifest with `shareable`, `mountScriptUrl`, `stringsBaseUrl`, and `guestApiScopes`. The share page prioritizes `mountScriptUrl` so shared resources can mount real page components instead of static cards.

### Delegated access contract

`share:resolveDelegatedAccess` accepts guest claims plus a target `resourceType`, `resourceId`, and `requiredCapability`. Share resolves the token's original resource and runs `resolve-share-delegated-access` with `{ source, target }`. A source-resource hook may authorize only by returning the exact source and target identifiers, a non-empty `sourceCapability`, and `allowedCapabilities`. Share independently verifies that the original token grants `sourceCapability`; mismatched identifiers or capabilities fail closed. Target components never import or name the source provider.

## Configuration

Shareable manifests declare renderer and guest API scopes. Each share records permissions, recipients, expiry and optional protection; method adapters own their input pages.

## Behavior

With `poll: true`, the share email endpoint returns HTTP 202 and `data.operationId` if the batch is still pending after ten seconds. POST only `operationId` to the same endpoint to continue. Each request checks the authenticated owner and share. The final response reports the sent count or `error.failedRecipients`. The server discards the in-memory operation after 60 seconds without a poll. Requests without either field remain synchronous.

After the first final response, the same owner can retrieve that result for 60 seconds using the same operation ID. Retries share one delivery and never extend this deadline.

Each rejected share email produces a `share_email_delivery_failed` error with the share ID, recipient index, failure category and optional retry delay. The separate information event counts successes and failures. Neither event includes the address or provider message.

Share runs `share:loadContent` after verifying the link and checking resource access. It returns outstanding requirements before asking for a link password. It issues guest credentials and returns content only after all requirements and password checks succeed. The `checkRequirements` stage receives `{ shareId, viewer, responses }`. Each hook returns `{ status: "allowed" }` or `{ status: "required", requirement: { id, challenge } }`. A failed check blocks the owner’s `load` stage. With no hooks the flow proceeds. An outstanding requirement returns HTTP 202 with `data.requirements` and no resource payload.

Share owns the content-loading flow. A failed bootstrap removes it, and re-enabling the gateway restores the flow with its active requirement hooks.

Cancelling a share requirement during in-app navigation leaves the share page in its pending state. Guest sessions skip account snapshots, profile preferences, account navbar plugins, and server delivery of browser diagnostics.

The browser runs `share:respondToContentRequirement` for each pending requirement. A matching `respond` hook returns `{ status: "ready", response }` or `{ status: "cancelled" }`. Share sends `requirementResponses` by POST as an object keyed by requirement ID. The server checks the current requirements again before granting access. The module that requires the response owns its presentation and validation.

Authentication reuses the resolved session for the same share and account identity. Concurrent requests share one resolution and password prompt; an unlocked guest keyring is reused. Leaving the share, switching accounts or revoking access invalidates pending or cached resolution. Cancellation and failed activation allow a later retry.

### Share browser client

Adapter navbar providers are declared by the owning adapter and follow its enabled state. Sender discovery uses `notify:listSenders`, without receiving the Notification Gateway implementation. Periodic Share maintenance stops on gateway disable and resumes on activation.

The Share browser client lets modules retrieve the current authenticated share-guest profile through the Share gateway's public browser contract.

### Share Delivery

See the [shared contract](/docs/adapters/study/flashcards/technical) for this behavior.

Guest Flashcard practice uses a temporary mode selection and disables account enhancements and persisted layout settings. It does not read or write account practice preferences.

### Lifecycle Boundaries

Share adapters may export `defineContracts(ctx)`. Share invokes this before constructing the method, using the shared contract registry and adapter-owned bootstrap scope. Invalid methods roll back their definitions and log safe failure metadata. Definitions follow gateway disable and reactivation.

See the [shared contract](/docs/adapters/study/flashcards/technical) for this behavior.

### Owned Browser Actions

Shared resources supply `page.mountScriptUrl` with an exported `mount(root, options)`. The mount receives the share context, localized strings and page cancellation signal. Missing entrypoints produce the localized renderer error.

### Overview

The Share gateway owns public share tokens for Cognis resources. It mints, lists, revokes, and resolves share links through canonical `ctx` flows so resource-owning gateways and modules can participate without importing share internals.

### Share Page

Shared resources open on `/share/:token`. The page uses the standard page composer with a minimal shell, a Cognis-branded header, and a renderer chosen by the resource-owning component.

While the resolved shared-content route remains active, both signed-in direct-access participants and guests may receive synchronized component windows without a new browser activation. Requests still pass the component-page broker's host-element and lifecycle validation.

After share authentication succeeds, the page invalidates any anonymous SPA-route discovery result before mounting the resource renderer. Component-window resolution therefore reloads the enabled component-page catalog with the active guest or account credentials instead of retaining an empty pre-authentication cache.

Guest component windows also receive the active Share context as a provider mount option. Embedded components can therefore preserve the guest session and use its delegated resource scope instead of treating the mount as an ordinary account-only page.

### Guest Sessions

When a share token is resolved, the Share gateway issues a short-lived guest access token (`purpose: share`) bound to that share record (`sub: share:<shareId>:<guestId>`). The share page temporarily swaps this token into `localStorage` so API calls made by mounted shared pages run as an anonymous guest session, then restores the previous token on unload. After the scoped guest token is active, the Share page loads host UI capability providers before importing the resource renderer, so shared components can consume declared capabilities such as profile-avatar rendering.

Share restores the saved account and ends the temporary keyring when Auth rejects the active guest credential. Restoration runs before account validation and requires that the same guest credential still owns the current session. The read-only `share:getGuestProfileForSubject` capability matches a stored subject to its temporary profile and returns only its display name and avatar key.

Anonymous guests never unlock an account keyring. Share activates the delivered guest keyring with its server-issued session material, keeps it unlocked without a user password for the guest session, and deletes its session-only encrypted vault when that session ends. Account keyring lookup and persistence remain available only when the visitor entered with a validated non-guest account session, including after a guest page refresh.

### Share Controls

Share records carry gateway-owned access controls: read/write permissions, typed recipients for in-app users, groups/classes, and email recipients, optional password protection, and a readonly watermark flag. The Share gateway exposes generic token create/update routes so modules request a share through `ctx` or `/api/v1/share/tokens` and do not own recipient delivery or permission editing. Readonly shares default to watermarking, while write-enabled shares clear that default unless a caller explicitly keeps it. The gateway-owned button renderer always pairs the canonical share icon with the localized Share label.

`PATCH /api/v1/share/tokens/:id` preserves `grantedCapabilities` when omitted and replaces it when an array is supplied; `[]` revokes every grant. Recipient, password and adapter restrictions still apply. Resource owners reconcile delivered access after updates and authorize requests against current grants.

### Share Method Adapters

The popup discovers sharing methods from Share gateway adapters and displays them as a method row. Link and User each own their input preparation and popup-page behavior, while history is filtered to the selected method.

### Expiry and Protection

Both built-in methods accept an optional exact expiry date and time. An empty expiry is unlimited; malformed nonempty values deny access. Direct-user authorization checks the current expiry on every access, including retained and password-unlocked grants. Password hashing and verification remain owned by the Share gateway. Resource components may provide Link access modes with method-specific permissions and granted capabilities.

### Recipient delivery feedback and password aliases

A share facilitator may return generic delivery feedback containing a translation key and component string base URL. The authenticated notification action displays that feedback before navigating to the delivered resource. After a protected token resolves, Share saves the verified password under both the opaque link token and the canonical share identifier so the receiving component can reuse it without prompting again.

### Resolution and revocation UX

The browser probes token resolution without opening the account keyring. Only a `401 password_required` challenge permits account-keyring restoration and a saved-password retry; `404` responses display the localized no-longer-existing share state. Every share revocation requires a confirmation popup before the delete request is sent.

### Component-window boundary

A mounted link-share page may programmatically spawn an otherwise valid component page. This authorization covers only the browser window operation. For API access, the Share gateway resolves delegation generically through the `resolve-share-delegated-access` flow: the source-resource owner proves its relationship to the requested target and declares the allowed target capabilities, while Share verifies that the guest token grants the required source capability and keeps the result bound to both resource identifiers. Share never hardcodes resource pairings or treats one resource share as another.

Share page startup checks the page abort signal after asynchronous preparation. Closing a guest page prevents late rendering; disabling Share cancels its maintenance lifetime so a pending expiry scan cannot send later notices.

### Typed Token Results

Share declares the token fields returned by issue, update and list capabilities, including metadata, expiry, recipients and granted capabilities. Bootstrap callbacks and structured query fixtures use explicit contracts. Owner checks and explicit empty capability revocation remain enforced.

Synthetic tests exercise persisted token results, denied owner updates and guest profile cleanup. Recipient, password, adapter and expiry checks retain their existing behavior.

### Credential Scope

Shared behavior: [Auth](/docs/gateways/auth/technical).

### Live Guest Sessions

A live resource provider sets `page.liveSession` on its share renderer and extends the `resolve` stage of `share:guestSessionStatus`. Share runs the stage for a verified guest grant with `{ resourceType, resourceId }`. A provider returns `{ closed: true }` when its live session has ended or only guests remain. Share ends the temporary guest session and offers sign-in or registration. Providers of static content omit the live-session contract.

Share refreshes the provider catalog when a link asks for a requirement. The optional `onSubmitted` callback runs after the server accepts the responses, including when link-password entry is the next step. A guest opening a different link starts with fresh credentials. An ended live share offers Sign In and Register.

## Security

### Security Boundary

Guest tokens are scoped to one share record, expire quickly (capped at four hours and never longer than the share token), and only unlock routes that explicitly validate share scope and capabilities. Mutating routes keep their existing user/session checks and reject share guests.

## Reference

### Technical specification

The client owns `/api/v1/share/guest-profile`, returns the original `Response`, and relies on the host API client for authentication and connection handling. Its provider is active only with the Share gateway, so dependent routes must declare `share:uiClient` when they require it during mount.

Browser components that render a Share action require `share:uiGateway` and call `mountTrigger(container, options)`. The gateway owns the localized icon-and-label markup, consequence styling, guest-session suppression, and teardown handle; consumers supply only their container and activation callback.

### Technical Specification

| Page / surface | Guide         | Access         |
| -------------- | ------------- | -------------- |
| `/shares`      | Sharing Guide | Signed-in user |

See the [shared contract](/docs/adapters/social/messages/technical) for this behavior.

An empty share list retains overview and filtering guidance while recipient and management stages are excluded from the total.
