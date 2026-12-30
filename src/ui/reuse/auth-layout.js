/**
 * Shared minimal auth shell layout used by login and registration pages.
 *
 * Public exports:
 *   renderAuthBrandline(brandName, tagline, extraClass?) — HTML for the branded logo/name/tagline header block.
 *   renderAuthLayout(opts)                  — HTML for the full two-column auth page shell. Also registers the
 *                                             site-wide service worker so PWA install support is available from
 *                                             the unauthenticated entry points.
 *
 * Usage:
 *   import { renderAuthBrandline, renderAuthLayout } from '../../reuse/auth-layout.js';
 *   const brandlineHtml = renderAuthBrandline(
 *     i18n.translate('ui.shared.brand.name'),
 *     i18n.translate('ui.app.login.hero.tagline'),
 *   );
 *   const html = renderAuthLayout({
 *     introPanelAriaLabel: i18n.translate('ui.app.login.intro.aria'),
 *     introPanelHtml: brandlineHtml + `<p class="auth-intro">...</p>`,
 *     formPanelAriaLabel: i18n.translate('ui.app.login.title'),
 *     formPanelHtml: `<h2 class="auth-heading">...</h2><form>...</form>`,
 *   });
 */

import { escapeHtml } from "./escape-html.js";
import { capturePwaInstallPrompt, registerServiceWorker } from "./pwa.js";

capturePwaInstallPrompt();

/**
 * @param {string} brandName - Translated brand name string.
 * @param {string} tagline   - Translated tagline string.
 * @param {string} [extraClass] - Optional class appended to the brandline wrapper.
 * @returns {string} HTML string for the shared brand logo/name/tagline block.
 */
export function renderAuthBrandline(brandName, tagline, extraClass = "") {
    const classes = ["auth-brandline", extraClass].filter(Boolean).join(" ");
    return `
    <a class="${classes}" href="/">
      <img src="/static/assets/icons/cognis-icon-384.png" alt="" class="auth-icon" />
      <div>
        <h1 class="auth-title">${escapeHtml(brandName)}</h1>
        <p class="auth-typing">${escapeHtml(tagline)}</p>
      </div>
    </a>
  `;
}

/**
 * @param {{ introPanelAriaLabel: string, introPanelHtml: string, formPanelAriaLabel: string, formPanelHtml: string }} opts
 * @returns {string} HTML string for the full auth page two-column shell.
 */
export function renderAuthLayout({
    introPanelAriaLabel,
    introPanelHtml,
    formPanelAriaLabel,
    formPanelHtml,
}) {
    registerServiceWorker();
    return `
    <section class="auth-page auth-page--frame">
      <div class="auth-layout">
        <aside class="panel auth-intro" aria-label="${escapeHtml(introPanelAriaLabel)}">${introPanelHtml}</aside>
        <main class="panel auth-panel" aria-label="${escapeHtml(formPanelAriaLabel)}">${formPanelHtml}</main>
      </div>
    </section>
  `;
}
