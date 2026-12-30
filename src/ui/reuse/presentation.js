/**
 * Resolves manifest presentation keys with the declared locale catalog.
 * Public exports:
 * - `isPresentationTranslationKey` — recognizes manifest translation keys.
 * - `localizeModulePresentation` — resolves the manifest's presentation fields.
 *
 * @example
 * await localizeModulePresentation(manifest, i18n);
 *
 * @param {object} module - Manifest presentation and optional catalog metadata.
 * @param {object} baseI18n - Active locale resolver with strict English fallback.
 * @param {Function} extend - Component catalog loader.
 * @returns {Promise<object>} The manifest with localizedPresentation attached.
 */
import { extendI18n } from "./i18n.js";

export function isPresentationTranslationKey(value) {
    return typeof value === "string" && /^(?:module|ui)\./.test(value);
}

function resolveManifestString(moduleI18n, value) {
    return isPresentationTranslationKey(value)
        ? moduleI18n.translate(value)
        : value;
}

export async function localizeModulePresentation(
    module,
    baseI18n,
    extend = extendI18n,
) {
    const presentation = module.catalogPresentation ?? module;
    const stringsBaseUrl = presentation.ui
        ? presentation.ui.stringsBaseUrl
        : module.id
          ? `/static/modules/${module.id}/languages`
          : undefined;
    const values = [
        presentation.name,
        presentation.summary,
        presentation.description,
        ...(presentation.categories ?? []),
        ...(presentation.tags ?? []),
    ];
    const moduleI18n = values.some(isPresentationTranslationKey)
        ? await extend(baseI18n, stringsBaseUrl, {
              revision: presentation.ui?.stringsRevision,
              requireAvailableBundle: true,
          })
        : baseI18n;
    module.localizedPresentation = {
        name: resolveManifestString(moduleI18n, presentation.name),
        summary: resolveManifestString(moduleI18n, presentation.summary),
        description: resolveManifestString(
            moduleI18n,
            presentation.description,
        ),
        categories: (presentation.categories ?? []).map((value) =>
            resolveManifestString(moduleI18n, value),
        ),
        tags: (presentation.tags ?? []).map((value) =>
            resolveManifestString(moduleI18n, value),
        ),
    };
    return module;
}
