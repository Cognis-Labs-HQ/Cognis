# Usage

Practical procedures for Public Share Links.

## Prerequisites

You must own the resource or have permission to share it.

## Examples

Choose the permitted access, expiry and protection, create the link and open it in a separate browser session.

Keep the share dialog open while SMTP retries delivery. When delivery finishes, the dialog keeps only failed addresses for another attempt. Closing the dialog stops polling but does not cancel mail already submitted.

## Expected Results

The link opens only the shared resource; expiry or revocation removes access.

## Troubleshooting

Check the link's current status and password. Read-only resources cannot gain write access through a share option.

If a share email response is lost, retry in the same dialog to recover the result. If the result expires, the dialog clears the recipient list. Check who received the link before sending again.
