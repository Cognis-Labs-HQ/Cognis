import type { EngagementLedgerCapability } from "@cognis/core";
import type { RouteContext } from "../../../../api/reuse/route-context.js";
import type { ProfileStore } from "../store-contract.js";

async function earned(ctx: RouteContext, accountId: string) {
    const ledger =
        ctx.getCapability<EngagementLedgerCapability>("engagement:ledger");
    const summary = await ledger?.summary(accountId);
    return (summary?.achievements ?? [])
        .filter((award) => award.title.en && award.description.en)
        .map(({ definitionId, title, description, difficulty }) => ({
            definitionId,
            title,
            description,
            difficulty,
        }));
}

export async function validatePins(
    ctx: RouteContext,
    accountId: string,
    value: unknown,
) {
    if (
        !Array.isArray(value) ||
        value.length > 3 ||
        new Set(value).size !== value.length ||
        !value.every((id) => typeof id === "string")
    )
        return null;
    const available = await earned(ctx, accountId);
    return value.every((id) =>
        available.some((badge) => badge.definitionId === id),
    )
        ? value
        : null;
}

export async function badgeShowcase(
    ctx: RouteContext,
    store: ProfileStore,
    accountId: string,
    owner: boolean,
) {
    const pins = await store.getBadgePins(accountId);
    if (!owner && !pins.length) return {};
    const available = await earned(ctx, accountId);
    const badges = pins
        .slice(0, 3)
        .flatMap((id) =>
            available.filter((badge) => badge.definitionId === id).slice(0, 1),
        );
    return { badges, ...(owner ? { earnedBadges: available } : {}) };
}
