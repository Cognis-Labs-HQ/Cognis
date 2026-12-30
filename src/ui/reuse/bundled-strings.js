import germanStrings from "../languages/de/strings.json" with { type: "json" };
import englishStrings from "../languages/en/strings.json" with { type: "json" };
import indonesianStrings from "../languages/id/strings.json" with { type: "json" };
import japaneseStrings from "../languages/ja/strings.json" with { type: "json" };
import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from "./locale-policy.js";
import {
    readDisplayLanguages,
    selectSupportedLanguage,
    requireTranslation,
} from "./i18n.js";
import { bindCapability } from "./capabilities.js";

const log = bindCapability("ui:log");
const catalogs = {
    de: germanStrings,
    en: englishStrings,
    id: indonesianStrings,
    ja: japaneseStrings,
};

/** Resolve startup and failure messages without waiting for a network request. */
export function bundledStrings(preferredLanguages) {
    let locale = DEFAULT_LOCALE;
    try {
        locale = selectSupportedLanguage(
            preferredLanguages ?? readDisplayLanguages(),
            SUPPORTED_LOCALES,
        );
    } catch (error) {
        log("error", "preferred_languages_read_failed", {
            operation: "bundledStrings",
            errorName: error?.name,
        });
    }
    const catalog = catalogs[locale];
    return {
        locale,
        translate(key) {
            const value = Object.hasOwn(catalog, key)
                ? catalog[key]
                : undefined;
            return requireTranslation(
                value?.trim() ? value : catalogs[DEFAULT_LOCALE][key],
                key,
            );
        },
    };
}
