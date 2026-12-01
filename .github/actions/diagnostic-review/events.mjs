import { createRequire } from "node:module";
import { resolve } from "node:path";
import { collectScopes, findInitializer } from "./scopes.mjs";

const require = createRequire(resolve("package.json"));
const { parsers } = require("prettier/plugins/typescript");
const levels = new Set(["error", "fatal"]);
const loggerNames =
    /^(?:log|logger|writeConsoleLog|diagnostic|emitLog|[a-z]+Logger)$/i;
const eventId = /^[a-z][a-z0-9]*(?:[._:-][a-z0-9]+)+$/;
const capabilityLookups = new Set([
    "bindCapability",
    "bind",
    "get",
    "getCapability",
    "require",
    "requireCapability",
]);
const transparentExpressions = new Set([
    "ChainExpression",
    "TSAsExpression",
    "TSInstantiationExpression",
    "TSNonNullExpression",
    "TSSatisfiesExpression",
    "TSTypeAssertion",
]);

function unwrapExpression(node) {
    while (transparentExpressions.has(node?.type)) node = node.expression;
    return node;
}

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

// Null fragments represent runtime values and are only rendered for diagnostics.
function messageParts(node, owners, visiting = new Set()) {
    node = unwrapExpression(node);
    if (node?.type === "Literal" && typeof node.value === "string")
        return [node.value];
    if (node?.type === "TemplateLiteral") {
        return node.quasis.flatMap((part, index) => {
            const text = part.value.cooked ?? part.value.raw;
            const expression = node.expressions[index];
            return expression
                ? [
                      text,
                      ...(messageParts(expression, owners, visiting) ?? [null]),
                  ]
                : [text];
        });
    }
    if (node?.type === "BinaryExpression" && node.operator === "+") {
        const left = messageParts(node.left, owners, visiting);
        const right = messageParts(node.right, owners, visiting);
        if (left == null && right == null) return null;
        return [...(left ?? [null]), ...(right ?? [null])];
    }
    if (node?.type === "Identifier") {
        const value = findInitializer(owners, node);
        if (!value || visiting.has(value)) return null;
        return messageParts(value, owners, new Set([...visiting, value]));
    }
    if (node?.type === "NewExpression" && /Error$/.test(name(node.callee)))
        return messageParts(node.arguments[0], owners, visiting);
    return null;
}

function staticText(node, owners) {
    const parts = messageParts(node, owners);
    return parts && !parts.includes(null) ? parts.join("") : null;
}

function loggerKind(node, owners, seen = new Set()) {
    node = unwrapExpression(node);
    if (
        node?.type === "CallExpression" &&
        capabilityLookups.has(name(node.callee))
    ) {
        const capability = staticText(node.arguments[0], owners);
        if (["ui:log", "logging:log", "logging:logger"].includes(capability))
            return capability;
    }
    if (node?.type === "Identifier") {
        const value = findInitializer(owners, node);
        if (value && !seen.has(value)) {
            const kind = loggerKind(value, owners, new Set([...seen, value]));
            if (kind) return kind;
        }
    }
    return loggerNames.test(name(node) ?? "") ? "logger" : null;
}

function messageArguments(node, owners, kind) {
    const callee = node.callee;
    const method = name(callee);
    const receiver = name(callee?.object);
    if (levels.has(method)) {
        if (receiver === "console") return node.arguments;
        if (
            loggerKind(callee?.object, owners) ||
            callee?.object?.type === "ThisExpression"
        ) {
            const [first, second] = node.arguments;
            return first?.type === "ObjectExpression"
                ? [first, second]
                : [first];
        }
    }
    if (method === "logError") return [node.arguments[0]];
    if (!kind || !levels.has(staticText(node.arguments[0], owners))) return [];
    // The browser gateway treats any string after the level as message text.
    return kind === "ui:log" ? node.arguments.slice(1) : [node.arguments[1]];
}

function messageCandidates(argument, owners, stringsOnly) {
    function collect(argument, visiting, line) {
        argument = unwrapExpression(argument);
        if (!argument) return [];
        if (argument.type === "Identifier") {
            const value = findInitializer(owners, argument);
            if (!value || visiting.has(value)) return [];
            return collect(
                value,
                new Set([...visiting, value]),
                line ?? argument.loc.start.line,
            );
        }
        if (argument.type === "ConditionalExpression") {
            return [
                ...collect(argument.consequent, visiting, line),
                ...collect(argument.alternate, visiting, line),
            ];
        }
        if (argument.type === "LogicalExpression") {
            const right = collect(argument.right, visiting, line);
            // A short-circuited && can only return a falsy left operand.
            return argument.operator === "&&"
                ? right
                : [...collect(argument.left, visiting, line), ...right];
        }
        if (argument.type === "ObjectExpression") {
            if (stringsOnly) return [];
            return argument.properties
                .filter((property) =>
                    ["event", "msg", "message"].includes(name(property.key)),
                )
                .flatMap((property) => collect(property.value, visiting, line));
        }
        if (
            argument.type === "NewExpression" &&
            /Error$/.test(name(argument.callee))
        )
            return stringsOnly
                ? []
                : collect(
                      argument.arguments[0],
                      visiting,
                      line ?? argument.loc.start.line,
                  );
        const parts = messageParts(argument, owners, visiting);
        if (!parts?.some((part) => part !== null && /\p{L}/u.test(part)))
            return [];
        return [
            {
                line: line ?? argument.loc.start.line,
                message: parts.map((part) => part ?? "slot").join(""),
            },
        ];
    }
    return collect(argument, new Set());
}

export function errorLogEvents(source) {
    if (!/\b(?:error|fatal|logError)\b/.test(source)) return [];
    const tree = parsers.typescript.parse(source);
    const owners = collectScopes(tree);
    const issues = [];
    walk(tree, (node) => {
        if (node.type !== "CallExpression") return;
        const kind = loggerKind(node.callee, owners);
        for (const argument of messageArguments(node, owners, kind)) {
            for (const { line, message } of messageCandidates(
                argument,
                owners,
                kind === "ui:log",
            )) {
                if (eventId.test(message)) continue;
                issues.push({ line, message });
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
