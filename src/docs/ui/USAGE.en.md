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

### Adding a new string

1. Add the key/value pair to every language pack under `src/ui/languages/<locale>/strings.xml`, starting with `en`:

    ```xml
    <string name="ui.app.mypage.my_label">My label</string>
    ```

2. Use `ui.reuse.*` keys for labels that appear on more than one page, and `ui.app.<page>.*` for page-specific copy.

3. Look up the value in JS with `i18n.translate()`:

    ```js
    const i18n = await createI18n();
    element.textContent = i18n.translate("ui.app.mypage.my_label");
    ```

4. For static HTML templates, add a `data-i18n` attribute and call `applyStaticTranslations(i18n)` once after rendering:

    ```html
    <span data-i18n="ui.app.mypage.my_label"></span>
    ```

    ```js
    applyStaticTranslations(i18n, root);
    ```

    Use `data-i18n-placeholder` for `placeholder` attributes and `data-i18n-aria-label` for `aria-label` attributes.

## Expected Results

Shared pages use the selected appearance and adapt navigation to the available width.

## Troubleshooting

Check that preferences were acknowledged before reloading; a loaded font can change wrapping without changing the chosen font size.
