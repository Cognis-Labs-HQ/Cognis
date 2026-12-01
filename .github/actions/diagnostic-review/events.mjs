import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("package.json"));
const { parsers } = require("prettier/plugins/typescript");
const levels = new Set(["error", "fatal"]);
const loggerNames =
    /^(?:log|logger|writeConsoleLog|diagnostic|emitLog|[a-z]+Logger)$/i;
const eventId = /^[a-z][a-z0-9]*(?:[._:-][a-z0-9]+)+$/;

function walk(node, visit) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
        for (const child of node) walk(child, visit);
        return;
    }
    if (typeof node.type !== "string") return;
    visit(node);
    for (const value of Object.values(node)) walk(value, visit);
}

function name(node) {
    if (node?.type === "Identifier") return node.name;
    if (node?.type === "Literal") return node.value;
    if (node?.type === "MemberExpression") return name(node.property);
}

function bindsLogger(node) {
    return (
        node?.type === "CallExpression" &&
        ["bindCapability", "bind", "get", "require"].includes(
            name(node.callee),
        ) &&
        ["ui:log", "logging:log", "logging:logger"].includes(
            name(node.arguments[0]),
        )
    );
}

function messageText(node, bindings, visiting = new Set()) {
    if (node?.type === "Literal" && typeof node.value === "string")
        return node.value;
    if (node?.type === "TemplateLiteral") {
        const parts = node.quasis.map(
            (part) => part.value.cooked ?? part.value.raw,
        );
        return parts.some(Boolean) ? parts.join("slot") : null;
    }
    if (node?.type === "BinaryExpression" && node.operator === "+") {
        const left = messageText(node.left, bindings, visiting);
        const right = messageText(node.right, bindings, visiting);
        if (left == null && right == null) return null;
        return (left ?? "slot") + (right ?? "slot");
    }
    if (node?.type === "Identifier" && !visiting.has(node.name)) {
        const value = bindings.get(node.name);
        if (!value) return null;
        return messageText(value, bindings, new Set([...visiting, node.name]));
    }
    if (node?.type === "NewExpression" && /Error$/.test(name(node.callee)))
        return messageText(node.arguments[0], bindings, visiting);
    return null;
}

function messageArguments(node, aliases, bindings) {
    const callee = node.callee;
    const method = name(callee);
    const receiver = name(callee?.object);
    const isLogger = (value) =>
        loggerNames.test(value ?? "") || aliases.has(value);
    if (levels.has(method)) {
        if (receiver === "console") return node.arguments;
        if (isLogger(receiver) || callee?.object?.type === "ThisExpression") {
            const [first, second] = node.arguments;
            return first?.type === "ObjectExpression"
                ? [first, second]
                : [first];
        }
    }
    if (method === "logError") return [node.arguments[0]];
    const level = messageText(node.arguments[0], bindings);
    return (isLogger(method) || bindsLogger(callee)) && levels.has(level)
        ? [node.arguments[1]]
        : [];
}

function messageCandidates(argument) {
    if (argument?.type === "ConditionalExpression") {
        return [
            ...messageCandidates(argument.consequent),
            ...messageCandidates(argument.alternate),
        ];
    }
    if (argument?.type === "ObjectExpression") {
        return argument.properties
            .filter((property) =>
                ["event", "msg", "message"].includes(name(property.key)),
            )
            .flatMap((property) => messageCandidates(property.value));
    }
    return [argument];
}

export function errorLogEvents(source) {
    if (!/\b(?:error|fatal|logError)\b/.test(source)) return [];
    const tree = parsers.typescript.parse(source);
    const aliases = new Set();
    const bindings = new Map();
    const seen = new Set();
    const duplicates = new Set();
    walk(tree, (node) => {
        if (node.type !== "VariableDeclarator" || node.id.type !== "Identifier")
            return;
        const identifier = node.id.name;
        if (seen.has(identifier)) duplicates.add(identifier);
        seen.add(identifier);
        const value = node.init;
        if (!value) return;
        bindings.set(identifier, value);
        if (bindsLogger(value)) aliases.add(identifier);
    });
    for (const identifier of duplicates) bindings.delete(identifier);
    const issues = [];
    walk(tree, (node) => {
        if (node.type !== "CallExpression") return;
        for (const argument of messageArguments(node, aliases, bindings)) {
            for (const candidate of messageCandidates(argument)) {
                const message = messageText(candidate, bindings);
                if (
                    !message ||
                    !/\p{L}/u.test(message) ||
                    eventId.test(message)
                )
                    continue;
                issues.push({ line: candidate.loc.start.line, message });
            }
        }
    });
    return issues;
}

export function addedEvents(before, after) {
    const counts = new Map();
    for (const { message } of before)
        counts.set(message, (counts.get(message) ?? 0) + 1);
    return after.filter(({ message }) => {
        const remaining = counts.get(message) ?? 0;
        if (!remaining) return true;
        counts.set(message, remaining - 1);
        return false;
    });
}
