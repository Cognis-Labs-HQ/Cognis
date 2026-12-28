import { createHash } from "node:crypto";
import type { ShareTokenRecord } from "./types.js";

const ADMISSION_WINDOW_MS = 60_000;

export interface LiveAccountTarget {
    shareId: string;
    resourceType: string;
    resourceId: string;
    requiredCapability: string;
}

function fingerprint(record: ShareTokenRecord): string {
    return createHash("sha256")
        .update(
            JSON.stringify([
                record.id,
                record.resourceType,
                record.resourceId,
                record.ownerAccountId,
                record.tokenHash,
                record.passwordHash,
                record.updatedAt,
                record.expiresAt,
                record.accessControls,
                record.grantedCapabilities,
                record.metadata,
            ]),
        )
        .digest("hex");
}

export class LiveAccountAccess {
    private readonly resolutions = new Map<
        string,
        { fingerprint: string; expiresAt: number }
    >();

    constructor(
        private readonly readRecord: (
            shareId: string,
        ) => Promise<ShareTokenRecord | null>,
        private readonly clock = Date.now,
    ) {}

    private sweep() {
        const now = this.clock();
        for (const [key, resolution] of this.resolutions)
            if (resolution.expiresAt <= now) this.resolutions.delete(key);
    }

    remember(record: ShareTokenRecord, accountId: string) {
        if (!accountId.trim()) return;
        this.sweep();
        this.resolutions.set(JSON.stringify([record.id, accountId]), {
            fingerprint: fingerprint(record),
            expiresAt: this.clock() + ADMISSION_WINDOW_MS,
        });
    }

    async authorize(
        accountId: string,
        target: LiveAccountTarget,
    ): Promise<boolean> {
        if (
            !accountId.trim() ||
            !target ||
            ![
                target.shareId,
                target.resourceType,
                target.resourceId,
                target.requiredCapability,
            ].every((value) => typeof value === "string" && value.trim())
        )
            return false;
        this.sweep();
        const key = JSON.stringify([target.shareId, accountId]);
        const resolution = this.resolutions.get(key);
        if (!resolution) return false;
        const record = await this.readRecord(target.shareId);
        if (
            !record ||
            this.resolutions.get(key) !== resolution ||
            resolution.expiresAt <= this.clock() ||
            (record.expiresAt !== "" &&
                !(Date.parse(record.expiresAt) > this.clock())) ||
            record.resourceType !== target.resourceType ||
            record.resourceId !== target.resourceId ||
            !record.grantedCapabilities.includes(target.requiredCapability) ||
            fingerprint(record) !== resolution.fingerprint
        )
            return false;
        return true;
    }
}
