# Technical Reference

The public interfaces and operational rules of Email Delivery.

## Interfaces

Adding an email address, resending a verification code and testing the adapter support `Prefer: respond-async`. If delivery takes more than ten seconds, HTTP 202 returns `data.operationId`. POST only `operationId` to the same endpoint using the same account. The final response carries the original outcome, watch token when applicable, and cooldown headers. Polling stops after 60 seconds of inactivity. Completed queue entries release message bodies, attachments and configuration.

### SMTP Contract Ownership

SMTP declares its email-purpose, delivery, policy and factory contracts during its own bootstrap. Runtime definitions live in `contracts/declarations.ts`; optional public action types live in `contracts/action-delivery.ts`. The notification gateway does not declare these provider APIs. It retains generic sender and delivery-receipt types. Other adapters use the same host registration mechanism without adding Core files.

## Configuration

Configure `COGNIS_SMTP_HOST`, `COGNIS_SMTP_PORT` (587), `COGNIS_SMTP_FROM`, optional `COGNIS_SMTP_USER`/`COGNIS_SMTP_PASS` and `COGNIS_SMTP_SECURE` (`none`, `starttls` or `tls`). Sender name, EHLO host, certificate policy, authentication policy and verification-code length use the existing adapter settings. Tests may supply a configuration override, retained with the queued message.

**Code Length** sets the number of digits for email verification and Email Code TFA setup and login. SMTP stores an integer from 4 to 10 (default 6) and clamps out-of-range values to the nearest limit.

## Behavior

The SMTP notification adapter delivers registered email actions and owns the code-length policy shared by email verification and Email Code TFA.

Settings and Users stop verification polling when the view closes or the email provider unloads. Closing the adapter editor or leaving Administration stops test polling and suppresses late test notifications. This does not recall mail already accepted by the server.

### Email purpose registration

SMTP owns action registration, rendering and queues. Register `notify:registerEmailPurpose` with a local identifier and an action function that builds the message from variables. Gateways, adapters and external modules register only within their own bootstrap scope; identifiers include the owner. Auth, Registration, TFA and Share own their message content. SMTP has no list of application-specific purposes.

```js
const registerPurpose = ctx.getCapability("notify:registerEmailPurpose");
const purpose = await registerPurpose("digest", (variables) => ({
    subject: variables.subject,
    body: variables.body,
}));
const sendEmail = ctx.getCapability("notify:sendEmail");
await sendEmail({ purpose, recipientEmail, variables });
```

### Bootstrap and Channels

Every `notify:sendEmail` call supplies an existing purpose and variables. There is no `templateId`. Missing or unknown purposes are rejected, and asynchronous actions are checked again before enqueueing. Registration closes on bootstrap completion, failure or timeout. Gateway completion hooks run under the same owner after providers bootstrap.

Notification categories use the existing `notify:registerCategory` capability. SMTP creates a queue during registration and returns a bound delivery handle to the gateway. The gateway remains sender-neutral. No send creates or infers a purpose; direct SMTP sends require an explicit registered purpose.

Gateway disable and module unmount dispose owned actions and pending deliveries. Re-enable restores fresh queues without replaying cancelled mail. Shared categories stay active while another registered owner remains active. Disabling the SMTP sender also closes its sessions and cancels pending delivery; re-enabling restores only registrations that still exist.

Each queue keeps completed delivery receipts in memory for its lifetime. The receipt from `notify:sendEmail` distinguishes queued messages from delivered messages. Independent queues run concurrently. The default cooldown applies per normalized recipient within a queue.

Each purpose can deliver up to four messages concurrently. Ordinary mail stays in order for each recipient. Set `interactive: true` on `notify:sendEmail` to wait for SMTP delivery and reject a duplicate before enqueueing. A stable `cooldownScope` separates independent resources such as different shares. A successful delivery starts the 15-second interval. A failed attempt releases its slot immediately. HTTP controls read `RateLimit-Reset` on success and `Retry-After` on 429 responses, both in seconds. An in-flight duplicate can check again after one second.

The gateway calls `testSender(senderId, recipient, config)` to invoke the sender’s `test(recipient, config)` method. Bootstrap, channel and lifecycle hooks are optional.

### Verification code policy

SMTP exposes the current value through its public `notify:emailDeliveryPolicy` version 1 contract, together with `minimumIntervalMs`. Consumers read that policy whenever they issue a new code. Saving a new length affects subsequent codes, including replacement codes issued by resend. Already-issued codes retain their original length until used, replaced or expired; changing the setting does not reinterpret them.

Extensions obtain the length from `notify:emailDeliveryPolicy().codeLength`. Deploy the Notification gateway and its SMTP and Email Code TFA adapters together so consumers and the policy owner use the same contract.

If the SMTP policy owner is absent, disabled or unconfigured, new email-verification and Email Code TFA challenges fail explicitly. Consumers do not substitute their own code-length default.

### Factories and Recipient Theme

