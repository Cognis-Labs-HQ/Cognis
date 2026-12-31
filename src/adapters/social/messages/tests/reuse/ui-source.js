import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export function readMessagesUiBundle() {
    const uiDirectory = fileURLToPath(new URL("../../ui/", import.meta.url));
    return readdirSync(uiDirectory, { recursive: true })
        .filter((entry) => entry.endsWith(".js") || entry.endsWith(".mjs"))
        .sort()
        .map((entry) => readFileSync(join(uiDirectory, entry), "utf8"))
        .join("\n");
}
