# Technical Reference

Messages defines private direct, group and classroom conversations, room-scoped encryption keys, delivery and history reconciliation.

## Interfaces

### HTTP API

Paths below are relative to `/api/v1/social/messages`. JSON responses use `{ data: ... }`, except the key acknowledgement (`204`, no body). Room operations require membership or the limited external authorization defined under Security.

| Method     | Path                                       | Input and result                                                                                                                       |
| ---------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| GET        | `/ping`                                    | Unauthenticated availability probe; `200 { data: { ready: true } }`.                                                                   |
| GET        | `/users/lookup?q=…&limit=…`                | Eligible recipient profiles with `canDirectMessage` and `requiresApproval`.                                                            |
| GET        | `/rooms`                                   | Account rooms, members, last message, unread count and access state.                                                                   |
| POST       | `/rooms`                                   | `{ handles, title?, kind? }`; `201` for a new room, `200` for reuse, or `202 { data: { requiresApproval: true, requestId, status } }`. |
| GET        | `/requests`                                | Incoming message requests with requester profile.                                                                                      |
| POST       | `/requests/:id/approve`                    | `200` with the direct room; only the recipient can approve.                                                                            |
| POST       | `/requests/:id/reject`                     | `200` with `{ status: "rejected" }`; only the recipient can reject.                                                                    |
| GET        | `/rooms/:id`                               | Room, enriched members, `isArchived`, `canSend`, `pendingRequest`.                                                                     |
| PATCH      | `/rooms/:id`                               | `{ avatarKey }` for classroom rooms; teacher or admin membership required.                                                             |
| GET        | `/rooms/:id/messages?before=…&limit=…`     | Message records, sender, delivery, read and reaction metadata; `pendingRequest` alongside `data`.                                      |
| POST       | `/rooms/:id/messages`                      | `{ ciphertext, iv, authTag?, contentType?, operationId? }`; `201` with persisted message.                                              |
| POST       | `/rooms/:id/messages/:messageId/reactions` | `{ emoji, active? }`; sets explicit boolean state or toggles when omitted; returns `{ active }`.                                       |
| POST       | `/rooms/:id/read`                          | `{ readAt? }`; monotonically advances the receipt time.                                                                                |
| GET / POST | `/rooms/:id/typing`                        | Other active typers; update with `{ typing, ttlSeconds? }` (default 8, range 1–30 seconds).                                            |
| POST       | `/rooms/:id/members`                       | `{ handle }`; room owner/admin.                                                                                                        |
| DELETE     | `/rooms/:id/members/:handle`               | Self-leave or owner removal.                                                                                                           |
| POST       | `/rooms/:id/key-contribution`              | `{ keyContribution: { id, value, metadata } }` for keyring delivery.                                                                   |
| POST       | `/rooms/:id/key-contribution/acknowledge`  | Acknowledges durable key delivery.                                                                                                     |
| GET / POST | `/emoji-usage`                             | Account's frequent emoji (`limit`); increments with `{ emoji }`.                                                                       |

Requests use authenticated user sessions except `/ping` and the explicit external grant. Common errors include `400 bad_request`, `403 forbidden` or `not_member`, `404 not_found`, `409 invalid_state`, `chat_archived`, `delivery_conflict`, `room_key_already_delivered`, and `503 flow_unavailable`. Invalid operation IDs and read times return `400`.

### Capability contracts

| Capability / flow                                                 | Contract                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `social:messagesUiClient`                                         | Browser: `listRoomMessages(roomId, options)` (50 latest server records), `openPrivateRoom(payload, options)`, `sendRoomMessage(roomId, input)`. Returns original `Response`; encodes room ID, sends JSON on writes and forwards access options. |
| `social:messages:resolveGroupChatUrl`                             | `{ usernames, title?, createdByAccountId?, allowSingleMember?, reuseExisting?, roomId?, source? }` → `{ roomId, url, reused }`.                                                                                                                 |
| `social:messages:sourceBinding`                                   | `bind(input)` / `release(input)`; `input = { roomId, actorAccountId, sourceType, sourceId }`.                                                                                                                                                   |
| `social:messages:resolveRoomMembership`                           | `{ roomId, requesterAccountId }` → `{ authorized, memberAccountIds }`. Only a non-archived member receives active account IDs.                                                                                                                  |
| `social:messages:deleteChatroom`                                  | `{ roomId, actorAccountId }` → completion; permanently deletes room and dependent records if authorized.                                                                                                                                        |
| `social:messages:appendRoomEvent`                                 | `{ roomId, actorId, eventType, subjectAccountId, subjectHandle?, subjectDisplayName?, details? }` → persisted room event.                                                                                                                       |
| `social:messages:authorizeExternalRoom`                           | `authorize` stage receives `{ request, roomId, source, operation }`; exactly one matching grant authorizes access.                                                                                                                              |
| `social:messages:resolveExternalAuthors`                          | `resolve` stage receives `{ roomId, source, subjects }`; returns matching author records with `subject`, `displayName`, optional `avatarKey`.                                                                                                   |
| `messages:formatRoomEvent`                                        | Browser formatting flow; `format` providers supply localized `data.text` for owned event types.                                                                                                                                                 |
| `messages:compose-room-actions` / `messages:activate-room-action` | Browser extension flows for contributed room controls and their activation; `placement: "after-header"` displays a banner below the thread header.                                                                                              |

