import { isPresentationTranslationKey } from "./presentation.js";

const categoryIds = new Set([
    "administration",
    "audio",
    "collaboration",
    "communication",
    "developer.tools",
    "education",
    "legal",
    "productivity",
    "security",
    "other",
]);

function categoryId(value) {
    if (typeof value !== "string") return;
    const id = value
        .trim()
        .toLowerCase()
        .replace(/^module\.[a-z0-9.]+\.category\./, "")
        .replace(/[-_ ]+/g, ".");
    if (id === "learning") return "education";
    if (categoryIds.has(id)) return id;
}

/** Modules can select two host categories. Free-form tags never create filters. */
export function moduleCategories(module) {
    const values =
        module.localizedPresentation?.categoryKeys ??
        module.catalogPresentation?.categories ??
        module.categories;
    const ids = new Set();
    if (Array.isArray(values)) {
        for (const [index, value] of values.entries()) {
            let id = categoryId(value);
            if (!id && typeof value === "string" && value.endsWith(".category"))
                id = categoryId(
                    module.localizedPresentation?.categories?.[index],
                );
            if (id) ids.add(id);
            if (ids.size === 2) break;
        }
    }
    return ids.size ? [...ids] : ["other"];
}

export function categoryLabel(id, i18n) {
    return i18n.t("ui.app.modules.category." + id);
}

export function categoryCounts(modules, filters, i18n) {
    const counts = new Map();
    for (const module of filterModules(modules, {
        ...filters,
        categories: new Set(),
    })) {
        for (const id of moduleCategories(module))
            counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    for (const id of filters.categories)
        if (!counts.has(id)) filters.categories.delete(id);
    return [...counts]
        .map(([id, count]) => ({ id, count, label: categoryLabel(id, i18n) }))
        .sort((left, right) =>
            left.label.localeCompare(right.label, i18n.locale),
        );
}

export function createModuleFilters() {
    return { view: "all", categories: new Set() };
}

export function applyModuleFilterSelection(filters, dataset) {
    if (dataset.storeView) {
        filters.view = dataset.storeView;
        return true;
    }
    const category = dataset.storeCategory;
    if (category !== "all" && !categoryIds.has(category)) return false;
    if (category === "all") {
        filters.categories.clear();
    } else if (filters.categories.has(category)) {
        filters.categories.delete(category);
    } else {
        filters.categories.add(category);
    }
    return true;
}

export function filterModules(modules, filters) {
    return modules.filter((module) => {
        if (module.template === true) return false;
        if (
            filters.view === "installed" &&
            !(
                module.installed ||
                ["enabled", "disabled"].includes(module.status)
            )
        ) {
            return false;
        }
        if (filters.view === "recommended" && !module.recommended) return false;
        if (
            filters.view === "available" &&
            (module.installed || module.status)
        ) {
            return false;
        }

        return (
            filters.categories.size === 0 ||
            moduleCategories(module).some((id) => filters.categories.has(id))
        );
    });
}

export function renderModuleFilters(categories, filters, { i18n, escapeHtml }) {
    const viewButtons = ["all", "recommended", "installed", "available"]
        .map((item) => {
            const active = filters.view === item;
            const label = i18n.t(
                item === "all" ? "ui.reuse.all" : `ui.app.modules.${item}`,
            );
            return `<button type="button" class="btn-neutral side-menu-link${active ? " is-active" : ""}" data-store-view="${item}" aria-pressed="${active}">${escapeHtml(label)}</button>`;
        })
        .join("");
    const categoryButtons = categories
        .map(({ id, label, count }) => {
            const active = filters.categories.has(id);
            return `<button type="button" class="btn-neutral side-menu-link${active ? " is-active" : ""}" data-store-category="${escapeHtml(id)}" aria-pressed="${active}"><span>${escapeHtml(label)}</span><span class="module-category-count">${count}</span></button>`;
        })
        .join("");
    const allCategoriesActive = filters.categories.size === 0;
    return `<aside data-module-sidebar>
      ${viewButtons}
      <h3>${escapeHtml(i18n.t("ui.app.modules.categories"))}</h3>
      <button type="button" class="btn-neutral side-menu-link${allCategoriesActive ? " is-active" : ""}" data-store-category="all" aria-pressed="${allCategoriesActive}">${escapeHtml(i18n.t("ui.reuse.all"))}</button>
      ${categoryButtons}
    </aside>`;
}

export function formatModuleTag(tag, modules, i18n) {
    for (const module of modules) {
        for (const field of ["categories", "tags"]) {
            const index = (module[field] ?? []).indexOf(tag);
            const localized = module.localizedPresentation?.[field]?.[index];
            if (localized && localized !== tag) return localized;
        }
    }
    if (isPresentationTranslationKey(tag)) return i18n.t(tag);
    return String(tag)
        .split(/[-_\s]+/)
        .filter(Boolean)
        .map((part) => part[0].toUpperCase() + part.slice(1).toLowerCase())
        .join(" ");
}
