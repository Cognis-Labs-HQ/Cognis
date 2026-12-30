# Keep Message Text Selected

**Feature Branch:** feature-message-selection-recovered

## Preserve Selection During Live Updates

Unchanged message bodies keep their DOM nodes when messages, reactions or reader metadata change. Forward, backward and adjacent-message selections remain attached to the same text. Changed or deleted selected text follows native selection behavior.

## Retain Loaded History And Reaction State

Live updates and Load Earlier merge without dropping loaded rows. Queued messages do not count toward server pagination. Acknowledged historical reactions update immediately and refresh their existing page; failed reads do not retry mutations.

Late live or historical responses retain the newer queued projection, including after pending work is cleared or acknowledged. Unchanged polls advance snapshot ownership, and discarded projections invalidate cached signatures. Failed reaction refreshes retain acknowledged state and selection for both recent and older messages.

Older latest-page responses no longer replace a newer publication, including acknowledged queued messages, metadata and pending-request state. Explicit history requests still merge. Stale read errors retain newer visible content.

Overlapping history reads now share view-owned ordering with acknowledged reactions. Newer row metadata and proven deletions survive older results; obsolete follow-up read errors stay silent while current read and mutation failures remain visible. Coverage coalesces relative to active reads and is released when they finish, with conservative timestamp boundaries.

Cached and shared in-flight responses do not gain new server authority. They retain known rows and may fill missing earlier history without reviving a live-complete prefix. Acknowledgement order is distinct from live-read evidence for pagination. Source-tagged signatures let later fresh reads reconcile identical raw payloads. Regression tests cover offline fallback, shared pre-acknowledgement reads, both completion orders, monotonic no-ops and stalled-read bounds.

Obsolete view outcomes now remain distinct from current read failures at every renderer caller. Successful or failed old completions after a same-room style, key or container replacement cannot show stale action errors or start read-status and typing follow-ups.

When a busy room receives more than one page of messages between updates, Messages fills the gap before showing the new messages. Sender photos refresh without disturbing selected text. Reactions below the visible part of a long message leave the reading position unchanged.

## Cover Real DOM Behavior

Messages 2.7.71 adds locked, test-only jsdom coverage through the exported renderer and offline-client contracts. The localized history guide explains selection and loading earlier messages. Chromium verifies that a partially visible message stays in place beneath the thread header when an earlier message grows, with browser scroll anchoring enabled and disabled.

## Commits

- [824a144](https://github.com/Cognis-Labs-HQ/Cognis/commit/824a14447cc7203615fb313d9e6c815f9922f32f)
- [6c1d286](https://github.com/Cognis-Labs-HQ/Cognis/commit/6c1d2860cb1025cdc1e86044e25bfc2e2923ff94)
- [1598e28](https://github.com/Cognis-Labs-HQ/Cognis/commit/1598e287716926b5be1c51322ba4d867efc062cd)
- [b6e4419](https://github.com/Cognis-Labs-HQ/Cognis/commit/b6e44191aa50ca039d5605b355eaa52bb18c9f8b)
- [36f4153](https://github.com/Cognis-Labs-HQ/Cognis/commit/36f41533dcfe199ffb988facbc4c61d74ad77177)
- [e3e303c](https://github.com/Cognis-Labs-HQ/Cognis/commit/e3e303cd71a6f1d55c1f9313e5f5b7d20a717089)
