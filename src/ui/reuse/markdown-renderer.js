/**
 * Markdown renderer for user/admin generated rich text.
 *
 * Public exports:
 * - renderMarkdown(markdown, options) — converts supported Markdown syntax to sanitized HTML.
 * - initializeMarkdownCodeCopy() — attaches copy-to-clipboard handling for rendered code.
 *
 * Example:
 * ```js
 * element.innerHTML = renderMarkdown('Visit https://cognis.example');
 * ```
 */

import { copyTextToClipboard } from "./clipboard.js";
import { bindCapability } from "./capabilities.js";
import { createI18n } from "./i18n.js";
import { bundledStrings } from "./bundled-strings.js";
import { showToast } from "./toast.js";

const log = bindCapability("ui:log");
let markdownCodeCopyReady = false;
let markdownCodeCopyLabelObserver = null;

function escapeHtml(value) {
    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
}

function escapeHtmlAttribute(value) {
    return escapeHtml(value).replaceAll("`", "&#96;");
}

function canLinkToHref(href) {
    return href.startsWith("http://") || href.startsWith("https://");
}

function splitTrailingUrlPunctuation(href) {
    const match = String(href).match(/^(.+?)([.,!?;:]*)([)\]}]*)$/);
    if (!match) return { href, suffix: "" };
    const [, candidateHref, punctuation, closers] = match;
    return {
        href: candidateHref,
        suffix: `${punctuation}${closers}`,
    };
}

