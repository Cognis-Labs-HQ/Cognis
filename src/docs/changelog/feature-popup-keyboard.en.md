# Popup Keyboard Access

**Feature Branch:** feature-popup-keyboard

## Keyboard Popup Navigation

Every popup has its own accessible heading, including nested unsaved-change confirmations and multi-page dialogs. Tab and Shift+Tab stay inside the active dialog. Keeping a draft returns focus to its editor; closing the last dialog returns focus to its available opening control, or to the page when that control is gone. Empty dialogs keep focus until controls become available. Navigation cancellation releases popup focus ownership without moving focus back onto the old page. Closing animations do not retain keyboard ownership. These shared controls also apply to dialogs opened from guided tutorials.

Global search takes keyboard focus when opened with Ctrl+F or Cmd+F over a dialog. Escape closes search and returns focus to the previous control.

## Scoped Tutorial Focus

The additive `ui:popupFocus` capability coordinates popup owners through `register(overlay, handlers)`, `delegate(overlay, { signal, surfaces, contains, focus, onRevoke })`, and `restore(overlay, preferred)`. Registration belongs to the popup renderer. A tutorial delegates only the exact active popup accepted by its current step; the delegate supplies its allowed targets and controls, connected same-document surfaces, and focus callback. The required abort signal, removal of a delegated surface, or popup dismissal revokes the delegation. A newer popup keeps exclusive focus, including before its opening animation. Closing or replaying a tutorial restores ordinary popup keyboard handling without reopening a dismissed page. The `openPopup` options remain unchanged.

The required `onRevoke` callback removes delegated event handlers synchronously before focus is returned. A tutorial trigger lets its declared popup take initial focus. Closing a popup with a guided action still advances the current step unless the step is cancelled.

Delegated callbacks are synchronous, and `contains` must return a boolean. A thrown error, invalid predicate value, asynchronous return, or recursive focus attempt revokes the delegation, records safe diagnostic metadata, and restores ordinary popup focus handling. Callback and logging failures cannot interrupt popup dismissal or leave its result pending.

## Commits

- [4fff1ed](https://github.com/Cognis-Labs-HQ/Cognis/commit/4fff1ed5620f6cd3ca53799bbd0115032a1901b0)
- [be84854](https://github.com/Cognis-Labs-HQ/Cognis/commit/be848544b9653d6f7ccf80cee57a2b151a5eb1ed)
- [6af1b17](https://github.com/Cognis-Labs-HQ/Cognis/commit/6af1b1794f5a2bd89468926ade8a8926252d01c6)
- [56a7662](https://github.com/Cognis-Labs-HQ/Cognis/commit/56a766206422bc064fa1a186b051c8888ae3b357)
