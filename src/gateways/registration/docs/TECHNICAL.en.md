# Technical Reference

The public interfaces and operational rules of Registration.

## Interfaces

The gateway supplies Administration → Registration. `GET /api/v1/registration/policy` combines the enabled public adapter’s label with SSO options from `auth:listRegistrationProviders`. Only owners can update `activeSsoProviders` by PUT. It starts empty. `gateAccountCreation` checks the enabled provider for new identities and preserves invitation authorization.

The invitation form uses `Prefer: respond-async` when sending email. After HTTP 202, it posts the returned `operationId` to the same endpoint. Only the original inviter can retrieve the result. Polling does not issue another token.

`POST /api/v1/registration/check`

Registration validates the proposed username before opening consent and tells the user when they need to choose a different one. The gateway runs the `registration:checkAccount` flow before signup continues. Extensions can return a rejection code from `authorizeRegistration` or `validateUsername`. A policy rejection skips the Auth username lookup and leaves invitations unused. The preflight flow is available while the Registration gateway is active.

`GET /api/v1/registration/state`

`GET /api/v1/registration/policy`

`PUT /api/v1/registration/policy`

`POST /api/v1/registration/invite`

`POST /api/v1/registration/redeem`

`GET /api/v1/registration/tokens`

`POST /api/v1/registration/tokens`

`POST /api/v1/registration/redeem` accepts `token`, `username`, `password`, and optional `email` and `displayName`. A successful response includes `createdAccountId`, `inviterAccountId`, the onboarding credential `verifyToken`, and the Auth operation IDs in `onboardingOperations`.

Public signup uses `registration:public:isEnabled` to discover availability and `registration:public:register` to create the account. Execution checks the gateway and provider state and returns `gateway_disabled` or `public_disabled` when the corresponding service is unavailable.

Registration extends `gateAccountCreation` for account-creation authorization and `constructRegistrationUi` for form composition. A completion provider contributes a descriptor with `onboardingOperations` and exports `completeRegistration({ values, invite, signal, i18n, descriptor, executeOnboarding })`. `executeOnboarding(operation, input)` returns the operation result. Auth supplies the browser client through ctx. A provider can export `prepareRegistration({ values, invite, signal, i18n, descriptor })` to collect a decision before account creation. Returning `false` cancels the attempt. Its result is passed as `prepared` only to that provider’s completion handler.

## Configuration

Invitation policy and enabled registration providers determine who may create accounts and invitations. Tokens and registration state are persisted through the DB gateway.

## Behavior

The invitation provider validates the token, creates the account, and records redemption. The CLI commands `invite:create`, `invite:list`, and `invite:state` call the gateway’s HTTP operations.

The invitation options guide explains recipient correction. Send Invite Email uses a required email field with localized feedback and returns focus to the field when correction is needed. Create invite and Enter share validation. Closing the dialog discards the unfinished recipient; reopening starts empty. Registration tokens and invitation history keep their existing controls.

### Registration completion

Registration validates completion descriptors and handlers before allowing account creation. It snapshots operation declarations before loading integrations. A missing required handler or a completion export without an operation declaration blocks signup. Optional field-only integrations load independently. If Auth cannot compose registration configuration, `GET /api/v1/auth/registration-config` returns HTTP 503 with `registration_configuration_unavailable`.

The page accepts one submission at a time and runs completion callbacks in composition order. Returning `false` cancels completion. Completion, cancellation, and page disposal trigger credential revocation. A response received after disposal is cleaned up without running callbacks or navigating. If the account exists but credential issuance fails, the error response includes `data.accountCreated: true`. Account creation and credential issuance are separate operations.

### Password Form Labels

Registration 1.2.10 uses the host-owned `ui.reuse.password_requirements` and `ui.reuse.passwords_match` keys, shared with Security. Deploy the matching host UI catalogs and update integrations consuming these labels to the shared keys. Preferred-language values fall back to the same English XML keys; absent or empty English values fail explicitly. The public registration page remains outside authenticated tutorials; invitation and policy guide controls are unchanged.

### Invitation Email Validation

Send Invite Email collects the recipient through the shared form builder and native email validity. Missing or malformed input stays in the dialog, receives a localized toast and an associated field error, and cannot invoke invitation creation. Correcting the input clears its error association. A valid address is trimmed before the existing client request; server validation, permitted domains, duplicate-invitation responses and authorization remain authoritative. Repeated actions share one pending attempt. Leaving the page dismisses the email form and suppresses later creation callbacks, feedback and history refreshes; a request already sent is not rolled back.

Missing preferred-language validation text uses the English value for the same key. If that value is unavailable, the page propagates the explicit missing-translation error rather than reporting an invitation transport failure. Each opening owns unique form and field identities so labels and error descriptions stay attached to the active form while a dismissed dialog finishes closing.

## Security

State requires sign-in. Policy administration requires administrative access; issuing and listing invitations follows the current invitation policy. Held external identities remain server-owned.

The Auth-issued credential grants only the declared onboarding operations for the created account. An operation must appear in both the provider’s declaration and Auth’s operation list and have a current server handler registered through `auth:onboarding`. The browser keeps the credential inside the registration workflow. Consent providers must collect an explicit choice and validate the document version. Normal login applies its own TFA requirements.

## Reference

### Technical Specification

The Registration Policy tutorial targets the provider tables only for owners with at least one available method. Owners can also review invitation permissions. Other administrators start at the Invite link.

| Page / surface                      | Guide               | Access         |
| ----------------------------------- | ------------------- | -------------- |
| `/invite`                           | Invitation Guide    | Signed-in user |
| `/administration` · `#registration` | Registration Policy | Administrator  |