The browser capability is resolved through `uiCtx`; server integrations use the published context capabilities and flows, not adapter internals or direct database access. Browser providers register owned actions through `ui:scopedActions`. Bound handles are valid only for the enabled provider lifecycle.

## Configuration

- `DATA_ENCRYPTION_KEY` is the deployment's persistent server secret used to wrap room keys. Without a configured secret, the process-local fallback is not recoverable on restart.
- Social Gateway, Messages adapter and their declared dependencies must be enabled. Runtime capabilities are unavailable when their owner is disabled.
- Appearance and message templates use account preferences; styles are default, speech-bubble and IRC. The keyring scope is Social Messages.
- Offline navigation depends on the verified account/session, prepared UI assets and cached room list. Reading a thread requires cached encrypted history and an available key.

## Behavior

### Room lifecycle

Direct messaging requires visible unblocked profiles and mutual following or an approved pair-scoped request (administrator bypass applies where authorized). A request-only response does not create a room. Approval creates or resolves the direct room, key and memberships; rejection closes the request. Archive state prevents posting to an archived direct room. The remaining participant retains history when the other leaves; opening a subsequent conversation can create a new direct room. Relationship flags are published by the Social Gateway at `GET /api/v1/social/users/:handle/relationship`.

Group resolution normalizes and deduplicates handles and requires two resolved accounts by default (one with `allowSingleMember`). A supplied existing `roomId` takes precedence over exact-member reuse; a missing supplied room or `reuseExisting: false` creates a group. Existing room titles and membership are not replaced by the resolver. New groups initialize key and members before binding the source; setup failure deletes the partial room, and cleanup failure is propagated.

Source identity is the exclusive pair `{ sourceType, sourceId }`. A creator or member can bind an unbound room; repeated matching binds are idempotent. Conditional updates arbitrate concurrent binds. A competing source receives `source_conflict`; release affects only the matching pair. Enabled administrators may release bindings. Deletion requires the creator, sole remaining participant or enabled administrator.

Membership changes persist together with passive `member_joined` / `member_left` events, using `application/vnd.cognis.room-event+json`. Providers contribute neutral event metadata and own localized rendering. The user picker uses shared search restricted to `category: "user"`, `typeFilter: "user"`. Notification category `messages` targets other members through Notify, with `actionUrl: /messages/<room-id>`; room mute and notification preferences suppress delivery. A replayed message does not repeat notification fan-out.

### Delivery and offline state

The `send-message` flow persists ciphertext, IV, optional tag and content type. `operationId` is an optional stable UUID used as the message ID; an identical retry returns the existing result, while a different sender, room or payload conflicts. History is sorted by descending creation time. The `before` cursor is exclusive, and the limit applies to persisted records. Pending incoming request histories are empty.

The account-bound offline buffer supports existing-room encrypted messages, explicit reaction states and read receipts; typing, room creation, membership/key administration and calls require connectivity. Message bodies are encrypted before buffering, and plaintext, keys and credentials are excluded from the buffer. Queued rows retain their stable operation ID and receipt times remain monotonic. The shared buffer applies its limits across components; authorization and consent are checked on replay (see [Auth](/docs/gateways/auth/technical)). Changing account/session invalidates work in preparation; same-owner online edits wait behind queued edits.

Draft ownership is room- and page-scoped. Only the submitted revision clears after acknowledgement or durable queuing; edits made during sending survive, and duplicate submission is blocked. A failed subsequent refresh cannot reclassify a successful mutation. Failed mutations do not retry automatically; current failures and read-status failures report localized feedback, while obsolete failures are ignored.

### History and rendering

The scoped browser client marks reads with `x-cognis-read-source`:

