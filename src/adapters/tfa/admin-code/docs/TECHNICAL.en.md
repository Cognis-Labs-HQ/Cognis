# Technical Reference

The public interfaces and operational rules of Administrator Code.

## Interfaces

The adapter provides getLoginState(accountId), generateLoginCode(accountId), revokeLoginCode(accountId), and verifyLogin through the TFA method contract. getLoginState returns an expiry timestamp for a currently valid code or null. Generation returns the code and expiry timestamp. There is no user setup.

## Configuration

Enabled by default; the gateway administrator can disable the adapter. There are no additional configuration fields.

## Behavior

A code uses 128 bits of cryptographic randomness. Issuance replaces the account’s single stored SHA-256 hash and UTC expiry, 24 hours after generation. Verification accepts the grouped or ungrouped hexadecimal representation and atomically deletes a matching unexpired record. Disabling suppresses issuance and verification; existing unexpired codes become eligible again on re-enable. Reset revokes codes even when disabled.

## Security

Codes are bound to the current Auth account instance and require a current primary-authenticated login attempt. Plaintext is returned only at issuance and never stored. Expired or aborted login attempts are rejected. The gateway applies target authorization before issuing codes.

## Reference

- [src/adapters/tfa/admin-code/manifest.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/admin-code/manifest.json)
- [src/adapters/tfa/admin-code/package.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/admin-code/package.json)
- [src/adapters/tfa/admin-code/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/admin-code/index.ts)
