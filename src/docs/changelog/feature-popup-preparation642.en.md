# Popup Preparation

**Feature Branch:** feature-popup-preparation642

## Cancel Pending Openings

An already-aborted `openPopup` returns `null` without acquiring resources. Aborting during stylesheet or locale preparation also returns `null` promptly, without canceling another opening or the shared locale initialization. No failed or canceled opening acquires a modal, focus ownership or scroll lease. Locale failures remain explicit and permit a later initialization attempt.

## Retry Failed Styles

Popup styles share `ui:popupPreparation` across bundled and directly served callers. Each explicit opening shares one attempt bounded to five seconds, including up to one second for a cached complete sheet or an active cache refresh. Missing, unhealthy, empty, rejected or stalled cache reads fall back to the network within that attempt. Healthy existing links are reused; pending links are observed. Failure removes only owned links, preserves adopted links and excludes failed links from later attempts. Timeout and load failure reject `openPopup`, rather than reporting a dismissal or opening an unstyled blocking dialog. Live waiters receive one localized error toast per failed attempt. Canceled waiters never publish delayed feedback. A later explicit opening retries; there is no automatic retry loop.

`primePopupStylesheet()` still refreshes the complete sheet for offline recovery, coalesces concurrent refreshes and logs failures without rejecting. Refreshes have a five-second bound. Late operations cannot install or replace DOM styles after expiry; Cache Storage writes already submitted to the browser cannot be revoked. Priming failure does not disable future modal recovery. Anchored previews retain their synchronous controller, consume preparation failures, hide a failed preview and retry on later `show`; `hide` and `destroy` fence delayed feedback. Existing runtime-error resource handling recognizes owned stylesheet failures without recursively reporting them.

Tutorial targets, completion IDs, actions, Next, Back, Restart and replay are unchanged. Visible modal focus, nested dialogs, discard confirmation, action handling, timeout and rollback contracts remain unchanged. Shared UI has no independent package version.

The five-second bound applies to the stylesheet attempt. Modal labels and preparation-error feedback use the bundled string catalog, with locale selection and strict missing-key validation, without a separate translation request. Healthy anchored previews do not resolve modal labels.

Native browser regression coverage exercises one shared stylesheet request, cancellation before modal acquisition, a deduplicated failure toast, explicit retry, applied CSS, scroll-lock release and focus restoration at 390px and 1440px.

## Commits

- [159312a](https://github.com/Cognis-Labs-HQ/Cognis/commit/159312aacb50c9bbba134b9bcd4ec59ed0920545)
- [a745537](https://github.com/Cognis-Labs-HQ/Cognis/commit/a74553798ddcdf2523b81924ec0674d0b6fb0828)
- [0c6e9ee](https://github.com/Cognis-Labs-HQ/Cognis/commit/0c6e9ee2fecdb927d01bd2c253f8503bbce6f9e3)
