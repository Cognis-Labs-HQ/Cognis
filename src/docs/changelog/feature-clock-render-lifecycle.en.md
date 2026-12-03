# Clock Lifecycle

**Feature Branch:** feature-clock-render-lifecycle

## Keep One Clock Per Display

Repeated dashboard redraws reuse the active clock. Replacing or hiding its display releases the old timer and listeners instead of updating detached content.

## Stop Updates on Navigation

Dashboard mount ownership follows navigation cancellation and replacement. Digital and analogue clocks retain their timezone, formatting, theme, accessibility and saved layout behavior.

## Restore Pages Through Browser History

The host releases the current page’s resources on pagehide. When the browser restores the document from the back-forward cache, the host remounts the current direct or SPA page with a fresh cancellation signal. Interrupted navigation cannot resume after restoration.

## Apply reviewed contract fixes

Authentication verifies each credential once per authorization check. SMTP validates queue receipts, preserves the previous challenge when delivery fails and samples new codes without retrying collisions. Calendar and Share reuse the owning templates and shared flow utilities.

## Bound Study persistence

Drawing retains 1,024 recent retry receipts per card. Older replays return saved guide progress without reapplying the attempt. The dictionary cache keeps up to 1,024 queries after expiry and capacity cleanup.

## Use Standard Documentation and Templates

Dashboard documentation is available through the Info, Usage and Technical views. Calendar response dialogs load HTML templates and populate labels and choices at runtime. Drawing saves only the bounded receipt format. Documentation validation flags Markdown sources outside core and component bundles.

## Commits

- [d317c4c](https://github.com/Cognis-Labs-HQ/Cognis/commit/d317c4c675eb9e021a0cbf235052985a56b45eee)
- [fba120a](https://github.com/Cognis-Labs-HQ/Cognis/commit/fba120a0dfe29a191b9838922d241e9a54180cc2)
- [38f4b8a](https://github.com/Cognis-Labs-HQ/Cognis/commit/38f4b8a6260cc7ebd1579a1e51e4d3943441ccd6)
- [4aa2d7a](https://github.com/Cognis-Labs-HQ/Cognis/commit/4aa2d7a076118a278b7b475a88c488fe6c7d91e4)
- [f832f28](https://github.com/Cognis-Labs-HQ/Cognis/commit/f832f28cd7c71c624b20c197950b21d5473950e2)
- [8102f4c](https://github.com/Cognis-Labs-HQ/Cognis/commit/8102f4c478c368e3a5c195b5ddb225dd56815e58)
