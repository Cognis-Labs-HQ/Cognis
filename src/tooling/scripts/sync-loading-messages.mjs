import { DEFAULT_LOCALE } from "../../ui/reuse/locale-policy.js";
// Regenerate startup and emergency copy from the default locale catalog.
import { readFile, writeFile } from "node:fs/promises";
import {
    loadingMessagesFromXml,
    emergencyMessagesFromXml,
} from "../reuse/loading-messages.mjs";
const directory = new URL(
    `../../ui/languages/${DEFAULT_LOCALE}/`,
    import.meta.url,
);
const xml = await readFile(new URL("strings.xml", directory), "utf8");
for (const [file, messages] of [
    ["loading", loadingMessagesFromXml(xml)],
    ["runtime-error", emergencyMessagesFromXml(xml)],
]) {
    await writeFile(
        new URL(`../${file}.json`, directory),
        JSON.stringify(messages, null, 4) + "\n",
    );
}
