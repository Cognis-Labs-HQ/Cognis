// Keep XML authoritative. Rebuild every synchronous JSON catalog together.
import { readFile, writeFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { SUPPORTED_LOCALES } from "../../ui/reuse/locale-policy.js";

for (const locale of SUPPORTED_LOCALES) {
    const directory = new URL(`../../ui/languages/${locale}/`, import.meta.url);
    const xml = await readFile(new URL("strings.xml", directory), "utf8");
    const { window } = new JSDOM(xml, { contentType: "application/xml" });
    const strings = new Map();
    for (const node of window.document.querySelectorAll("resources > string")) {
        const key = node.getAttribute("name");
        const value = node.textContent.trim();
        if (!key || !value || strings.has(key))
            throw new Error(`Invalid translation: ${locale}/${key}`);
        strings.set(key, value);
    }
    window.close();
    await writeFile(
        new URL("strings.json", directory),
        JSON.stringify(Object.fromEntries(strings), null, 4) + "\n",
    );
}
