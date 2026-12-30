import { DEFAULT_LOCALE } from "../reuse/locale-policy.js";
import { readCatalog } from "../reuse/read-catalog.js";
import { markupIssues, visibleStrings } from "./visible-strings.js";
import test from "node:test";
import assert from "node:assert/strict";
import { globSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function walk(dir) {
    const discoveredFiles = [];
    for (const directoryEntry of readdirSync(dir)) {
        const entryPath = join(dir, directoryEntry);
        const entryStat = statSync(entryPath);
        if (entryStat.isDirectory()) discoveredFiles.push(...walk(entryPath));
        else discoveredFiles.push(entryPath);
    }
    return discoveredFiles;
}

const JS_ROOTS = ["src/ui/app", "src/ui/layouts"];

// Rules for quoted string literals (single/double quotes).
// Strings must have both letters AND whitespace to be considered user-facing by
// this check, so single-word labels are handled by the template-literal check below.
function isAllowed(value) {
    const trimmedValue = value.trim();
    if (trimmedValue.startsWith("<") && trimmedValue.endsWith(">")) return true;
    if (!trimmedValue) return true;
    if (trimmedValue.startsWith("ui.")) return true;
    if (/^cognis_|^application\/|^content-type$/.test(trimmedValue))
        return true;
    if (/^\/?[a-z0-9_./:-]+$/i.test(trimmedValue)) return true;
    if (/^Inter, Arial, sans-serif$/.test(trimmedValue)) return true;
    // Space-separated CSS class name tokens are not user-facing strings.
    if (/^[a-z][a-z0-9-]*( [a-z][a-z0-9-]*)+$/.test(trimmedValue)) return true;
    // Comma-separated element names are CSS selectors, not visible labels.
    if (/^[a-z][a-z0-9-]*(,\s*[a-z][a-z0-9-]*)+$/.test(trimmedValue))
        return true;
    if (trimmedValue.includes("${")) return true;
    if (trimmedValue.startsWith(".")) return true;
    if (/^aria-[a-z-]+="[a-z-]+"$/.test(trimmedValue)) return true;
    if (trimmedValue.includes("#") && trimmedValue.includes(",")) return true;
    if (
        /^(none|fade|float|dark|admin|user|enabled|disabled|available|ok|core|page|active)$/.test(
            trimmedValue,
        )
    )
        return true;
    // Regex character-class suffixes (e.g. `]$/g,`) can become false positives
    // when the quoted replacement argument immediately follows a `"` inside a
    // regex character class like /^['"]|['"]$/g. The pattern has letters (flag
    // chars) and trailing whitespace so it passes the basic letter+space gate,
    // but it is not user-facing text.
    if (/\$\/[gimsuy]*,?$/.test(trimmedValue)) return true;
    return false;
}

// Rules for literal text nodes extracted from HTML inside template literals.
// These are the characters that appear directly between > and < with no
// interpolation, so the bar is intentionally strict.
function isAllowedTemplateTextNode(value) {
    const trimmedValue = value.trim();
    if (!trimmedValue) return true;
    if (!/[A-Za-z]/.test(trimmedValue)) return true; // symbols, emoji, numbers only
    // Animation/motion values that double as <option> display text in settings
    if (/^(none|fade|float)$/.test(trimmedValue)) return true;
    return false;
}

test("no hardcoded user-facing string literals in ui js", () => {
    const hits = [];
    for (const root of JS_ROOTS) {
        for (const file of walk(root)) {
            if (!file.endsWith(".js")) continue;
            const src = readFileSync(file, "utf8");
            for (const match of src.matchAll(/(['"])((?:\\.|(?!\1).)*)\1/g)) {
                const value = match[2];
                if (!/[A-Za-z]/.test(value) || !/\s/.test(value)) continue;
                if (isAllowed(value)) continue;
                hits.push(`${file}: ${value.trim()}`);
            }
        }
    }
    assert.equal(
        hits.length,
        0,
        `Hardcoded UI strings found:\n${[...new Set(hits)].join("\n")}`,
    );
});

test("no hardcoded text nodes inside HTML template literals in ui js", () => {
    const hits = [];
    for (const root of JS_ROOTS) {
        for (const file of walk(root)) {
            if (!file.endsWith(".js")) continue;
            const src = readFileSync(file, "utf8");
            // Extract simple (non-nested) template literal segments.
            // Each match captures the literal content between backticks.
            // Note: this regex does not handle escaped backticks (\`) or nested
            // template literals (template expressions containing their own backtick
            // strings). Those patterns do not currently exist in this codebase; if
            // they are introduced, this check should be updated accordingly.
            for (const [, content] of src.matchAll(/`([^`]*)`/g)) {
                // Match literal text between a closing and opening HTML tag.
                // The character class excludes backtick, `$`, `{`, and `}` so that
                // interpolated expressions never produce a false positive. Quotes are
                // intentionally allowed so that apostrophes and quoted phrases in text
                // content (e.g. "It's done") are still detected.
                for (const [, text] of content.matchAll(
                    />([^<>`${}]+)(?=<)/g,
                )) {
                    const value = text.trim();
                    if (!value) continue;
                    if (!/[A-Za-z]/.test(value)) continue;
                    if (isAllowedTemplateTextNode(value)) continue;
                    hits.push(`${file}: "${value}"`);
                }
            }
        }
    }
    assert.equal(
        hits.length,
        0,
        `Hardcoded HTML text nodes in template literals:\n${[...new Set(hits)].join("\n")}`,
    );
});

