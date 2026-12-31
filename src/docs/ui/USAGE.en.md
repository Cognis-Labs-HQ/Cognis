# Usage

Practical procedures for UI.

## Prerequisites

Sign in to save account preferences.

## Examples

Change a preference, save it and revisit another page; resize the window and reopen a sidebar using its double-chevron control.

### Advanced preference editing

The Advanced → Preferences panel exposes the complete UI preference document as JSON after a one-time safety confirmation stored in the user's server-backed profile. Valid edits are saved and applied through the normal preference system. Release acknowledgement bookkeeping is stored separately so it does not clutter this document.

### Administration Controls

In Administration → Components, each status label, health light and power switch uses its content width. Narrow component rows place the name above the controls and keep the disclosure beside them; controls can wrap inside the available row width. Long names, status labels and version details remain readable.

## Expected Results

Shared pages use the selected appearance and adapt navigation to the available width.

## Troubleshooting

Check that preferences were acknowledged before reloading; a loaded font can change wrapping without changing the chosen font size.
