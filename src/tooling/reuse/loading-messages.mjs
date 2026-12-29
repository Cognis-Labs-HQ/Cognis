import { readCatalog } from "../../ui/reuse/read-catalog.js";

/** Extract the eager loading copy from the default XML catalog. */
export function loadingMessagesFromXml(xml) {
    return extractMessages(
        xml,
        [1, 2, 3, 4].map((index) => `ui.reuse.loading_joke_${index}`),
    );
}

/** Keep crash reporting usable when the translation service itself fails. */
export function emergencyMessagesFromXml(xml) {
    return extractMessages(xml, [
        "ui.shared.brand.name",
        "ui.reuse.unknown",
        "ui.reuse.unknown_error",
        "ui.reuse.copy",
        "ui.reuse.dismiss",
        ...Array.from(
            xml.matchAll(/<string name="(ui\.reuse\.runtime_error_\w+)">/g),
            (match) => match[1],
        ),
    ]);
}

function extractMessages(xml, keys) {
    const catalog = readCatalog(xml);
    return Object.fromEntries(
        keys.map((key) => {
            const value = catalog.get(key);
            if (!value?.trim()) throw new Error(`Missing translation: ${key}`);
            return [key, value];
        }),
    );
}
