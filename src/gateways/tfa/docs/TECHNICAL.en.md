# Technical Reference

The public interfaces and operational rules of Two-Factor Authentication.

## Interfaces

### Architecture

`src/gateways/tfa/gateway.ts` defines `CoreTfaGateway`. It keeps the adapter registry, delegates method-specific setup and verification to adapters, and centralises shared policy such as preferred-method ordering, recovery-code management, and global enforcement.

Bootstrap in `src/gateways/tfa/bootstrap.ts` performs this sequence:

1. Create `DatabaseTfaStore` and ensure the schema exists.
2. Discover adapters in `src/adapters/tfa/`.
3. Load persisted adapter configs.
4. Register API routes and adapter admin routes.
5. Register TFA-owned settings/admin UI surfaces.
6. Contribute TFA capabilities for auth and other gateways.

### Capability Surface

The gateway contributes these capabilities through `ctx.capabilities`:

- `tfa:getUserStatus(accountId)`
- `tfa:getLoginMethods(accountId, lifetime)`
- `tfa:verifyLogin(accountId, methodId, payload, lifetime)`
- `tfa:isSecondFactorEnabled(accountId)`
- `tfa:isSetupRequired(accountId)`
- `tfa:resetUser(accountId)`
- `tfa:getEnforceAllUsers()`
- `tfa:setEnforceAllUsers(required)`

These capabilities are the supported integration surface for auth and UI code. Other components must not import TFA adapter internals directly.

Methods with `challengeOnSelect` use `POST /api/v1/auth/tfa/login/resend` even when only one method is available. The client sends `poll: true` and repeats each HTTP 202 request with the returned `operationId`, the original login attempt and method. Each poll waits up to ten seconds. The server forgets idle operations after 60 seconds. The final response supplies the challenge and resend deadline. The original `/api/v1/tfa/login/resend` endpoint remains available to clients without the Auth cookie.

After the first final response, the same owner can retrieve that result for 60 seconds using the same operation ID. Retries share one delivery and never extend this deadline.

### API Routes

| Method | Path                                   | Description                                          | Auth   |
| ------ | -------------------------------------- | ---------------------------------------------------- | ------ |
| `GET`  | `/api/v1/tfa/status`                   | Read current user's setup requirement state          | Bearer |
| `GET`  | `/api/v1/tfa/methods`                  | List available/enabled methods and recovery metadata | Bearer |
| `POST` | `/api/v1/tfa/methods/:id/setup/begin`  | Start setup for a method                             | Bearer |
| `POST` | `/api/v1/tfa/methods/:id/setup/verify` | Complete setup verification                          | Bearer |
| `POST` | `/api/v1/tfa/methods/:id/setup/cancel` | Cancel an in-progress setup                          | Bearer |
| `POST` | `/api/v1/tfa/methods/:id/enable`       | Re-enable a configured method                        | Bearer |
| `POST` | `/api/v1/tfa/methods/:id/disable`      | Disable a configured method                          | Bearer |
| `PUT`  | `/api/v1/tfa/methods/preferences`      | Save preferred method ordering                       | Bearer |
| `GET`  | `/api/v1/tfa/recovery-codes`           | List recovery-code status                            | Bearer |
| `POST` | `/api/v1/tfa/recovery-codes/rotate`    | Replace recovery codes                               | Bearer |
| `POST` | `/api/v1/tfa/admin/users/:id/reset`    | Reset a user's TFA state                             | Admin  |
| `GET`  | `/api/v1/gateways/tfa/adapters`        | List registered adapters                             | Admin  |

Settings sends `{"poll":true}` to `setup/begin`. After 10 seconds a pending request returns HTTP 202 with `data.operationId`. Settings posts that identifier as `operationId` to the same endpoint until it receives the setup or an error. Each poll requires the original account and method. The server keeps the operation in memory and discards it after 60 seconds without a poll. Clients that omit both fields retain synchronous setup.

The status, methods, preferences and recovery-code routes that accept an `accountId` query parameter default to the authenticated subject (`sub`). Supplying a non-empty `accountId` requires an authenticated `AccessRole` of `admin` or `owner`. A caller below that threshold receives HTTP 403.

### Adapter Contract

Each adapter directory under `src/adapters/tfa/<adapter-id>/` provides the method-specific logic. Adapters declare identity for admin listings and implement setup / verification flows, but they do not own shared persistence for preferences or recovery codes. Those shared flows remain in `CoreTfaGateway` so additional methods can be introduced without duplicating policy.

## Configuration

Method adapters declare setup/login metadata and configuration schemas. Accounts manage confirmed methods in Settings; provider availability determines which methods can be added or challenged.

## Behavior

