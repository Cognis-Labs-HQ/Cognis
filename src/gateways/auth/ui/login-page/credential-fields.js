/** Create the login and support markup with the current page translations. */
export function createCredentialFields(root, i18n, escapeHtml) {
    function buildSupportMessage(contactEmail) {
        if (contactEmail) {
            return escapeHtml(
                i18n.translate("ui.app.login.login_link.contact_support_email"),
            ).replace("{email}", escapeHtml(contactEmail));
        }
        return escapeHtml(
            i18n.translate("ui.app.login.login_link.contact_support"),
        );
    }

    function replaceCredentialFieldsContent(html) {
        const credentialFields = root.querySelector("#login-credential-fields");
        if (!credentialFields) return false;
        credentialFields.innerHTML = html;
        return true;
    }

    function renderCredentialFields() {
        return `
          <label>
            <span>${escapeHtml(i18n.translate("ui.app.login.form.username"))}</span>
            <input id="login-username" autocomplete="username" placeholder="${escapeHtml(i18n.translate("ui.app.login.form.username"))}" required />
          </label>
          <label>
            <span>${escapeHtml(i18n.translate("ui.app.login.form.password"))}</span>
            <input id="login-password" type="password" autocomplete="current-password" placeholder="${escapeHtml(i18n.translate("ui.app.login.form.password"))}" required />
          </label>
          <div id="login-provider-actions"></div>
        `;
    }

    return {
        buildSupportMessage,
        replaceCredentialFieldsContent,
        renderCredentialFields,
    };
}
