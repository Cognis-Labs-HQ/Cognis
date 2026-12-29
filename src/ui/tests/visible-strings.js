import { JSDOM } from "jsdom";
import { parsers } from "prettier/plugins/typescript";

const visibleFields = new Set([
    "label",
    "categoryLabel",
    "category",
    "searchCategory",
    "data-search-category",
    "title",
    "message",
    "description",
    "textContent",
    "innerText",
    "aria-label",
    "aria-description",
    "alt",
    "placeholder",
    "ariaLabel",
    "tooltip",
    "heading",
    "subtitle",
    "noResultsText",
    "searchingText",
    "errorText",
    "confirmLabel",
]);
// Icons, format units, template tokens and technical examples.
const nonProse = new Set([
    "i",
    "Cognis",
    "memberOf",
    "DN",
    "{username}",
    "{displayName}",
    "/dashboard",
    "https://github.com/owner/repo",
    "v1.0.0",
    "{{}} ({{}}s)",
    "{{}} pt",
]);
const key = (node) => node?.name ?? node?.value;

/** Report literal UI copy in DOM writes, UI metadata and interpolated markup. */
export function visibleStrings(source) {
    const issues = [];
    function report(node, text) {
        if (typeof text !== "string" || !/[a-z]/i.test(text)) return;
        if (
            nonProse.has(text.trim()) ||
            /^&(times|lt|gt|#x[0-9a-f]+);$/i.test(text.trim())
        )
            return;
        issues.push({ line: node.loc.start.line, text: text.trim() });
    }
    function isCopyVariable(name) {
        return /(?:Label|Message|Tooltip|Placeholder|Heading|Title)$/.test(
            name ?? "",
        );
    }
    function inspect(node, visible = false) {
        if (!node?.type) return;
        if (node.type === "Literal" || node.type === "TemplateLiteral") {
            const text =
                node.type === "Literal"
                    ? node.value
                    : node.quasis.map((part) => part.value.cooked).join("{{}}");
            if (typeof text !== "string") return;
            const markup = /<\/?[A-Za-z]/.test(text);
            if (visible && !markup) report(node, text);
            if (markup) {
                for (const match of text.matchAll(/>([^<>]+)</g))
                    report(node, match[1]);
                for (const match of text.matchAll(
                    /\s(?:aria-label|aria-description|title|placeholder|alt|data-search-category)=["']([^"']+)["']/gi,
                ))
                    report(node, match[1]);
            }
        }
        for (const [field, child] of Object.entries(node)) {
            if (["loc", "range", "comments", "tokens"].includes(field))
                continue;
            let display = false;
            if (
                node.type === "LogicalExpression" &&
                field === "right" &&
                (node.left.object?.name === "labels" ||
                    key(node.left.callee?.property) === "translate" ||
                    key(node.left.expression?.callee?.property) ===
                        "translate") &&
                node.operator !== "&&"
            )
                display = true;
            if (node.type === "AssignmentExpression" && field === "right")
                display =
                    visibleFields.has(key(node.left.property)) ||
                    isCopyVariable(key(node.left));
            if (node.type === "Property" && field === "value")
                display = visibleFields.has(key(node.key));
            if (node.type === "AssignmentPattern" && field === "right")
                display =
                    visibleFields.has(key(node.left)) ||
                    isCopyVariable(key(node.left));
            if (node.type === "VariableDeclarator" && field === "init")
                display = isCopyVariable(key(node.id));
            if (
                visible &&
                ((node.type === "ConditionalExpression" && field !== "test") ||
                    node.type === "LogicalExpression" ||
                    (node.type === "BinaryExpression" && node.operator === "+"))
            )
                display = true;
            if (node.type === "CallExpression" && field === "arguments") {
                const method = key(node.callee.property);
                child.forEach((arg, index) =>
                    inspect(
                        arg,
                        (method === "setAttribute" &&
                            index === 1 &&
                            visibleFields.has(node.arguments[0]?.value)) ||
                            method === "createTextNode" ||
                            method === "showToast" ||
                            (key(node.callee) === "showToast" && index === 0),
                    ),
                );
            } else if (Array.isArray(child))
                child.forEach((item) => inspect(item));
            else if (child && typeof child === "object")
                inspect(child, display);
        }
    }
    inspect(parsers.typescript.parse(source));
    return issues;
}

export function markupIssues(source) {
    const issues = [];
    const fragment = JSDOM.fragment(source);
    function check(text) {
        const value = text.replace(/\{+[^{}]+\}+/g, "").trim();
        if (/[a-z]/i.test(value) && value !== "Cognis") issues.push(value);
    }
    function walk(root) {
        for (const child of root.childNodes) {
            if (child.nodeType === 3) check(child.textContent);
            if (child.nodeType !== 1 || child.matches("style,script")) continue;
            for (const attribute of [
                "aria-label",
                "title",
                "placeholder",
                "alt",
                "aria-description",
                "data-search-category",
            ]) {
                if (
                    child.hasAttribute(attribute) &&
                    !child.hasAttribute("data-i18n-" + attribute)
                )
                    check(child.getAttribute(attribute));
            }
            if (!child.hasAttribute("data-i18n"))
                walk(child.localName === "template" ? child.content : child);
        }
    }
    walk(fragment);
    return issues;
}
