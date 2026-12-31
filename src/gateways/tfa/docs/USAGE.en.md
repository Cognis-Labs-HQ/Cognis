# Usage

Practical procedures for Two-Factor Authentication.

## Prerequisites

Configure an available verification method before relying on it.

## Examples

Add a method, complete its setup confirmation, then test sign-in with its verification challenge. Remove an unwanted method through the protected controls.

At the second-factor prompt, choose Backup Code if you have an unused recovery code. Admin Code appears only when an administrator has issued a valid code for your account. If your only configured factor cannot deliver its code and no backup method is available, a confirmed delivery failure may allow the login to finish with a warning. Add a backup method from Security settings to avoid signing in without a second factor.

## Expected Results

Only confirmed methods participate in verification; available methods depend on enabled adapters.

## Troubleshooting

Check method availability and code timing. Email verification also depends on verified email and delivery availability.
