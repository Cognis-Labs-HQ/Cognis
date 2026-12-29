# Shared leaderboards and module rewards

**Feature Branch:** engagement-scoped-summaries

## Keep standings and rewards separate by provider

External modules use provider-scoped engagement capabilities. The host sets the provider ID, prefixes evidence and badge IDs, and returns the saved receipt from `engagement:recordActivity`. The module calls `engagement:ledger.summary(participantId)` for its active XP and awards. Register achievement definitions during bootstrap. Removing the module releases definitions and preserves earned awards.

`engagement:leaderboards` creates an isolated ranking service with injected evidence, access checks, labels and snapshot storage. Study supplies practice events and classroom permissions and restores the existing study_leaderboard_state snapshot, including archived seasons.

## Pin earned badges and verify live guests

Practical procedures for Profiles and Posts. In Edit Profile, choose up to three earned badges. Only people who can see your full profile can see your selection.

For interactive resources, call `share:liveGuest(request, target)` with resourceType, resourceId and requiredCapability. Keep the returned subject and matches function on the server. Check membership on every action and discard the verifier when the seat ends. Revoking invitations blocks new admissions while seated guests still need their valid credential.

## Protect leaderboard evidence during concurrent play

Concurrent submissions cannot score the same evidence twice for a definition and criterion. Failed invalidation saves preserve confirmed standings until a retry succeeds.

## Retain live sessions during brief connection loss

The host can suspend an opted-in mounted live page without discarding its session. Content is hidden and inert until shared recovery completes; offline navigation and access remain unchanged.

## Admit signed-in players without turning them into guests

Signed-in participants retain their account, including for public live links. Share verifies a short-lived account-bound admission; anonymous visitors continue using scoped guest credentials.

## Erase rewards when an account is deleted

Confirmed account deletion removes the host-owned engagement records and in-memory rewards. A replacement account cannot inherit deleted XP, awards or boosters. The operation waits behind in-flight record writes and the database erases snapshot chunks atomically.

## Report the actual invitation update result

The Share update route reads the canonical persistence result even when an optional resource validation hook runs first and returns no result. Successful label, expiry and permission changes return the updated token instead of a false 404.

## Keep valid guest seats after link expiry

A live renderer may additionally declare `page.liveGuestAdmission: true` when the resource owns subsequent seat authorization through `share:liveGuest`. The browser ignores link-status 401, 403 and 404 responses and link-revocation notifications for that live guest. A 410 closure remains authoritative. The resource must verify its active membership and the current credential on every action and handle seat closure; static shares and other live renderers keep normal link monitoring.

## Authorized practice content

Server language providers may call `study:library:provider.readPracticeContent(actor, schemaId)` with the verified account ID and role. The result contains entries only from the current global, personal and readable class locations of that schema, including referenced hidden definitions, and canonical generated transformation nodes keyed by entry ID. The Library rechecks locations before returning, rejects stale reads across disable/re-enable and never grants class membership. Consumers must not publish private entries in global catalogues or shared rooms. The read runs through `study:library:practiceContent`.

Use `resolvePracticeForms(schemaId, records)` on that same provider to resolve supplied bundled base records with the registered schema, without reading any account data. This keeps public game packs on the canonical transformation path as well.

## Commits

- [a2462d5](https://github.com/Cognis-Labs-HQ/Cognis/commit/a2462d577f5f69abb882b8a91df541d30e67201a)
- [7a4ced5](https://github.com/Cognis-Labs-HQ/Cognis/commit/7a4ced5c800ca16c5ce8c33cfaa17d533a710b08)
- [bb00c46](https://github.com/Cognis-Labs-HQ/Cognis/commit/bb00c468737c86e0d9223f861d35b402329f93a8)
- [17db918](https://github.com/Cognis-Labs-HQ/Cognis/commit/17db91892c2ed5df8c68ecae5d097882f092988c)
- [1dd6a86](https://github.com/Cognis-Labs-HQ/Cognis/commit/1dd6a8676c0c1c9a7223d8670b64546972a28a9f)
- [8cd3790](https://github.com/Cognis-Labs-HQ/Cognis/commit/8cd37907e26f42ff8fa36ed893dfb80d641cff26)
- [320d99d](https://github.com/Cognis-Labs-HQ/Cognis/commit/320d99d1e176074c43e1246757abc3b4c75537ae)
- [253e031](https://github.com/Cognis-Labs-HQ/Cognis/commit/253e03183bd22576e243368da1b0cba5bed6681a)