The prompt returns its login attempt ID before challenge delivery completes, so authenticator and recovery-code verification remain available while email is pending. Initial and resend requests have a 15-second deadline. A method cannot start a duplicate request while its delivery is pending. Opening a new prompt aborts the previous request and replaces its resend handler; late responses cannot change the new prompt or the selected method.

### TFA Gateway

Adapter language resources are discovered from the installed methods rather than a fixed provider list. Methods report `invalid_verification_code` through the common error contract; issuer-specific configuration belongs to the adapter.

An unfinished enrollment is protected immediately, even before a code is typed. Backdrop, Escape, close, Cancel and SPA navigation use the shared discard confirmation; keeping the form restores focus. Navigation resumes only after cancellation completes. Refresh uses the browser leave warning. Disposing the owning section removes navigation listeners and popups; mandatory authentication setup remains enforced by the server.

### Overview

The TFA Gateway owns every two-factor authentication concern in Cognis. It discovers method adapters under `src/adapters/tfa/`, persists adapter enablement and recovery-code state, decides whether a user must complete TFA setup, and verifies second-factor login challenges.

The auth gateway does not know how TOTP or any future method works. It only authenticates the primary credential step and then consumes TFA capabilities exposed by this gateway. Disabling the TFA gateway therefore removes TFA-specific UI, routes, and verification behavior without destabilising unrelated auth flows.

### Responsibilities

- Discover TFA adapters from `src/adapters/tfa/*`.
- Persist adapter configuration and enabled/disabled state.
- Restore persisted adapter state without force-enabling disabled adapters.
- Expose user-facing setup, enable/disable, preference, and recovery-code routes.
- Enforce setup requirements for accounts when global TFA enforcement is enabled.
- Verify login challenges and consume recovery codes atomically.
- Register TFA-owned settings/admin UI modules and static assets.
- Defer challenge initiation (e.g. sending SMTP codes) until the user explicitly selects a method when multiple methods are available.

Not responsible for: primary credential validation, password policy, or account creation. Those remain auth-gateway concerns.

### UI Ownership

TFA-owned browser assets live under `src/gateways/tfa/ui/`. The gateway registers its own settings section, administration section, and static asset directory at bootstrap. TOTP-specific user-facing strings stay with the TOTP adapter under `src/adapters/tfa/totp/languages/`.

This separation is intentional: password-reset controls belong to the auth gateway, while method setup, recovery codes, setup enforcement, and TFA-specific admin controls belong here.

### Layered TFA Discard Decisions

After enrollment cancellation is acknowledged, navigation is offered again to the remaining page guards. Discarding enrollment does not discard unrelated Settings changes. Keeping those changes stops navigation; explicitly discarding them resumes it. An unmounted page cannot resume a retained enrollment navigation.

### Method Presentation

Each method supplies `stringsBaseUrl` and `loginUi` metadata: `placeholderKey`, `supportsResend` and `challengeOnSelect`. The login UI discovers these values rather than branching on provider IDs. Configuration labels are provider-owned translation keys.

Login challenge responses may include `maxLength`, a positive integer describing the issued challenge. The gateway forwards this metadata to the login UI, including resend responses; consumers must not replace it with a newer provider setting while that challenge remains active. A replacement challenge supplies its own length. This presentation metadata does not create a gateway-owned code-length setting.

The login UI keeps a valid absolute `resendAvailableAt` deadline when rendering or resuming an issued challenge, even after that deadline has passed. It uses a positive `retryAfterSeconds` duration from the current render time only when the absolute deadline is missing or invalid. Before eligibility, the resend control stays disabled and suppresses requests. Eligibility does not send a code automatically or replace the issued challenge; the server remains authoritative for resend limits and code verification.

Adapter contract registration follows [the shared gateway bootstrap contract](/docs/gateways).

### Adapter Management Controls

The administrator-only adapter catalog at `GET /api/v1/gateways/tfa/adapters` publishes each method’s `config`, `enable` and `disable` endpoints. Component lifecycle commands consume these advertised controls for individual and bulk operations instead of guessing routes. The gateway enforces administrator authorization on the catalog and each control; methods do not advertise a test action because this gateway does not implement one.

### Final Session Assurance

The version-1 `tfa:assessSession` capability runs the TFA-owned `readPolicy` and `resolveChallenge` stages before Auth issues a session. Enabled enrollment survives provider outages and still offers recovery codes. Persisted administrative disablement removes that provider requirement; the bounded delivery exception below does not change enrollment; optional missing or malformed publisher metadata does not disable a valid adapter. Status-store failures and a known active gateway without a working assessment deny login. The gateway records its policy identity before initialization so an initialization failure cannot look like intentional absence. Factor verification and setup completion call `auth:completeSession`; concurrent completion consumes each pending login/setup once. No ordinary token or profile activation occurs while additional assurance is pending. Auth owns final lifecycle validation, token issuance and pending-login cleanup. See the Auth documentation for `auth:login` and the final-session contract.