test("single-word labels are checked in visible contexts only", () => {
    const source = [
        'toggle.textContent = status || "Free";',
        'button.setAttribute("aria-label", "Busy");',
        'const menu = { label: "Shares" };',
        'item.innerHTML = `<button class="${name}">Tentative</button>`;',
        'escapeHtml(labels.close || "Dismiss");',
        'const group = {category: "Pages"};',
        'item.dataset.searchCategory = "Chats";',
        'item.innerHTML = `<a data-search-category="Posts"></a>`;',
        'const title = i18n?.translate("calendar.meeting") ?? "Meeting";',
        'let dismissLabel = "Dismiss";',
        'function render({toggleLabel = "Reveal"}) {}',
        'const genericMessage = options.genericMessage ?? "Try again";',
        'item.dataset.status = "free";',
        'item.title = i18n.translate("ui.title");',
    ].join("\n");
    assert.deepEqual(
        visibleStrings(source).map((issue) => issue.text),
        [
            "Free",
            "Busy",
            "Shares",
            "Tentative",
            "Dismiss",
            "Pages",
            "Chats",
            "Posts",
            "Meeting",
            "Dismiss",
            "Reveal",
            "Try again",
        ],
    );
});

test("core, gateway and adapter UI scripts translate visible literals", () => {
    const issues = [];
    for (const path of globSync([
        "src/ui/{app,layouts,reuse}/**/*.js",
        "src/gateways/*/ui/**/*.js",
        "src/adapters/*/*/ui/**/*.js",
        "src/adapters/share/*/page.js",
    ])) {
        if (/(?:^|\/)(?:tests|fixtures|vendor)\/|\.test\.js$/.test(path))
            continue;
        for (const { line, text } of visibleStrings(readFileSync(path, "utf8")))
            issues.push(`${path}:${line} ${text}`);
    }
    assert.deepEqual(issues, []);
});

test("HTML pages and templates translate text and accessible names", () => {
    assert.deepEqual(
        markupIssues(
            '<button title="Busy">Free</button><button data-i18n="ui.label">Label</button>',
        ),
        ["Busy", "Free"],
    );
    const issues = [];
    for (const path of globSync([
        "src/ui/public/**/*.html",
        "src/gateways/*/ui/**/*.html",
        "src/adapters/*/*/ui/**/*.html",
    ])) {
        if (/(?:^|\/)(?:tests|fixtures|vendor)\//.test(path)) continue;
        for (const value of markupIssues(readFileSync(path, "utf8")))
            issues.push(path + " " + value);
    }
    assert.deepEqual(issues, []);
});

test("provider registrations use translated categories and section labels", () => {
    const issues = [];
    const catalog = readCatalog(
        readFileSync(`src/ui/languages/${DEFAULT_LOCALE}/strings.xml`, "utf8"),
    );
    for (const path of globSync([
        "src/gateways/**/*.ts",
        "src/adapters/**/*.ts",
    ])) {
        if (/(?:^|\/)(?:tests|fixtures|vendor)\/|\.test\.ts$/.test(path))
            continue;
        const source = readFileSync(path, "utf8");
        if (path.includes("/routes/")) {
            for (const [, label] of source.matchAll(
                /\blabel:\s*"([A-Z][^"]*)"/g,
            ))
                issues.push(path + " " + label);
        }
        for (const [, label] of source.matchAll(
            /(?:register(?:Notification)?Category\(|"notify:registerCategory",?\s*\)\?\.\()\s*"[^"]+"\s*,\s*"([^"]+)"/g,
        )) {
            if (!catalog.has(label)) issues.push(path + " " + label);
        }
        for (const [, label] of source.matchAll(
            /register(?:AdminSection|SettingsSection|PageExtension)\(\{[^}]*?\blabel:\s*"([A-Z][^"]*)"/g,
        ))
            issues.push(path + " " + label);
    }
    assert.deepEqual(issues, []);
});
