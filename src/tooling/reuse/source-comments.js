import { parsers as typescriptParsers } from "prettier/plugins/typescript";
import { parsers as htmlParsers } from "prettier/plugins/html";

const languageByExtension = new Map([
    ["js", "typescript"],
    ["ts", "typescript"],
    ["mjs", "typescript"],
    ["cjs", "typescript"],
    ["mts", "typescript"],
    ["cts", "typescript"],
    ["css", "css"],
    ["html", "html"],
]);

export function commentSourceLanguage(path) {
    return languageByExtension.get(path.split(".").at(-1));
}

function cssComments(source) {
    const comments = [];
    let offset = 0;
    while (offset < source.length) {
        const character = source[offset];
        if (character === "\\") {
            offset += 2;
            continue;
        }
        if (character === '"' || character === "'") {
            const quote = character;
            offset++;
            while (offset < source.length) {
                if (source[offset] === "\\") offset += 2;
                else if (source[offset++] === quote) break;
            }
            continue;
        }
        if (
            source.slice(offset, offset + 4).toLowerCase() === "url(" &&
            !/[\w-]/.test(source[offset - 1] ?? "")
        ) {
            let contentOffset = offset + 4;
            while (/\s/.test(source[contentOffset] ?? "")) contentOffset++;
            if (
                source[contentOffset] !== '"' &&
                source[contentOffset] !== "'"
            ) {
                offset = contentOffset;
                while (offset < source.length) {
                    if (source[offset] === "\\") offset += 2;
                    else if (source[offset++] === ")") break;
                }
                continue;
            }
        }
        if (source.startsWith("/*", offset)) {
            const end = source.indexOf("*/", offset + 2);
            if (end === -1) throw new Error("Unclosed CSS comment");
            comments.push({ text: source.slice(offset + 2, end), offset });
            offset = end + 2;
            continue;
        }
        offset++;
    }
    return comments;
}

function typescriptComments(source) {
    const ast = typescriptParsers.typescript.parse(source);
    return (ast.comments ?? []).map((comment) => ({
        text: comment.value,
        offset: comment.range[0],
    }));
}

function htmlComments(source) {
    const comments = [];
    const ast = htmlParsers.html.parse(source, { parser: "html" });
    function visit(node) {
        const start = node.sourceSpan?.start.offset;
        if (
            typeof node.value === "string" &&
            start !== undefined &&
            source.startsWith("<!--", start)
        ) {
            comments.push({ text: node.value, offset: start });
        }
        if (node.name === "style" || node.name === "script") {
            const type = node.attrs?.find(
                (attribute) => attribute.name === "type",
            )?.value;
            const read =
                node.name === "style" ? cssComments : typescriptComments;
            const supported =
                node.name === "style" ||
                !type ||
                [
                    "module",
                    "text/javascript",
                    "application/javascript",
                ].includes(type);
            if (supported) {
                for (const child of node.children ?? []) {
                    if (typeof child.value !== "string") continue;
                    for (const comment of read(child.value)) {
                        comments.push({
                            ...comment,
                            offset:
                                child.sourceSpan.start.offset + comment.offset,
                        });
                    }
                }
            }
            return;
        }
        for (const child of node.children ?? []) visit(child);
    }
    visit(ast);
    return comments;
}

function normalizedComment(text) {
    return text
        .split("\n")
        .map((line) => line.trim().replace(/^\*\s?/, ""))
        .join("\n")
        .trim();
}

function necessaryDirective(text) {
    return (
        /^(?:SPDX-License-Identifier:|SPDX-FileCopyrightText:|@license\b|@preserve\b|@copyright\b|Copyright\b)/i.test(
            text,
        ) ||
        /^(?:@ts-(?:expect-error|ignore|check|nocheck)\b|eslint(?:-disable(?:-next-line|-line)?|-enable)?\b|prettier-ignore(?:-start|-end)?\b|istanbul ignore (?:next|if|else|file)\b|c8 ignore (?:next|start|stop)\b|#(?:__PURE__|__NO_SIDE_EFFECTS__)\b|sourceMappingURL=|sourceURL=|<reference\s)/.test(
            text,
        ) ||
        /^(?:@type|@typedef|@import|@satisfies|@template|@param|@returns)\s*\{[^\n]+\}(?:\s+[\w.]+)?$/.test(
            text,
        )
    );
}

export function addedSourceCommentIssues(previous, current, language) {
    const read = {
        typescript: typescriptComments,
        css: cssComments,
        html: htmlComments,
    }[language];
    if (!read) throw new Error(`Unsupported source language: ${language}`);
    const counts = new Map();
    for (const comment of read(previous)) {
        const text = normalizedComment(comment.text);
        counts.set(text, (counts.get(text) ?? 0) + 1);
    }
    return read(current).flatMap((comment) => {
        const text = normalizedComment(comment.text);
        const remaining = counts.get(text) ?? 0;
        if (remaining > 0) {
            counts.set(text, remaining - 1);
            return [];
        }
        if (necessaryDirective(text)) return [];
        return [
            { line: current.slice(0, comment.offset).split("\n").length, text },
        ];
    });
}
