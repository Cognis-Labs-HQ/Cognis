# Usage

Practical procedures for Email Verification.

## Prerequisites

Your account needs a verified primary email and working email delivery.

## Examples

1. In Administration, configure and enable SMTP under the Notification gateway.
2. Set **Code Length** there, for example to 8 digits, and save. New email-verification codes and Email Code TFA setup and login codes use that value.
3. In Settings, enable Email Code TFA and enter the code sent to the account’s verified primary email address. During login, enter the code from the latest challenge; resend issues a replacement using the current policy.

## Expected Results

Successful confirmation enables the method; code length and resend timing follow email-delivery policy.

## Troubleshooting

Check spam and resend timing. Restarting the server invalidates pending codes; clustered deployments need challenge requests pinned to one instance.