function renderLinkMarkup(label, href, options = {}) {
    const safeLabel = escapeHtml(label);
    if (
        options.relativeLinks &&
        /^(?:\/(?![\/\\])|#)/.test(href) &&
        !/[\\\u0000-\u0020]/.test(href)
    )
        return `<a href="${escapeHtmlAttribute(href)}">${safeLabel}</a>`;
    if (!canLinkToHref(href)) return safeLabel;
    const safeHref = escapeHtmlAttribute(href);
    return `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${safeLabel}</a>`;
}

function renderDetectedUrlMarkup(href) {
    const { href: trimmedHref, suffix } = splitTrailingUrlPunctuation(href);
    return `${renderLinkMarkup(trimmedHref, trimmedHref)}${escapeHtml(suffix)}`;
}

function renderInline(markdown, options = {}) {
    const codeTokens = [];
    const linkTokens = [];
    let rendered = String(markdown ?? "").replace(
        /`([^`]+)`/g,
        (match, codeText) => {
            const token = `@@CODE_${codeTokens.length}@@`;
            codeTokens.push(renderInlineCodeMarkup(codeText));
            return token;
        },
    );
    rendered = rendered.replace(
        /\[((?:\\.|[^\]\\])+)\]\(([^)\s]+)\)/g,
        (match, label, href) => {
            const token = `@@LINK_${linkTokens.length}@@`;
            linkTokens.push(renderLinkMarkup(label, href, options));
            return token;
        },
    );
    rendered = rendered.replace(/https?:\/\/[^\s<>()\[\]{}"']+/gi, (href) => {
        const token = `@@LINK_${linkTokens.length}@@`;
        linkTokens.push(renderDetectedUrlMarkup(href));
        return token;
    });
    rendered = escapeHtml(rendered);
    rendered = rendered.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    rendered = rendered.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    rendered = rendered.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    rendered = rendered.replace(/@@LINK_(\d+)@@/g, (match, index) => {
        const token = linkTokens[Number(index)];
        return token ?? match;
    });
    rendered = rendered.replace(/@@CODE_(\d+)@@/g, (match, index) => {
        const token = codeTokens[Number(index)];
        return token ?? match;
    });
    return rendered;
}

function isTableSeparator(line) {
    return /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(line);
}

function parseTableRow(line, options) {
    return line
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((cell) => renderInline(cell.trim(), options));
}

const CODE_LANGUAGE_ALIASES = new Map([
    ["js", "javascript"],
    ["mjs", "javascript"],
    ["cjs", "javascript"],
    ["javascript", "javascript"],
    ["node", "javascript"],
    ["ts", "typescript"],
    ["tsx", "typescript"],
    ["typescript", "typescript"],
    ["jsx", "javascript"],
    ["json", "json"],
    ["bash", "bash"],
    ["sh", "bash"],
    ["zsh", "bash"],
    ["shell", "bash"],
    ["python", "python"],
    ["py", "python"],
    ["sql", "sql"],
    ["html", "html"],
    ["xml", "html"],
    ["css", "css"],
]);

function resolveShebangLanguage(firstLine) {
    const shebang = String(firstLine ?? "")
        .trim()
        .toLowerCase();
    if (!shebang.startsWith("#!")) return null;
    if (
        shebang.includes("node") ||
        shebang.includes("deno") ||
        shebang.includes("bun")
    ) {
        return "javascript";
    }
    if (shebang.includes("python")) return "python";
    if (
        shebang.includes("bash") ||
        shebang.includes("sh") ||
        shebang.includes("zsh")
    ) {
        return "bash";
    }
    return null;
}

function resolveCodeLanguage(infoString, codeLines) {
    const rawLanguageToken = String(infoString ?? "")
        .trim()
        .split(/\s+/)[0]
        .toLowerCase();
    if (rawLanguageToken) {
        return CODE_LANGUAGE_ALIASES.get(rawLanguageToken) ?? "plaintext";
    }
    return resolveShebangLanguage(codeLines[0]) ?? "plaintext";
}

const CODE_HIGHLIGHT_KEYWORDS = {
    javascript:
        /\b(await|break|case|catch|class|const|continue|default|else|export|extends|false|finally|for|function|if|import|in|let|new|null|return|switch|throw|true|try|typeof|undefined|var|while|yield)\b/g,
    typescript:
        /\b(abstract|any|as|await|boolean|break|case|catch|class|const|continue|declare|default|else|enum|export|extends|false|finally|for|function|if|implements|import|in|infer|interface|keyof|let|module|namespace|new|null|number|private|protected|public|readonly|return|satisfies|string|switch|throw|true|try|type|typeof|undefined|var|void|while)\b/g,
    json: /\b(true|false|null)\b/g,
    bash: /\b(case|do|done|elif|else|esac|fi|for|function|if|in|local|return|then|until|while)\b/g,
    python: /\b(and|as|assert|async|await|break|class|continue|def|del|elif|else|except|False|finally|for|from|if|import|in|is|lambda|None|nonlocal|not|or|pass|raise|return|True|try|while|with|yield)\b/g,
    sql: /\b(ALTER|AND|AS|BY|CASE|CREATE|DELETE|DESC|DISTINCT|DROP|ELSE|END|FROM|GROUP|HAVING|IN|INNER|INSERT|INTO|JOIN|LEFT|LIKE|LIMIT|NOT|NULL|ON|OR|ORDER|RIGHT|SELECT|SET|TABLE|THEN|UNION|UPDATE|VALUES|WHEN|WHERE)\b/gi,
    html: /(&lt;\/?[a-zA-Z][^&]*?&gt;)/g,
    css: /\b(@media|@supports|@keyframes|color|background|display|position|padding|margin|border|font|grid|flex|width|height|min|max)\b/g,
};

function highlightCode(code, language) {
    let highlighted = escapeHtml(code);
    const tokenBucket = [];
    const tokenize = (renderedToken) => {
        const token = `@@TOK_${tokenBucket.length}@@`;
        tokenBucket.push(renderedToken);
        return token;
    };
    const wrapMarkup = (regex, className) => {
        highlighted = highlighted.replace(regex, (match) =>
            tokenize(
                `<span class="markdown-token ${className}">${match}</span>`,
            ),
        );
    };

    if (language === "javascript" || language === "typescript") {
        wrapMarkup(/\/\*[\s\S]*?\*\//g, "markdown-token--comment");
        wrapMarkup(/\/\/[^\n]*/g, "markdown-token--comment");
    } else if (language === "python" || language === "bash") {
        wrapMarkup(/#[^\n]*/g, "markdown-token--comment");
    } else if (language === "sql") {
        wrapMarkup(/--[^\n]*/g, "markdown-token--comment");
    } else if (language === "css") {
        wrapMarkup(/\/\*[\s\S]*?\*\//g, "markdown-token--comment");
    }

    wrapMarkup(
        /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)/g,
        "markdown-token--string",
    );
    wrapMarkup(/\b\d+(?:\.\d+)?\b/g, "markdown-token--number");
    const keywordRegularExpression = CODE_HIGHLIGHT_KEYWORDS[language];
    if (keywordRegularExpression) {
        wrapMarkup(keywordRegularExpression, "markdown-token--keyword");
    }

    return highlighted.replace(/@@TOK_(\d+)@@/g, (match, index) => {
        const token = tokenBucket[Number(index)];
        return token ?? match;
    });
}

function renderMarkdownCopyButtonMarkup(copyValue) {
    const safeCopyValue = escapeHtmlAttribute(copyValue);
    return `<button class="markdown-code-copy" data-markdown-code-copy="${safeCopyValue}" type="button" data-i18n-aria-label="ui.reuse.copy"><span class="markdown-code-copy-icon" aria-hidden="true"></span><span class="markdown-code-copy-label"></span></button>`;
}

function renderInlineCodeMarkup(codeText) {
    return `<span class="markdown-code-inline"><code>${escapeHtml(codeText)}</code>${renderMarkdownCopyButtonMarkup(codeText)}</span>`;
}

function renderCodeBlockMarkup(infoString, codeLines) {
    const normalizedLines = [...codeLines];
    while (
        normalizedLines.length > 0 &&
        !String(normalizedLines[0] ?? "").trim()
    ) {
        normalizedLines.shift();
    }
    while (
        normalizedLines.length > 0 &&
        !String(normalizedLines[normalizedLines.length - 1] ?? "").trim()
    ) {
        normalizedLines.pop();
    }
    const code = normalizedLines.join("\n");
    const language = resolveCodeLanguage(infoString, normalizedLines);
    const highlighted = highlightCode(code, language);
    const safeLanguage = escapeHtmlAttribute(language);
    return `<pre class="markdown-code-block"><code class="markdown-code language-${safeLanguage}" data-language="${safeLanguage}">${highlighted}</code>${renderMarkdownCopyButtonMarkup(code)}</pre>`;
}

function isListItem(line) {
    return /^([-+]|\d+\.)\s+/.test(line.trimStart());
}

function listTypeOfLine(line) {
    return /^\d+\.\s+/.test(line.trimStart()) ? "ol" : "ul";
}

function stripListPrefix(line) {
    return line.trimStart().replace(/^([-+]|\d+\.)\s+/, "");
}

function lineStartsBlock(line) {
    const trimmedLine = line.trim();
    return (
        trimmedLine.startsWith("```") ||
        trimmedLine.startsWith("~~~") ||
        trimmedLine.startsWith("#") ||
        trimmedLine.startsWith(">") ||
        isListItem(trimmedLine) ||
        trimmedLine.startsWith("|")
    );
}

