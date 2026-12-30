import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { SUPPORTED_LOCALES } from "@cognis/core";
import { resolveLanguages } from "../../../api/reuse/preferred-languages.js";
import { readCatalog } from "../../../ui/reuse/read-catalog.js";

const catalogs = new Map<string, Map<string, string>>();

/** Keep literal labels from external providers intact. */
export async function localizeCategories(
    categories: { id: string; label: string }[],
    url: URL,
) {
    const pending = categories.filter(({ label }) => label.startsWith("ui."));
    if (!pending.length) return categories;
    const labels = new Map<string, string>();
    for (const candidate of resolveLanguages(url)) {
        const locale = candidate.split("-")[0];
        if (!SUPPORTED_LOCALES.includes(locale)) continue;
        let catalog = catalogs.get(locale);
        if (!catalog) {
            catalog = readCatalog(
                await readFile(
                    join(
                        process.cwd(),
                        "src",
                        "ui",
                        "languages",
                        locale,
                        "strings.xml",
                    ),
                    "utf8",
                ),
            );
            catalogs.set(locale, catalog);
        }
        for (const { label } of pending) {
            const value = catalog.get(label);
            if (value && !labels.has(label)) labels.set(label, value);
        }
        if (pending.every(({ label }) => labels.has(label))) break;
    }
    return categories.map((category) => ({
        ...category,
        label: labels.get(category.label) ?? category.label,
    }));
}
