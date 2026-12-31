# Technical Reference

The public interfaces and operational rules of Email Verification.

## Interfaces

Email Code TFA registers separate setup and login purposes through `notify:registerEmailPurpose`. It uses `notify:emailDeliveryPolicy` to read the delivery settings and `notify:sendEmail` to send codes.

## Configuration

- The Notification gateway’s SMTP sender must be configured and enabled.
- The SMTP owner must provide `notify:emailDeliveryPolicy` version 1, email availability and delivery through ctx. An absent, disabled or unconfigured owner causes new challenges to fail explicitly.
- The user account must have a verified primary email address.

The [SMTP notification adapter](/docs/adapters/notify/smtp/technical) stores **Code Length** (4–10 digits, default 6). Email Code TFA reads this setting through ctx.

## Behavior

A replacement code takes effect on successful delivery. If delivery fails or the resend is rejected, the previous code remains valid until it expires.

Code length and resend interval come from the current `notify:emailDeliveryPolicy` at issuance. Shared verification helpers generate cryptographically random digits. Saving a different length applies to subsequent challenges, including replacement codes issued by resend. Already-issued setup and login codes retain their original length until used, replaced or expired; a settings change does not reinterpret them. Input-length metadata describes the issued challenge, not a later policy value.

Challenge codes are stored in process memory. Restarting the app or disabling the method invalidates pending setup and login codes. Multi-instance deployments must pin requests to the same instance throughout a challenge window.

### Registration and Lifecycle

The adapter registers its code-message action during bootstrap through `notify:registerEmailPurpose` and sends through `notify:deliverEmail`. It owns registration, message content and challenge state; the TFA gateway supplies neutral adapter lifecycle hooks. Disabling the gateway cancels its SMTP queue and pending challenges. Re-enabling creates a fresh registration without restoring old challenges. Login presentation and language resources belong to this method.

### Bounded challenge delivery

SMTP TFA requires `notify:deliverEmail` version 1 through the public contract registry; there is no fallback to `notify:sendEmail` or an ignored optional flag. A newly admitted code replaces and cancels only its matching older delivery. Rejected admission preserves the prior code. Later delivery failure invalidates the candidate; explicitly resend while the owning attempt remains live to recover. Concurrent resends coalesce only for the same owner operation. Independent setup and login operations keep separate IDs and cancellation. Codes expire at the earlier of the owner deadline and 15 minutes, are single-use, and cannot be restored by a late callback. Queued and sent messages have distinct presentation. Deploy Notification SMTP 0.5.5, SMTP TFA 1.1.3, TFA 1.3.12 and Auth 2.2.11 together; alternative providers must implement the named contract before use.

For a sole configured delivery factor, the gateway requests `waitForDeliveryOutcome`. The existing polling operation waits for the terminal receipt without blocking the primary login response. Only a receipt marked `transportFailure: true` by the Notify sender can produce the internal current-failure predicate. Admission exceptions, cancellations, expiry and completion rejection are not proof. A newer delivery, an aborted lifetime, adapter deactivation or any successful delivery on that attempt invalidates the predicate. The TFA gateway, not this adapter, decides whether a fallback is eligible.

## Security

Challenges require a verified primary email and available delivery. Pending codes are process-local and invalidated on restart; do not place codes, passwords or challenge secrets in offline queues.

## Reference

- [src/adapters/tfa/smtp/manifest.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/smtp/manifest.json)
- [src/adapters/tfa/smtp/package.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/smtp/package.json)
- [src/adapters/tfa/smtp/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/smtp/index.ts)