function updateMarkdownCodeCopyLabels(root, i18n) {
    const copyButtons = [];
    if (root.matches?.("[data-markdown-code-copy]")) copyButtons.push(root);
    root.querySelectorAll?.("[data-markdown-code-copy]").forEach(
        (copyButton) => {
            copyButtons.push(copyButton);
        },
    );
    copyButtons.forEach((copyButton) => {
        const copyLabel = i18n.translate("ui.reuse.copy");
        copyButton.setAttribute("aria-label", copyLabel);
        const labelElement = copyButton.querySelector(
            ".markdown-code-copy-label",
        );
        if (labelElement) labelElement.textContent = copyLabel;
    });
}

function observeMarkdownCodeCopyLabels(i18n) {
    if (typeof MutationObserver === "undefined") return;
    if (!document.body || markdownCodeCopyLabelObserver) return;
    markdownCodeCopyLabelObserver = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
            mutation.addedNodes.forEach((node) => {
                updateMarkdownCodeCopyLabels(node, i18n);
            });
        });
    });
    markdownCodeCopyLabelObserver.observe(document.body, {
        childList: true,
        subtree: true,
    });
}

/**
 * Attaches delegated copy-to-clipboard behavior for Markdown code controls.
 *
 * @returns {void}
 */
export function initializeMarkdownCodeCopy() {
    if (markdownCodeCopyReady) return;
    if (typeof document === "undefined") return;
    markdownCodeCopyReady = true;
    let latestLoad = null;
    let resolver;

    function applyLabels(i18n) {
        markdownCodeCopyLabelObserver?.disconnect();
        markdownCodeCopyLabelObserver = null;
        updateMarkdownCodeCopyLabels(document, i18n);
        observeMarkdownCodeCopyLabels(i18n);
        resolver = i18n;
    }

    function refreshLabels() {
        const bundled = bundledStrings();
        if (!resolver || resolver.locale !== bundled.locale)
            applyLabels(bundled);
        const pending = createI18n({ persistLocale: false });
        latestLoad = pending;
        pending
            .then((i18n) => {
                if (pending !== latestLoad) return;
                if (i18n.locale === bundled.locale) applyLabels(i18n);
            })
            .catch((error) => {
                if (pending !== latestLoad) return;
                latestLoad = null;
                log("error", "markdown_translation_failed", {
                    operation: "translateCopy",
                    errorName: error?.name,
                });
            });
    }
    refreshLabels();
    globalThis.window?.addEventListener?.(
        "cognis:navbar-refresh",
        refreshLabels,
    );

    document.addEventListener("click", async (event) => {
        const copyButton = event.target?.closest?.("[data-markdown-code-copy]");
        if (!copyButton) return;
        event.preventDefault();
        const copied = await copyTextToClipboard(
            copyButton.getAttribute("data-markdown-code-copy") ?? "",
        );
        if (copied) {
            copyButton.classList.add("popup-action-btn--copied");
            setTimeout(() => {
                copyButton.classList.remove("popup-action-btn--copied");
            }, 1500);
        }
        if (!latestLoad) refreshLabels();
        const i18n = resolver;
        copyButton.setAttribute("aria-label", i18n.translate("ui.reuse.copy"));
        showToast(
            i18n.translate(
                copied
                    ? "ui.reuse.markdown_code_copied"
                    : "ui.reuse.markdown_code_copy_failed",
            ),
            { variant: copied ? "success" : "error" },
        );
    });
}

