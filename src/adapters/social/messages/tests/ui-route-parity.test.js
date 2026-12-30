import test from "node:test";
import assert from "node:assert/strict";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readdirSync, readFileSync, statSync } from "node:fs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../..");
const SOCIAL_MESSAGES_BASE = "/api/v1/social/messages";
const SEARCH_SOURCE = readFileSync(
    resolve(ROOT, "src/adapters/social/messages/ui/search/index.js"),
    "utf8",
);
const APP_SOURCE = readFileSync(
    resolve(ROOT, "src/adapters/social/messages/ui/app.js"),
    "utf8",
);

test("messages leaves host provider and navbar loading to the shared page lifecycle", () => {
    assert.doesNotMatch(APP_SOURCE, /ensureUiProvidersLoaded/);
    assert.doesNotMatch(APP_SOURCE, /ensureNavbarPluginsLoaded/);
});

test("global message search imports its authenticated API client", () => {
    assert.match(
        SEARCH_SOURCE,
        /import \{ apiFetch \} from "\/static\/reuse\/api-client\.js";/,
    );
});

test("new-room search requests the shared user result filter", () => {
    assert.match(
        APP_SOURCE,
        /endpoint: "\/api\/v1\/social\/messages\/users\/lookup",\s*placeholder: i18n\.translate\("ui\.layout\.search\.placeholder"\),\s*typeFilter: "user"/,
    );
});

function collectFilePathsRecursively(directoryPath) {
    const files = [];
    for (const entryName of readdirSync(directoryPath)) {
        const entryPath = join(directoryPath, entryName);
        const entryStats = statSync(entryPath);
        if (entryStats.isDirectory()) {
            files.push(...collectFilePathsRecursively(entryPath));
            continue;
        }
        files.push(entryPath);
    }
    return files;
}

function extractSocialMessagesApiPaths(source) {
    const matchedPaths = new Set();
    const normalizedSource = source.replace(/\\\//g, "/");
    const pattern = /\/api\/v1\/social\/messages[\w/-]*/g;
    let match;
    while ((match = pattern.exec(normalizedSource)) !== null) {
        const normalizedPath = match[0].replace(/\/+$/, "");
        if (normalizedPath.startsWith(SOCIAL_MESSAGES_BASE)) {
            matchedPaths.add(normalizedPath);
        }
    }
    return matchedPaths;
}

function collectPaths(filePaths) {
    const paths = new Set();
    for (const filePath of filePaths) {
        const source = readFileSync(filePath, "utf8");
        for (const path of extractSocialMessagesApiPaths(source)) {
            paths.add(path);
        }
    }
    return [...paths].sort();
}

function hasRouteCoverage(firstPath, secondPath) {
    return (
        firstPath === secondPath ||
        firstPath.startsWith(`${secondPath}/`) ||
        secondPath.startsWith(`${firstPath}/`)
    );
}

function isUiSourceFile(filePath) {
    if (!filePath.includes("/ui/")) return false;
    if (filePath.includes("/tests/")) return false;
    return (
        filePath.endsWith(".js") ||
        filePath.endsWith(".ts") ||
        filePath.endsWith(".mjs")
    );
}

const ROUTE_FILE_PATHS = collectFilePathsRecursively(
    resolve(ROOT, "src/adapters/social/messages/routes"),
).filter((filePath) => filePath.endsWith(".ts") || filePath.endsWith(".js"));
const CALLER_FILE_PATHS = [
    ...collectFilePathsRecursively(resolve(ROOT, "src/adapters")).filter(
        isUiSourceFile,
    ),
];

test("social messages UI callers only reference defined API routes", () => {
    const calledPaths = collectPaths(CALLER_FILE_PATHS);
    const definedPaths = collectPaths(ROUTE_FILE_PATHS);
    const undefinedCalls = calledPaths.filter(
        (calledPath) =>
            !definedPaths.some((definedPath) =>
                hasRouteCoverage(calledPath, definedPath),
            ),
    );
    assert.deepEqual(
        undefinedCalls,
        [],
        `Undefined social messages API calls found:\n${undefinedCalls.join("\n")}`,
    );
});

test("social messages route definitions are referenced by UI callers", () => {
    const calledPaths = collectPaths(CALLER_FILE_PATHS);
    const definedPaths = collectPaths(ROUTE_FILE_PATHS).filter(
        (definedPath) => definedPath !== SOCIAL_MESSAGES_BASE,
    );
    const unusedDefinitions = definedPaths.filter(
        (definedPath) =>
            !calledPaths.some((calledPath) =>
                hasRouteCoverage(calledPath, definedPath),
            ),
    );
    assert.deepEqual(
        unusedDefinitions,
        [],
        `Unused social messages route definitions found:\n${unusedDefinitions.join("\n")}`,
    );
});

const ROOM_RENDER_SOURCE = readFileSync(
    resolve(ROOT, "src/adapters/social/messages/ui/room-render.js"),
    "utf8",
);
const MESSAGE_RENDER_SOURCE = readFileSync(
    resolve(ROOT, "src/adapters/social/messages/ui/message-render.js"),
    "utf8",
);
const MESSAGE_FLOWS_SOURCE = readFileSync(
    resolve(ROOT, "src/adapters/social/messages/ui/flows.js"),
    "utf8",
);
test("messages exposes neutral flows for contributed room actions", () => {
    assert.doesNotMatch(APP_SOURCE, /social:callUi/);
    assert.match(APP_SOURCE, /resolveRoomActions/);
    assert.match(APP_SOURCE, /activateRoomAction/);
    assert.match(APP_SOURCE, /cognis:call-moved-to-pip/);
    assert.doesNotMatch(MESSAGE_RENDER_SOURCE, /renderActiveCallEvent/);
    assert.match(ROOM_RENDER_SOURCE, /data-room-action/);
    assert.match(ROOM_RENDER_SOURCE, /placement === "after-header"/);
    assert.match(ROOM_RENDER_SOURCE, /messages-room-action-banner/);
    assert.doesNotMatch(ROOM_RENDER_SOURCE, /start_video_call/);
    assert.match(ROOM_RENDER_SOURCE, /aria-pressed/);
    assert.match(MESSAGE_FLOWS_SOURCE, /messages:formatRoomEvent/);
    assert.match(MESSAGE_RENDER_SOURCE, /await formatRoomEventText/);
});