`notify:emailTemplates` provides `blocks`, `compose`, `registerFactory`, `bindFactory`, `listFactories` and `render`. Built-in factories are `standard`, `code`, `action` and `digest`. During bootstrap a module can register its own factory with `id`, `labelKey`, `stringsBaseUrl`, typed `options` and a `render(message, { theme, variables, options })` callback. The returned ID includes the owner. Register a purpose with `{ factory, options }` as the third argument. Option schemas support required values, defaults and choices; unknown or invalid values are rejected before queue creation. Factories compose paragraphs, headings, codes, lists, tables, dividers and HTTP(S) action links. All text is escaped, and shell interpolation is single-pass. HTML and plain-text alternatives share the same content. Branding, logo, preheader and footer are configurable. Rendering uses the receiving account’s saved `ui-preferences.mode`; unknown recipients or missing preferences use light mode. Caller-supplied theme metadata cannot override the recipient. Disable or failed bootstrap removes factories and rejects in-flight results from revoked owners.

```js
export async function registerReport(ctx, heading) {
    const templates = ctx
        .getCapability("system:contracts")
        .resolve("notify:emailTemplates", 1);
    const factory = await templates.registerFactory({
        id: "report",
        labelKey: "module.example.report",
        stringsBaseUrl: "/static/modules/example/languages",
        options: {
            heading: {
                type: "string",
                labelKey: "module.example.heading",
                required: true,
            },
        },
        render(message, { options }) {
            return templates.compose(message, {
                blocks: [
                    templates.blocks.heading(options.heading),
                    templates.blocks.paragraph(message.body),
                ],
            });
        },
    });
    const purpose = await ctx.getCapability("notify:registerEmailPurpose")(
        "report",
        (variables) => ({ subject: variables.subject, body: variables.body }),
        { factory, options: { heading } },
    );
    return purpose;
}
```

#### Readable Email Text

Email content uses a block container instead of nesting paragraphs around generated blocks. Paragraphs, codes, list items and table cells carry explicit theme colors; dark-mode footer text and light-mode links have readable contrast.

### Share Delivery

SMTP configuration tests can run while the sender is disabled without enabling ordinary delivery. Tests use a dedicated bootstrap-owned diagnostic queue and a staged flow; gateway shutdown cancels that queue. Empty password overrides retain the concealed stored password. Diagnostic logs include safe transport error codes and protocol response codes without credentials or server response text.

### Lifecycle Boundaries

SMTP connection establishment and TLS negotiation each have a thirty-second deadline. A stalled connection is destroyed rather than leaving the diagnostic request pending. Direct TLS and STARTTLS use the configured hostname for TLS identity and DNS-name SNI; IP addresses are not sent as SNI names.

#### Typed Delivery Contracts

SMTP queue entries retain their required subject through delivery and retries. TLS connection options carry the cancellation signal for direct TLS and STARTTLS; certificate policy, timeout handling and connection cleanup remain unchanged.

### Bounded challenge delivery

`notify:deliverEmail` version 1 accepts a registered purpose, recipient, variables, required `signal: AbortSignal` and an absolute millisecond `expiresAt`. It reuses the existing validate/render/enqueue flow and purpose queue. Admission returns `{ receipt, completion }`; `completion` resolves a terminal `sent` or `failed` receipt. Queued, rate-limited and sending receipts are not proof of delivery. Abort, expiry or purpose disposal cancels queued work and the active transport; a late transport result cannot overwrite failure. Ordinary `notify:sendEmail` keeps its existing deferred behavior. The default greylist policy permits two five-minute waits, but bounded deliveries stop at their earlier owner deadline. Mail already accepted by the remote SMTP server cannot be recalled. The queue checks the absolute deadline immediately before dispatch and again before recording success. A late result leaves the receipt failed and starts no cooldown, even if the expiry timer has yet to run.

### Account Email and Verification

SMTP owns the `user_emails` schema and address queries. Bootstrap contributes `notify:getPrimaryEmail`, `notify:getAccountIdByEmail`, `notify:isEmailRegistered`, `notify:hasVerifiedEmail`, `notify:upsertVerifiedPrimaryEmail` and `notify:provisionUserEmails` through ctx. Notification dispatch resolves account addresses only in the SMTP sender. Existing email records stay in their original table.

SMTP serves email management and verification under `/api/v1/notify`, the public `/verify-email` page and the browser provider `notify:emailClient`. The authenticated delivery-status response exposes only availability. When SMTP is unconfigured, existing addresses remain accessible and sending is unavailable.

Auth receives the `email` validation mode and the scoped `notify:smtp:email:add` and `notify:smtp:email:verify` onboarding operations. The adapter contributes its browser integration to `constructRegistrationUi`. Codes and links bind the account and address and use separate lifetimes. When SMTP is absent, required email verification remains unavailable, optional email controls are omitted, and non-email delivery and manual invitations continue.

A failed receipt may contain `transportFailure: true` only when the active sender operation itself rejects before its deadline. Queue cancellation, expiry and disposal never assert transport failure. Consumers must distinguish an actual transport failure from a queued or unconfirmed operation.

## Security

SMTP secrets are administrator-managed. TLS mode and certificate validation determine transport protection; verification mail must use its registered, lifetime-scoped purpose and the recipient's validated address.

## Reference

- [src/adapters/notify/smtp/manifest.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/notify/smtp/manifest.json)
- [src/adapters/notify/smtp/package.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/notify/smtp/package.json)
- [src/adapters/notify/smtp/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/notify/smtp/index.ts)
- [src/adapters/notify/smtp/bootstrap.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/notify/smtp/bootstrap.ts)
