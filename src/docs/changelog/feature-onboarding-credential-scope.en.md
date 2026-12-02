# Scoped Registration

**Feature Branch:** feature-onboarding-credential-scope

## Restricted Onboarding

Registration now uses bounded Auth-owned authority for declared self-service operations, never ordinary sessions. Email verification remains scoped to the new account; normal login still enforces TFA.

## Explicit Completion

Completion, cancellation and real login revoke onboarding authority. Provider lifecycle and persistence failures fail closed; already-completed external effects cannot be rolled back atomically.

## Extension Migration

Completion extensions use declared operations rather than arbitrary authenticated requests. Coordinate this release with Terms of Service 1.6.13; retain actual consent and document-version checks.

Registration blocks submission when required completion handlers, declarations or form fields are unavailable. Operation declarations are captured before extension callbacks, and leaving verification closes its popup and revokes the credential.

## Run Onboarding in Auth Stages

Auth 2.2.21 executes registered onboarding operations in its authorization and execution flow. Failures use stable diagnostic event IDs.

## Synchronize Component Versions

Messages 2.7.60 requires a signed-in account and room membership to read or post messages and receive room keys. Call uses the updated tested ceiling. API Server 0.13.46 records the provider request handling change.

## Isolate Registration Providers

Auth retries unverified-account cleanup after transient revocation failures. Email action consumers use the Notify contract.

## Retain Module Validation Tools

Production installs retain the locked Prettier parser so older installed module releases can pass their enable-time checks after development packages are pruned.

## Move Email Ownership to SMTP

SMTP now registers account email storage, verification, routes and browser capabilities through ctx. Without SMTP, Notify still dispatches through other adapters and registration can use manual invitations. Required email verification fails closed.

## Commits

- [2ca3f67](https://github.com/Cognis-Labs-HQ/Cognis/commit/2ca3f67183c56d0f93b9352c81e1ed9c4778b87b)
- [8170ba5](https://github.com/Cognis-Labs-HQ/Cognis/commit/8170ba5bc13dbef690068a13cfacad6522f62721)
- [06ec151](https://github.com/Cognis-Labs-HQ/Cognis/commit/06ec151368b8e0808fdf4ded19c3f1999476a7d7)
- [86f4743](https://github.com/Cognis-Labs-HQ/Cognis/commit/86f47434d355329e4113ef758978fb17d08b96f9)
- [9df735f](https://github.com/Cognis-Labs-HQ/Cognis/commit/9df735f958c290d30158fe5d7f76ca8955dc51e6)
- [612db92](https://github.com/Cognis-Labs-HQ/Cognis/commit/612db9227631428e35f975a3a623420b2a923833)
- [0c62e25](https://github.com/Cognis-Labs-HQ/Cognis/commit/0c62e254bdfdeaacaff401aa6ee316fa7f2f0f25)
- [4aab270](https://github.com/Cognis-Labs-HQ/Cognis/commit/4aab27044e8e7b82b66f26e1cf7b40b5d6605270)
- [716f12d](https://github.com/Cognis-Labs-HQ/Cognis/commit/716f12dff6b5998f12bdd8d41917b45ffadf9fbb)
