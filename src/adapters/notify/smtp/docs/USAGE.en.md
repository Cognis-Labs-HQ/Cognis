# Usage

Practical procedures for Email Delivery.

## Prerequisites

Administrators need SMTP access and an approved sender address.

## Examples

Open SMTP under Administration → Notifications. Enter the host, port, encryption mode and sender details. Set **Code Length** for email verification and Email Code TFA. Enter an address in **Test Recipient** and press Enter. The test uses the form values. Select **Save Settings** to apply them.

```sh
cognisctl email:list --help
cognisctl email:add --help
cognisctl email:remove --help
cognisctl email:primary --help
cognisctl email:verify:send --help
```

## Expected Results

A successful test confirms delivery to that address; account mail still follows verification and category policies.

## Troubleshooting

Inspect the test error, TLS mode, credentials and recipient mailbox. A successful connection does not guarantee inbox placement.
