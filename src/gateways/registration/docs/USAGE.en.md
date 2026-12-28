# Usage

Practical procedures for Registration.

## Prerequisites

Owners manage invitation policy; issuance depends on role and enabled providers.

## Examples

Move Native Registration or a registered SSO provider to Active and save. SSO also requires an enabled sign-in provider. Activate Native Registration under Methods to edit Can Invite. Move founding users or administrators between Available and Active by dragging or pressing Enter or Space.

To invite a user, check your invitation permissions, issue an invitation and ask the recipient to redeem it with the invited address.

A public-signup caller obtains the registered capability. The result contains username, enabled and the provider’s role:

```js
const register = ctx.capabilities.require("registration:public:register");
const account = await register({ username, password, email, displayName });
```

## Expected Results

Account creation follows the active provider and policy; an invitation remains usable if account persistence fails.

## Troubleshooting

Check token expiry, address match and issuance limits. External sign-in does not bypass registration authorization.
