import { escapeHtml } from "./escape-html.js";

const graphemes =
    Intl.Segmenter &&
    new Intl.Segmenter(undefined, { granularity: "grapheme" });

function getInitials(label) {
    const name = String(label ?? "")
        .trim()
        .replace(/^[@#]+/, "")
        .replace(/\s+\(@[^()]+\)$/, "");
    const parts = name.split(/[\s._-]+/).filter(Boolean);
    return (
        parts
            .slice(0, 2)
            .map((part) =>
                (
                    graphemes?.segment(part).containing(0).segment ??
                    Array.from(part)[0]
                ).toUpperCase(),
            )
            .join("") || "?"
    );
}

export function getInitialsColor(seed) {
    let hash = 0;
    for (const character of String(seed ?? "")
        .trim()
        .replace(/^[@#]+/, "")) {
        hash = (hash * 31 + character.charCodeAt(0)) | 0;
    }
    return `hsl(${Math.abs(hash) % 360}, 55%, 42%)`;
}

/** Render an existing profile record. Profile lookups must authorize the viewer before calling this utility. */
export function buildProfileInitialImage({
    label,
    colorSeed,
    className = "",
    accessibleLabel,
    avatarKey,
    imageClass,
}) {
    const avatarInitials = getInitials(label || colorSeed);
    const avatarColor = getInitialsColor(colorSeed || label);
    const attributes = [
        ["class", [className, "profile-initials"].filter(Boolean).join(" ")],
        ["style", `--initials-bg: ${avatarColor};`],
        ["viewBox", "0 0 32 32"],
        ["role", "img"],
        ["aria-label", accessibleLabel || label || avatarInitials],
    ];
    if (avatarKey && imageClass)
        attributes.push(
            ["data-avatar-key", avatarKey],
            ["data-avatar-label", label],
            ["data-avatar-color-seed", colorSeed],
            ["data-avatar-fallback-class", className],
            ["data-avatar-image-class", imageClass],
        );
    const markup = attributes
        .map(([name, value]) => ` ${name}="${escapeHtml(value)}"`)
        .join("");
    return `<svg${markup}><text x="16" y="16">${escapeHtml(avatarInitials)}</text></svg>`;
}

let currentProfile;

// The navbar only records a response after checking its session and refresh sequence.
export function rememberNavbarProfile(profile) {
    currentProfile = profile && {
        account: localStorage.getItem("cognis_account"),
        token: localStorage.getItem("cognis_access_token"),
        storedName: localStorage.getItem("cognis_display_name")?.trim(),
        label: profile.displayName,
        handle: profile.handle,
    };
}

/** Render the signed-in user without a network request. */
export function currentUserInitials() {
    const account = localStorage.getItem("cognis_account");
    const storedName = localStorage.getItem("cognis_display_name")?.trim();
    const profile =
        account &&
        currentProfile?.account === account &&
        currentProfile.token === localStorage.getItem("cognis_access_token")
            ? currentProfile
            : null;
    const label = [
        profile?.storedName === storedName && profile?.label,
        storedName,
        profile?.handle,
        account,
    ].find(
        (value) =>
            typeof value === "string" && value.trim() && value.trim() !== "?",
    );
    return buildProfileInitialImage({
        label: label || "?",
        colorSeed: profile?.handle || account || label,
    });
}