A terminal policy denial takes precedence over a pending challenge. Pending login attempts and setup tokens are created only after the assessment hooks finish.

The host also retains non-executable failure evidence for a discovered gateway whose valid manifest identifies it but whose bootstrap cannot be imported. Only a successful bootstrap clears this evidence. Rollback removes executable routes and assessment hooks; deliberate disablement remains permitted, while re-enable without successful initialization fails closed. Missing or invalid manifests without usable identity cannot be classified by this signal. Auth callers use the version-1 `auth:login` capability, not raw preparation flows.

### TFA policy changes

All TFA enforcement entry points use the owning policy flow. Disabling enforcement revokes every setup-pending credential, including the acting administrator’s older credentials, while preserving ordinary sessions. Cleanup precedes the policy write and is safe to retry. Missing providers or failed writes return failure; token-file and database writes are not one transaction. A failed policy write can leave the stricter policy with pending credentials already revoked. Local atomic replacement does not guarantee survival of hardware failure or synchronize multiple server processes.

During a serialized policy write, TFA suspends new session assessments and invalidates previous assessment leases. In-flight policy reads cannot issue a restricted token after cleanup, and ordinary session commitment must obtain current assurance. Setup completion rechecks the original credential before final commitment, so a token revoked during factor verification cannot refresh into a session.

The policy flow requires a single-use operation and execution state held by its owner. Direct raw-flow calls and captured-operation replay are rejected before mutation; integrations must call the policy capability.

### Bounded challenge delivery

For Email Code, “queued” means delivery is still pending, not sent. Wait for the latest code. A resend replaces the previous code only when accepted; a rejected resend leaves it unchanged. After delivery failure, explicitly resend before the attempt expires, or start a new login. Login attempts last five minutes and setup lasts ten minutes. Cancelling setup affects only that setup. Resuming a login does not send another email or extend its deadline.

### Login recovery contract

When persisted TFA enrollment requires a second factor, `getLoginMethods` lists the active configured methods, unused Backup Codes (method ID `recovery_code`) and valid login-only contributions. A provider outage does not remove the underlying enrollment or prevent use of a saved backup code. Exhausted recovery codes are omitted. Login-only methods expose `getLoginState(accountId)` and return null when unavailable. They never appear as user-configurable setup methods or independently require TFA. The Admin Code adapter provides a one-time 24-hour code, not a permanent enrollment or a replacement for primary authentication.

`POST /api/v1/tfa/admin/users/:username/methods/:methodId/code` (admin/owner) resolves an unambiguous enabled account with existing TFA enrollment. Administrators cannot issue codes for themselves or other privileged accounts; owners may issue for other privileged accounts. The adapter must be enabled and implement `generateLoginCode`. HTTP 201 returns `{data: {accountId, code, expiresAt}}` with `Cache-Control: no-store`; 403 denies unauthorized targets, 404 denotes an absent/disabled/ambiguous target, 409 indicates no configured factor and 503 indicates unavailable issuance. Only the issuing response exposes plaintext.

A deliberately reduced-assurance login is allowed only on the Auth-bound browser challenge path `POST /api/v1/auth/tfa/login/resend`, after primary authentication, when exactly one persisted non-disabled factor remains, no unused recovery code or valid login-only method exists, and its owner reports a current confirmed transport failure before any successful delivery for that attempt. The gateway rechecks current eligibility and browser binding immediately before atomically consuming the pending attempt and uses the normal Auth session commit and account lifecycle checks. Success returns the normal session payload with `tfaDeliveryFailed: true`; a warning event records the exception without secrets. Unconfirmed admission exceptions, missing providers, missing addresses, invalid/incorrect codes, throttling, cancellation, expiry, pending deliveries, failures after successful delivery and legacy unbound requests do not permit the exception. This policy is weaker than successfully verifying a second factor; enrolled accounts should keep a backup method to avoid the downgrade.

## Security

Setup, confirmation, deletion and login verification use authenticated gateway flows. Method adapters own challenge validation; primary authentication must not treat an unconfirmed method or failed challenge as successful verification.

## Reference

### Technical Specification

| Page / surface                         | Guide                  | Access         |
| -------------------------------------- | ---------------------- | -------------- |
| `/settings` · `#tfa-settings-panel`    | Two-Factor Security    | Signed-in user |
| `/administration` · `#tfa-enforcement` | Two-Factor Enforcement | Administrator  |

See the [shared contract](/docs/adapters/social/messages/technical) for this behavior.

Recovery-code guidance explains signing in when the second factor is unavailable. Enforcement guidance highlights its switch rather than the whole panel.
