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

function alternatives(node, owners, visiting = new Set(), line) {
    node = unwrapExpression(node);
    const expand = (expression) =>
        alternatives(expression, owners, visiting, line);
    if (node?.type === "Identifier") {
        const value = findInitializer(owners, node);
        if (!value || visiting.has(value)) return [{ visiting, line }];
        return alternatives(
            value,
            owners,
            new Set([...visiting, value]),
            line ?? node.loc.start.line,
        );
    }
    if (node?.type === "ConditionalExpression")
        return [...expand(node.consequent), ...expand(node.alternate)];
    if (node?.type === "LogicalExpression") {
        // A short-circuited && can only return a falsy left operand.
        const left =
            node.operator === "&&" ? [{ visiting, line }] : expand(node.left);
        return [...left, ...expand(node.right)];
    }
    return [{ node, visiting, line }];
}

function concatenate(left, right) {
    return left.flatMap((prefix) =>
        right.map((suffix) => [...prefix, ...suffix]),
    );
}

// Null fragments represent runtime values and are only rendered for diagnostics.
function messageParts(expression, owners, visiting) {
    return alternatives(expression, owners, visiting).flatMap(
        ({ node, visiting }) => {
            if (node?.type === "Literal" && typeof node.value === "string")
                return [[node.value]];
            if (node?.type === "TemplateLiteral") {
                let variants = [[]];
                for (const [index, part] of node.quasis.entries()) {
                    const text = part.value.cooked ?? part.value.raw;
                    variants = variants.map((prefix) => [...prefix, text]);
                    if (node.expressions[index])
                        variants = concatenate(
                            variants,
                            messageParts(
                                node.expressions[index],
                                owners,
                                visiting,
                            ),
                        );
                }
                return variants;
            }
            if (node?.type === "BinaryExpression" && node.operator === "+")
                return concatenate(
                    messageParts(node.left, owners, visiting),
                    messageParts(node.right, owners, visiting),
                );
            if (
                node?.type === "NewExpression" &&
                /Error$/.test(name(node.callee))
            )
                return messageParts(node.arguments[0], owners, visiting);
            return [[null]];
        },
    );
}

function staticText(node, owners) {
    const variants = messageParts(node, owners);
    if (variants.length !== 1 || variants[0].includes(null)) return null;
    return variants[0].join("");
}

function isErrorLevel(node, owners, visiting) {
    return messageParts(node, owners, visiting).some(
        (parts) => !parts.includes(null) && levels.has(parts.join("")),
    );
}

function loggerKind(node, owners, seen = new Set()) {
    node = unwrapExpression(node);
    if (
        node?.type === "CallExpression" &&
        capabilityLookups.has(name(node.callee))
    ) {
        const capability = staticText(node.arguments[0], owners);
        if (
            [
                "ui:log",
                "logging:log",
                "logging:logger",
                "logging:browser",
            ].includes(capability)
        )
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
    if (!kind || !isErrorLevel(node.arguments[0], owners)) return [];
    // The browser gateway treats any string after the level as message text.
    return kind === "ui:log" ? node.arguments.slice(1) : [node.arguments[1]];
}

function messageCandidates(argument, owners, stringsOnly, initial) {
    function collect(argument, visiting, line) {
        return alternatives(argument, owners, visiting, line).flatMap(
            ({ node, visiting, line }) => {
                if (!node) return [];
                if (node.type === "ObjectExpression") {
                    if (stringsOnly) return [];
                    return node.properties
                        .filter((property) =>
                            ["event", "msg", "message"].includes(
                                name(property.key),
                            ),
                        )
                        .flatMap((property) =>
                            collect(property.value, visiting, line),
                        );
                }
                if (
                    node.type === "NewExpression" &&
                    /Error$/.test(name(node.callee))
                )
                    return stringsOnly
                        ? []
                        : collect(
                              node.arguments[0],
                              visiting,
                              line ?? node.loc.start.line,
                          );
                return messageParts(node, owners, visiting)
                    .filter((parts) =>
                        parts.some((part) => /\p{L}/u.test(part ?? "")),
                    )
                    .map((parts) => ({
                        line: line ?? node.loc.start.line,
                        message: parts.map((part) => part ?? "slot").join(""),
                    }));
            },
        );
    }
    return collect(argument, initial?.visiting, initial?.line);
}

function structuredBrowserMessages(entry, owners) {
    return alternatives(entry, owners).flatMap(({ node, visiting, line }) => {
        if (node?.type !== "ObjectExpression") return [];
        const fields = new Map(
            node.properties
                .filter((property) => property.type === "Property")
                .map((property) => [
                    property.computed
                        ? staticText(property.key, owners)
                        : name(property.key),
                    property.value,
                ]),
        );
        if (!isErrorLevel(fields.get("level"), owners, visiting)) return [];
        const candidates = [fields.get("message"), fields.get("meta")].flatMap(
            (value) =>
                messageCandidates(value, owners, true, { visiting, line }),
        );
        for (const detail of alternatives(
            fields.get("details"),
            owners,
            visiting,
            line,
        )) {
            if (detail.node?.type !== "ArrayExpression") continue;
            for (const item of detail.node.elements)
                candidates.push(
                    ...messageCandidates(item, owners, true, detail),
                );
        }
        return candidates;
    });
}

export function errorLogEvents(source) {
    if (!/\b(?:error|fatal|logError)\b/.test(source)) return [];
    const tree = parsers.typescript.parse(source);
    const owners = collectScopes(tree);
    const issues = [];
    walk(tree, (node) => {
        if (node.type !== "CallExpression") return;
        const kind = loggerKind(node.callee, owners);
        const candidates =
            kind === "logging:browser"
                ? structuredBrowserMessages(node.arguments[0], owners)
                : messageArguments(node, owners, kind).flatMap((argument) =>
                      messageCandidates(argument, owners, kind === "ui:log"),
                  );
        for (const { line, message } of candidates)
            if (!eventId.test(message)) issues.push({ line, message });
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
