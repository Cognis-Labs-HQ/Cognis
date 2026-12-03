# Technical Reference

The public interfaces and operational rules of Notifications.

## Interfaces

### Delivery Contracts

Components use ctx capabilities rather than retaining the gateway implementation:

- `notify:dispatch` sends an envelope to the recipient's selected category senders and always-on senders.
- `notify:dispatchToRole` resolves account IDs and dispatches to a role.
- `notify:listSenders` returns public sender metadata. `requiresVerifiedEmail` declares an email requirement independently of the sender ID.
- `notify:registerCategory(id, label)` is restricted to bootstrap. Each participating sender creates a channel and returns a bound delivery handle. Shared owners retain the channel until the final owner is removed.

Provider contracts are exported from `@cognis/core`. Adapter bootstrap receives ctx capabilities and bounded host registration functions, without the concrete gateway. Provider tests delegate through `testSender(senderId, recipient, config)`.

Offline Mode and Broadcast share the top banner stack above the header. Offline Mode has priority, cannot be dismissed and offers Recheck Connectivity and Refresh after recovery. Broadcast acknowledgement, audience and scheduling policies remain enforced independently. Banner backgrounds and collapsibility are configured through the shared banner capability.

### Provider-owned Contracts

Notify owns transport-neutral sender and delivery-receipt types under `contracts/`. Provider-specific runtime declarations and optional action types belong to the contributing adapter. Providers supply configuration schemas, translations, conditional fields, configured-secret metadata and test fields; the gateway forwards them without assuming a transport. Email delivery and factory capabilities exist only when an adapter provides them.

Adapter contract registration follows [the shared gateway bootstrap contract](/docs/gateways).

## Configuration

Sender adapters own transport settings and diagnostic tests. Accounts select category senders in Settings; always-on senders remain active independently of those selections.

## Behavior

### Notification Gateway

The gateway brokers notifications through optional sender adapters. It does not require an email transport. Adapters export `createNotificationSender()` and own their configuration, connections, queues and test delivery. In-app senders can remain available when email delivery is absent.

### Lifecycle

Disable and unmount revoke owned registrations and pending delivery. Re-enable restores fresh channels without replaying cancelled messages. Other owners of a shared category remain active. Async message actions cannot enqueue after their registration is disposed or replaced.

### Share Delivery

Administrator configuration tests are available before a sender is enabled. Testing does not activate normal delivery; each provider owns its diagnostic transport and cleanup.

### Optional Email Provider

Browse and edit email addresses through the optional `notify:emailClient` capability. Settings, Users and notification preferences resolve it through ctx. See the [SMTP technical reference](/docs/adapters/notify/smtp/technical) for the address store, verification routes and Auth integration.

Registration validates guide titles and steps against the gateway's own catalog before making guides available. English, German, Indonesian and Japanese are supported; missing or empty preferred-language values use the same English key. Missing English text remains an explicit translation error. Registering guides on another dashboard page does not navigate to Settings or Administration.

## Security

Email verification binds account ID and address. Missing delivery does not waive validation policy; purpose registration is bootstrap-scoped and disposal prevents late messages from entering a cancelled delivery lifetime.

## Reference

### Technical Specification

| Page / surface                          | Guide                    | Access         |
| --------------------------------------- | ------------------------ | -------------- |
| `/settings` · `#notif-matrix-container` | Notification Preferences | Signed-in user |
| `/administration` · `#notifications`    | Notification Delivery    | Administrator  |
| `/administration` · `#broadcasts`       | Broadcast Administration | Administrator  |

See the [shared contract](/docs/adapters/social/messages/technical) for this behavior.

Optional test-delivery and publication controls are included only while available; repeated test buttons use one visible target.
