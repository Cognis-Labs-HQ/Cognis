const cache = new Map();

/**
 * Loads an HTML template by name from /static/templates/.
 * Results are cached in memory so repeated calls are free.
 *
 * Usage:
 *   const html = await loadTemplate('dashboard-layout');
 *
 * @param {string} name  Template filename without extension
 * @param {string} [directory] Public template directory owned by the calling component.
 * @returns {Promise<string>}
 */
export async function loadTemplate(name, directory = "/static/templates") {
    const url = `${directory}/${name}.html`;
    if (cache.has(url)) return cache.get(url);
    const response = await fetch(url);
    if (!response.ok) throw new Error("template_unavailable");
    const html = await response.text();
    cache.set(url, html);
    return html;
}
