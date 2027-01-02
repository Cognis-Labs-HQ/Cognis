# Composer Save Protection

**Feature Branch:** feature-composer-save-ownership640

## Protect Pending Layout Saves

Main and nested editors keep leave protection while Done awaits acknowledgement. Reset stages defaults until Done or Discard. Layout changes and repeated submissions are blocked during the request. Accepted saves retain the exact submitted column profile without sharing mutable draft data. Acknowledgement requires HTTP `200` and JSON `data.saved === true`; missing account or access token prevents a write.

## Recover Without Losing Drafts

Rejected HTTP responses and request errors retain the protected draft and show localized recovery guidance. Retry or discard is deliberate; a lost response has an unknown server outcome and is never automatically replayed. Shared documentation now describes the current preferences URL and profile payload. Unconfirmed responses retain protection too. Discard returns to the previous local baseline, which is not necessarily confirmed server state; retry sends a new request. Inactive nested subpages do not receive late feedback, and disposed composers ignore completion.

Recovery guidance is dismissed when you retry, discard, leave the section or close the page, so an older message cannot reappear over another editing session.

Acknowledged saves retain localized success feedback in the active editor.

## Commits

- [4ed5ade](https://github.com/Cognis-Labs-HQ/Cognis/commit/4ed5adefac61556bde004e36c7dd2749c3b82056)
- [d0d05b1](https://github.com/Cognis-Labs-HQ/Cognis/commit/d0d05b10ac73639a50c45c65055fb31e6ff01ae9)
- [ccd3bf3](https://github.com/Cognis-Labs-HQ/Cognis/commit/ccd3bf388ddcf44912534e8144668f67a6505ee7)
- [b6422d2](https://github.com/Cognis-Labs-HQ/Cognis/commit/b6422d29d46cbd8f9effd474b6532c88318861a1)