initializeMarkdownCodeCopy();

/**
 * Renders a Markdown string to a sanitized HTML string.
 * Supports headings, emphasis, inline code, links, fenced code blocks with
 * shebang language detection + syntax highlighting, lists, tables, blockquotes,
 * and paragraph normalization.
 *
 * @param {string} markdown
 * @param {{ softBreaks?: boolean }} [options] Options object. When softBreaks
 *   is true, single line breaks within paragraphs are preserved as <br> tags
 *   instead of being normalized to spaces.
 * @param {boolean} [options.relativeLinks=false] Allow safe root-relative and fragment links.
 * @param {boolean} [options.headingIds=false] Give headings stable fragment identifiers.
 * @returns {string}
 */
export function renderMarkdown(markdown, options = {}) {
    const { softBreaks = false } = options;
    const lines = String(markdown ?? "")
        .replaceAll("\r\n", "\n")
        .replaceAll("\r", "\n")
        .split("\n")
        .map((line) => line.trimEnd());
    const html = [];
    let listType = null;
    let tableOpen = false;
    const headingIds = new Map();

    const closeList = () => {
        if (!listType) return;
        html.push(`</${listType}>`);
        listType = null;
    };
    const closeTable = () => {
        if (!tableOpen) return;
        html.push("</tbody></table>");
        tableOpen = false;
    };

    for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index] ?? "";
        const trimmedLine = line.trim();

        const fence = trimmedLine.match(/^(`{3,}|~{3,})([^`~]*)$/);
        if (fence) {
            closeList();
            closeTable();
            const infoString = fence[2].trim();
            const codeLines = [];
            for (index += 1; index < lines.length; index += 1) {
                const codeLine = lines[index] ?? "";
                const closing = codeLine.trim().match(/^(`{3,}|~{3,})$/);
                if (
                    closing &&
                    closing[1][0] === fence[1][0] &&
                    closing[1].length >= fence[1].length
                )
                    break;
                codeLines.push(codeLine);
            }
            html.push(renderCodeBlockMarkup(infoString, codeLines));
            continue;
        }

        if (!trimmedLine) {
            closeList();
            closeTable();
            continue;
        }

        const nextLine = (lines[index + 1] ?? "").trim();
        if (trimmedLine.includes("|") && isTableSeparator(nextLine)) {
            closeList();
            closeTable();
            const headers = parseTableRow(trimmedLine, options);
            html.push("<table><thead><tr>");
            headers.forEach((header) => html.push(`<th>${header}</th>`));
            html.push("</tr></thead><tbody>");
            tableOpen = true;
            index += 1;
            continue;
        }

        if (tableOpen && trimmedLine.includes("|")) {
            const cells = parseTableRow(trimmedLine, options);
            html.push("<tr>");
            cells.forEach((cell) => html.push(`<td>${cell}</td>`));
            html.push("</tr>");
            continue;
        }

        closeTable();

        if (isListItem(trimmedLine)) {
            const nextListType = listTypeOfLine(trimmedLine);
            if (listType !== nextListType) {
                closeList();
                listType = nextListType;
                html.push(`<${listType}>`);
            }
            html.push(
                `<li>${renderInline(stripListPrefix(trimmedLine), options)}</li>`,
            );
            continue;
        }

        closeList();

        if (trimmedLine.startsWith(">")) {
            const blockQuoteLines = [];
            while (index < lines.length) {
                const blockQuoteLine = lines[index] ?? "";
                const blockQuoteTrimmed = blockQuoteLine.trim();
                if (!blockQuoteTrimmed.startsWith(">")) break;
                blockQuoteLines.push(
                    blockQuoteTrimmed.replace(/^>\s?/, "").trimEnd(),
                );
                index += 1;
            }
            index -= 1;
            html.push(
                `<blockquote>${renderMarkdown(blockQuoteLines.join("\n"), options)}</blockquote>`,
            );
            continue;
        }

        const heading = trimmedLine.match(/^(#{1,6}) (.+)$/);
        if (heading) {
            const level = heading[1].length;
            let id = "";
            if (options.headingIds) {
                const base = heading[2]
                    .normalize("NFKC")
                    .toLowerCase()
                    .replace(/[^\p{L}\p{N}\s-]/gu, "")
                    .trim()
                    .replace(/\s+/g, "-");
                const count = headingIds.get(base) ?? 0;
                headingIds.set(base, count + 1);
                id = ` id="${escapeHtmlAttribute(base + (count ? `-${count}` : ""))}"`;
            }
            html.push(
                `<h${level}${id}>${renderInline(heading[2], options)}</h${level}>`,
            );
            continue;
        }

        const paragraphLines = [trimmedLine];
        while (index + 1 < lines.length) {
            const nextParagraphLine = lines[index + 1] ?? "";
            if (!nextParagraphLine.trim()) break;
            if (lineStartsBlock(nextParagraphLine)) break;
            paragraphLines.push(nextParagraphLine.trim());
            index += 1;
        }
        if (softBreaks && paragraphLines.length > 1) {
            html.push(
                `<p>${paragraphLines.map((paragraphLine) => renderInline(paragraphLine, options)).join("<br>")}</p>`,
            );
        } else {
            html.push(
                `<p>${renderInline(paragraphLines.join(" "), options)}</p>`,
            );
        }
    }

    closeList();
    closeTable();
    return html.join("\n");
}
