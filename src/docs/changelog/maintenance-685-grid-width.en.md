# Stable Composer Grid Width

**Feature Branch:** maintenance-685-grid-width

## Framed workspace sizing

The shell measures the layout viewport on mount and resize. A temporary popup scroll lock does not change the design width. The framed top-level workspace retains its viewport-relative width when the existing margins accommodate a classic document scrollbar. At narrow widths the full-width workspace instead absorbs the actual document-width loss in its existing inline padding, bounded by zero and safe-area insets. The available container width still caps it. Embedded shells keep their local width ratio; the document retains automatic scrollbars without a reserved gutter. Main and nested saved grid profiles and card widths remain stable when only document overflow changes. Actual viewport or nested-container resize can select another stored profile.

## Commits

- [44b59e7](https://github.com/Cognis-Labs-HQ/Cognis/commit/44b59e7b7a275b15cc07f5f6f8ac801caaccf477)
- [d7e8c59](https://github.com/Cognis-Labs-HQ/Cognis/commit/d7e8c594628d25bf0993b3248d600a2d9ed375b2)
- [e09a106](https://github.com/Cognis-Labs-HQ/Cognis/commit/e09a106d0fdbfed2892bcc299d7a1511c6564042)
- [98b843a](https://github.com/Cognis-Labs-HQ/Cognis/commit/98b843a0a95bef50b6240262690d78cc6b160889)
