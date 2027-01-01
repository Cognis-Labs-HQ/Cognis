import { parsers } from "prettier/plugins/markdown";

function codeBlocks(markdown) {
    const blocks = new Map();
    const pending = [parsers.markdown.parse(markdown, {})];
    while (pending.length) {
        const node = pending.pop();
        if (node.type !== "code") {
            pending.push(...(node.children ?? []));
            continue;
        }
        const { start, end } = node.position;
        const source = markdown.slice(start.offset, end.offset);
        const marker = source.match(/^(`{3,}|~{3,})/);
        const closing = source
            .split("\n")
            .at(-1)
            .match(/^[ \t>]*(`{3,}|~{3,})[ \t]*$/);
        const unclosed = Boolean(
            marker &&
            (start.line === end.line ||
                !closing ||
                closing[1][0] !== marker[1][0] ||
                closing[1].length < marker[1].length),
        );
        const hasHttpContract = node.value
            .split("\n")
            .some((line) =>
                /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\/\S*\s+HTTP\/\d(?:\.\d)?\s*$/.test(
                    line.trim(),
                ),
            );
        blocks.set(start.line, {
            end: end.line,
            language: node.lang,
            hasContent: Boolean(node.value.trim()),
            unclosed,
            hasHttpContract,
        });
    }
    return blocks;
}

export function markdownLayout(markdown) {
    const issues = [];
    let comment = false;
    let hasCode = false;
    const codeLanguages = new Set();
    let hasHttpContract = false;
    const blocks = codeBlocks(markdown);
    const lines = [];
    let codeEnd = 0;
    for (let line of markdown.split("\n")) {
        const lineNumber = lines.length + 1;
        const block = blocks.get(lineNumber);
        if (block) {
            hasCode = true;
            codeLanguages.add((block.language ?? "").toLowerCase());
            if (block.unclosed) issues.push("Unclosed code fence");
            if (block.hasHttpContract) hasHttpContract = true;
            codeEnd = block.end;
            lines.push(block.hasContent ? "Code example" : "");
            continue;
        }
        if (lineNumber <= codeEnd) {
            lines.push("");
            continue;
        }
        let visible = "";
        for (let index = 0; index < line.length; index++) {
            const inline =
                !comment && line[index] === "`"
                    ? line.slice(index).match(/^(`+)(?!`)(.*?)(?<!`)\1(?!`)/)
                    : null;
            if (inline) {
                visible += inline[0];
                index += inline[0].length - 1;
                continue;
            }
            if (!comment && line.startsWith("<!--", index)) {
                comment = true;
                index += 3;
            } else if (comment && line.startsWith("-->", index)) {
                comment = false;
                index += 2;
            } else if (!comment) {
                if (/^<h[1-6]\b/i.test(line.slice(index)))
                    issues.push("Use unindented ATX headings");
                visible += line[index];
            }
        }
        line = visible;
        if (/^ +#{1,6}\s/.test(line))
            issues.push("Use unindented ATX headings");
        lines.push(line);
    }
    if (comment) issues.push("Unclosed HTML comment");
    for (let index = 0; index < lines.length; index++) {
        if (
            /^ {0,3}(?:=+|-+)\s*$/.test(lines[index]) &&
            lines[index - 1]?.trim()
        )
            issues.push("Use ATX headings instead of Setext headings");
        if (!/^#{1,6}\s+/.test(lines[index])) continue;
        if ((index > 0 && lines[index - 1].trim()) || lines[index + 1]?.trim())
            issues.push("Separate headings from content with blank lines");
    }
    return {
        prose: lines.join("\n"),
        issues,
        hasCode,
        codeLanguages,
        hasHttpContract,
    };
}
