import { isPresentationTranslationKey } from "../../reuse/presentation.js";

/** Keep filter identities independent of translated labels and free-form tags. */
export function moduleCategories(module) {
    const values = module.catalogPresentation?.categories ?? module.categories;
    const categories = new Map();
    if (!Array.isArray(values)) return categories;
    for (const [index, value] of values.entries()) {
        if (typeof value !== "string") continue;
        const raw = value.trim();
        const id = raw
            .toLowerCase()
            .replace(/^module\.[a-z0-9.-]+\.category\./, "");
        if (!id || categories.has(id)) continue;
        const translated = isPresentationTranslationKey(raw);
        const label = translated
            ? module.localizedPresentation?.categories?.[index]
            : formatLiteralTag(raw);
        if (!label || (translated && label === raw)) continue;
        categories.set(id, label);
        // Older cached manifests may predate the two-category contract.
        if (categories.size === 2) break;
    }
    return categories;
}

export function categoryCounts(modules, filters, i18n) {
    const counts = new Map();
    for (const module of filterModules(modules, {
        ...filters,
        categories: new Set(),
    })) {
        for (const [id, label] of moduleCategories(module)) {
            const option = counts.get(id) ?? { id, label, count: 0 };
            option.count++;
            counts.set(id, option);
        }
    }
    for (const id of filters.categories)
        if (!counts.has(id)) filters.categories.delete(id);
    return [...counts.values()].sort((left, right) =>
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
    if (typeof category !== "string") return false;
    if (category === "") {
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
            [...moduleCategories(module).keys()].some((id) =>
                filters.categories.has(id),
            )
        );
    });
}

export function renderModuleFilters(categories, filters, { i18n, escapeHtml }) {
    const viewButtons = ["all", "recommended", "installed", "available"]
        .map((item) => {
            const active = filters.view === item;
            const label = i18n.translate(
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
      <h3>${escapeHtml(i18n.translate("ui.app.modules.categories"))}</h3>
      <button type="button" class="btn-neutral side-menu-link${allCategoriesActive ? " is-active" : ""}" data-store-category="" aria-pressed="${allCategoriesActive}">${escapeHtml(i18n.translate("ui.reuse.all"))}</button>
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
    if (isPresentationTranslationKey(tag)) return i18n.translate(tag);
    return formatLiteralTag(tag);
}

function formatLiteralTag(tag) {
    return String(tag)
        .split(/[-_\s]+/)
        .filter(Boolean)
        .map((part) => part[0].toUpperCase() + part.slice(1))
        .join(" ");
}
