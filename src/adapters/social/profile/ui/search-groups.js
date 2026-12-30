import { POSTS_CATEGORY } from "./search-categories.js";
import { formatDate } from "/static/reuse/timestamp.js";
import { registerSearchIndex } from "/static/reuse/search-util/popup.js";

export function collectProfilePostSearchGroups({
    i18n,
    posts,
    profile,
    urlHandle,
    pathname,
    search,
}) {
    const items = (posts ?? []).map((post) => {
        const author = profile?.displayName || profile?.handle || urlHandle;
        const timeLabel = formatDate(post.createdAt, "");
        return {
            id: `post:${post.id}`,
            label:
                post.title || author || i18n.translate("ui.layout.search.post"),
            description: [author, timeLabel].filter(Boolean).join(" — "),
            url: `${pathname}${search}#post-${encodeURIComponent(post.id)}`,
            resultClass: "text",
            searchText: [post.title, post.content, author, timeLabel]
                .filter(Boolean)
                .join(" "),
            visible: true,
        };
    });
    return items.length
        ? [
              {
                  category: POSTS_CATEGORY,
                  categoryLabel: i18n.translate("ui.layout.search.posts"),
                  items,
              },
          ]
        : [];
}

export function registerProfilePostSearchIndex(readState) {
    registerSearchIndex("profile-posts", ({ i18n }) => {
        const state = readState();
        return collectProfilePostSearchGroups({
            ...state,
            i18n,
            pathname: window.location.pathname,
            search: window.location.search,
        });
    });
}