| Value    | Reconciliation authority                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `live`   | Newly transported response; may update metadata and establish deletion/coverage authority within the proven range.                   |
| `shared` | Subscriber to an existing transport; may fill an unloaded older prefix but cannot overwrite retained metadata or remove loaded rows. |
| `cached` | Stored or restored response; same restricted authority as `shared`. Empty cached history is not proof of server exhaustion.          |

Latest reads are ordered by publication/request identity; older latest results cannot replace newer state. Explicit history pages merge by message ID. Only server records determine page fullness and the cursor; full pages cannot prove absence for omitted rows at their oldest tied timestamp. Backfilling live gaps precedes publication. Acknowledged reactions and remote reads share per-view ordering; newer per-message metadata survives old reads. Queued projections have independent order and cannot be resurrected by stale responses or supersede acknowledged rows. Source-aware signatures permit a fresh response to reconcile metadata even when its payload matches a prior snapshot. No-op reads advance ordering, and coverage is coalesced relative to active reads and discarded when the relevant reads finish.

A thread view is bound to room, account, key, style and container. A mismatched render returns `{ obsolete: true }`; room-opening, action and refresh callers stop before further reads, read receipts, typing or error feedback. DOM reconciliation preserves unchanged text nodes, selection direction/offsets and cross-message selection across reaction, reader and incoming-message updates. Selected text changes use native selection behavior. Loaded earlier pages survive polling; scrolling preserves the first visible row and offset, or follows new messages near the bottom. Confirmed/queued reactions remain visible even if a targeted page refresh fails.

Keyed DOM reconciliation removes obsolete siblings before moving retained rows. Targeted patches invalidate ancestor markup snapshots; a sender avatar key change invalidates only its avatar slots, while read-receipt avatars are keyed by reader account, handle, display name and avatar key. Changed or removed reader keys rehydrate the affected avatar through the Profile renderer; unchanged reader avatars and selected message bodies remain intact. Outside explicit history prepend and bottom-follow mode, scroll compensation measures the retained row’s viewport offset after the DOM patch and adjusts only the offset difference, including browser anchoring. The full-thread renderer and reaction picker share reaction aggregation and hover markup; normalized emoji keys coalesce counts and reactor identities without changing the supplied reaction records.

The renderer treats HTML-like input as text, preserves supported Markdown and line breaks, wraps unbroken strings, and retains a full accessible room title. Composer owns compact sidebar layout and scrolling. The router signal scopes Composer, view updates and tutorial registration.

## Security

Message bodies use a server-issued 32-byte room key and client-side AES-GCM (12-byte IV; hex-encoded ciphertext includes the authentication tag unless stored separately). The database stores the ciphertext and IV directly; the room key, not the message body, is additionally wrapped by a scoped key derived from `DATA_ENCRYPTION_KEY` using `social:messages:room:<id>`. Neutral timeline events are JSON metadata rather than encrypted user messages.

This is not end-to-end encryption or forward secrecy: a server with access to its wrapping secret and database can decrypt room content. Room membership, sender identifiers, timestamps and ciphertext lengths are visible to the server. HTTPS protects transport; persistent secret management is required for recovery after restart.

Ordinary room keys are delivered through `chatroom:<roomId>:key`. Claim is permitted until the member acknowledges delivery; subsequent claims return `409 room_key_already_delivered`. Keyring unlock/validation governs decryption, and a cancelled unlock does not trigger a separate contribution prompt. Successful unlock refreshes room previews and the thread.

External access requires an authorization header, an exact bound source and exactly one matching grant with a nonempty `subject`, matching `sourceType` and `sourceId`; `displayName` is optional. The `operation` is `read` for history and temporary key delivery and `write` for sending. External key delivery is `no-store` and memory-only; room management, membership and reaction/typing operations remain account-authenticated. New external messages retain the granted name; older external subjects resolve through the author flow. Missing or ambiguous grants fail closed. Disabling Messages removes its authorization surface.

## Reference

- [HTTP route registration](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/routes/index.ts), [room routes](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/routes/room/index.ts), [request routes](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/routes/requests/index.ts).
- [Storage record types](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/store/types.ts) and [schema](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/store/schema.ts).
- [Browser client](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/client.js), [offline client](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/offline-client.js), [history merging](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/thread-data.js), [DOM reconciliation](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/thread-dom.js).
- The `messages` guide matches `/messages` and room subpaths for signed-in users. Its compact-picker and room-management steps require visible targets; see the [guide definitions](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/ui/guides.js) and [tutorial contract](/docs/tutorials).
