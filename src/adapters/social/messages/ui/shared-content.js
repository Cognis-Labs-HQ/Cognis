import { formatDateTime } from "/static/reuse/timestamp.js";

export function mount(root, { shareContext, i18n, signal }) {
    if (signal?.aborted) return;
    const section = document.createElement("section");
    section.className = "messages-shared-content";
    const heading = document.createElement("h1");
    heading.textContent = i18n.t(
        shareContext.resourceType === "messages-message"
            ? "module.social.messages.shared.message"
            : "module.social.messages.shared.room",
    );
    section.append(heading);
    for (const message of shareContext.payload?.messages ?? []) {
        const article = document.createElement("article");
        const time = document.createElement("time");
        time.dateTime = message.createdAt;
        time.textContent = formatDateTime(message.createdAt);
        const body = document.createElement("p");
        body.textContent = message.text;
        article.append(time, body);
        section.append(article);
    }
    root.replaceChildren(section);
}
