# Usage

Practical procedures for Administrator Code.

## Prerequisites

Obtain a valid code securely from your administrator.

## Examples

Sign in with your usual credentials, select Admin Code, enter the issued code and confirm.

Administrators: run `cognisctl tfa:admin-code:generate <username>` to issue a fresh code for one TFA-enrolled account. Share the returned code securely after verifying the recipient’s identity. Do not paste it into logs or public messages. An administrator cannot issue a code for themselves or a peer/owner; an owner may issue for another privileged account.

## Expected Results

A successful verification uses the code up. It is valid for at most 24 hours, and a new issuance replaces it.

## Troubleshooting

If the method is not offered, the adapter may be disabled or your code may be expired, revoked or already used. Request a new code from the administrator.
