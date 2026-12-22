import { extendI18n } from "../../reuse/i18n.js";

export function isPresentationTranslationKey(value) {
    return typeof value === "string" && /^(?:module|ui)\./.test(value);
}

function resolveManifestString(moduleI18n, value) {
    return isPresentationTranslationKey(value) ? moduleI18n.t(value) : value;
}

export async function localizeModulePresentation(
    module,
    baseI18n,
    extend = extendI18n,
) {
    const presentation = module.catalogPresentation ?? module;
    const stringsBaseUrl = presentation.ui
        ? presentation.ui.stringsBaseUrl
        : module.id
          ? `/static/modules/${module.id}/languages`
          : undefined;
    const values = [
        presentation.name,
        presentation.summary,
        presentation.description,
        ...(presentation.categories ?? []),
        ...(presentation.tags ?? []),
    ];
    const moduleI18n = values.some(isPresentationTranslationKey)
        ? await extend(baseI18n, stringsBaseUrl, {
              revision: presentation.ui?.stringsRevision,
              requireAvailableBundle: true,
          })
        : baseI18n;
    // Older manifests used one generic translation key without a category ID.
    // Resolve its stable English value for filtering across display languages.
    const categories = presentation.categories ?? [];
    const legacyCategory = categories.some(
        (value) =>
            isPresentationTranslationKey(value) && value.endsWith(".category"),
    );
    const categoryI18n =
        legacyCategory && (baseI18n.locale ?? "en") !== "en"
            ? await extend({ ...baseI18n, locale: "en" }, stringsBaseUrl, {
                  revision: presentation.ui?.stringsRevision,
              })
            : moduleI18n;
    module.localizedPresentation = {
        ...(categoryI18n !== moduleI18n
            ? {
                  categoryKeys: categories.map((value) =>
                      isPresentationTranslationKey(value) &&
                      value.endsWith(".category")
                          ? categoryI18n.t(value)
                          : value,
                  ),
              }
            : {}),
        name: resolveManifestString(moduleI18n, presentation.name),
        summary: resolveManifestString(moduleI18n, presentation.summary),
        description: resolveManifestString(
            moduleI18n,
            presentation.description,
        ),
        categories: (presentation.categories ?? []).map((value) =>
            resolveManifestString(moduleI18n, value),
        ),
        tags: (presentation.tags ?? []).map((value) =>
            resolveManifestString(moduleI18n, value),
        ),
    };
    return module;
}

export function resolveLocalizedReadme(module, locale) {
    const normalizedLocale = String(locale ?? "en").toLowerCase();
    const baseLocale = normalizedLocale.split("-")[0];
    return (
        module.readmes?.[normalizedLocale] ??
        module.readmes?.[baseLocale] ??
        module.readmes?.en ??
        module.readmes?.default ??
        module.readme ??
        module.localizedPresentation?.description ??
        (module.presentationError ? "" : module.description) ??
        ""
    );
}

export function formatVersion(version) {
    const normalized = String(version ?? "").replace(/^v/, "");
    return normalized ? `v${normalized}` : "";
}

export function resolveModuleRepositoryUrl(module) {
    const candidate = String(
        module?.cloneUrl ?? module?.repository ?? "",
    ).trim();
    if (!candidate) return "";
    try {
        const url = new URL(candidate);
        if (!["http:", "https:"].includes(url.protocol)) return "";
        if (url.username || url.password) return "";
        url.hash = "";
        url.search = "";
        url.pathname = url.pathname.replace(/\.git\/?$/, "").replace(/\/$/, "");
        return url.toString().replace(/\/$/, "");
    } catch {
        return "";
    }
}

export function detailModuleUuid(pathname = window.location.pathname) {
    const match = pathname.match(/^\/administration\/modules\/([^/]+)\/?$/);
    return match ? decodeURIComponent(match[1]) : null;
}

export function compareVersions(left, right) {
    const parts = (value) =>
        String(value ?? "")
            .replace(/^v/, "")
            .split(/[.-]/)
            .map((part) => (/^\d+$/.test(part) ? Number(part) : part));
    const leftParts = parts(left);
    const rightParts = parts(right);
    for (
        let index = 0;
        index < Math.max(leftParts.length, rightParts.length);
        index += 1
    ) {
        if ((leftParts[index] ?? 0) === (rightParts[index] ?? 0)) continue;
        return (leftParts[index] ?? 0) > (rightParts[index] ?? 0) ? 1 : -1;
    }
    return 0;
}

export function resolveSelectedBranch(module, selectedBranch) {
    const channels = [...(module.branches ?? []), ...(module.releases ?? [])];
    return channels.some((channel) => channel.name === selectedBranch)
        ? selectedBranch
        : module.defaultBranch;
}

function selectedChannel(module, branch) {
    return [...(module.branches ?? []), ...(module.releases ?? [])].find(
        (entry) => entry.name === branch,
    );
}

export function hasModuleUpdate(module, branch) {
    const channel = selectedChannel(module, branch);
    if (!channel) return false;
    if (module.installedCommit && channel.commit)
        return module.installedCommit !== channel.commit;
    const installedVersion = module.installedVersion ?? module.version;
    return Boolean(
        channel.version &&
        installedVersion &&
        compareVersions(channel.version, installedVersion) !== 0,
    );
}

export function moduleChangeDirection(module, branch) {
    const channel = selectedChannel(module, branch);
    if (!channel?.version) return "update";
    const comparison = compareVersions(
        channel.version,
        module.installedVersion ?? module.version,
    );
    if (comparison < 0) return "downgrade";
    if (comparison > 0) return "upgrade";
    return hasModuleUpdate(module, branch) ? "update" : "none";
}
