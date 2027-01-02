import { readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";

export function readMessagesUiBundle() {
    const uiDirectory = fileURLToPath(new URL("../../ui/", import.meta.url));
    return readdirSync(uiDirectory, { recursive: true })
        .filter((entry) => entry.endsWith(".js") || entry.endsWith(".mjs"))
        .sort()
        .map((entry) => readFileSync(join(uiDirectory, entry), "utf8"))
        .join("\n");
}

export function relativeUiImports(filename, imports) {
    const directory = posix.dirname(filename);
    return Object.fromEntries(
        Object.entries(imports).map(([specifier, value]) => {
            if (!specifier.startsWith("./")) return [specifier, value];
            const relative = posix.relative(directory, specifier);
            return [
                relative.startsWith(".") ? relative : "./" + relative,
                value,
            ];
        }),
    );
}
