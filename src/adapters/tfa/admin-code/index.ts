import { createHash, randomBytes } from "node:crypto";
import { requireBootstrapScope } from "@cognis/core";
import type { DatabaseExecutor } from "../../../gateways/db/reuse/db-executor.js";
import type {
    TfaAdapterBootstrapContext,
    TfaChallengeLifetime,
    TfaMethodAdapter,
} from "../../../gateways/tfa/gateway.js";

const ADMIN_CODE_LIFETIME_MS = 24 * 60 * 60 * 1000;
const table = "tfa_admin_codes";

function hashCode(code: string): string {
    return createHash("sha256").update(code).digest("hex");
}

function normalizeCode(code: unknown): string | null {
    if (typeof code !== "string") return null;
    const canonical = code.trim().toUpperCase().replaceAll("-", "");
    return /^[0-9A-F]{32}$/.test(canonical) ? canonical : null;
}

function liveConditions(accountId: string, instanceId: string, now: number) {
    return [
        { column: "account_id", value: accountId },
        { column: "account_instance_id", value: instanceId },
        {
            column: "expires_at",
            operator: ">" as const,
            value: new Date(now).toISOString(),
        },
    ];
}

class AdminCodeAdapter implements TfaMethodAdapter {
    readonly id = "admin-code";
    readonly name = "Admin Code";
    readonly defaultEnabled = true;
    readonly stringsBaseUrl = "/static/adapters/tfa/admin-code/languages";
    readonly loginUi = {
        nameKey: "adapter.tfa.admin_code.name",
        placeholderKey: "adapter.tfa.admin_code.placeholder",
        inputMode: "text" as const,
        supportsResend: false,
        challengeOnSelect: false,
    };

    private database?: DatabaseExecutor;
    private isEnabled?: () => boolean;
    private resolveInstanceId?: (accountId: string) => Promise<string>;
    private active = false;
    private revision = 0;

    async bootstrap(ctx: TfaAdapterBootstrapContext): Promise<void> {
        const database =
            ctx.capabilities.require<DatabaseExecutor>("db:executor");
        await database.ensureTable({
            name: table,
            columns: [
                {
                    name: "account_id",
                    type: "text",
                    primaryKey: true,
                    notNull: true,
                },
                { name: "account_instance_id", type: "text", notNull: true },
                { name: "code_hash", type: "text", notNull: true },
                { name: "expires_at", type: "text", notNull: true },
            ],
        });
        this.database = database;
        this.isEnabled = ctx.isEnabled;
        this.resolveInstanceId = (accountId) =>
            ctx.capabilities.require<(id: string) => Promise<string>>(
                "auth:getAccountInstanceId",
            )(accountId);
        this.active = true;
        const deactivate = () => {
            this.active = false;
            this.revision++;
        };
        requireBootstrapScope().registerDisposer(
            Object.assign(deactivate, {
                reactivate: () => {
                    this.active = true;
                    this.revision++;
                },
            }),
        );
        ctx.onEnabledChange("tfa:adminCodeAvailability", async () => {
            this.revision++;
        });
    }

    private current(revision: number): boolean {
        return (
            this.active &&
            this.revision === revision &&
            this.isEnabled?.() === true
        );
    }

    private async accountInstanceId(accountId: string): Promise<string> {
        const instanceId = await this.resolveInstanceId?.(accountId);
        if (typeof instanceId !== "string" || !instanceId.trim())
            throw new Error("tfa_method_unavailable");
        return instanceId;
    }

    async generateLoginCode(
        accountId: string,
    ): Promise<{ code: string; expiresAt: string }> {
        const revision = this.revision;
        if (!this.database || !this.current(revision))
            throw new Error("tfa_method_unavailable");
        if (!accountId.trim()) throw new Error("invalid_account_id");
        const instanceId = await this.accountInstanceId(accountId);
        if (!this.current(revision)) throw new Error("tfa_method_unavailable");
        const canonical = randomBytes(16).toString("hex").toUpperCase();
        const code = canonical.match(/.{4}/g)!.join("-");
        const expiresAt = new Date(
            Date.now() + ADMIN_CODE_LIFETIME_MS,
        ).toISOString();
        const record = {
            account_instance_id: instanceId,
            code_hash: hashCode(canonical),
            expires_at: expiresAt,
        };
        await this.database.executeCommand({
            option: "INSERT",
            table,
            values: { account_id: accountId, ...record },
            conflict: {
                action: "update",
                target: ["account_id"],
                update: record,
            },
        });
        if (
            !this.current(revision) ||
            (await this.accountInstanceId(accountId)) !== instanceId ||
            !this.current(revision)
        ) {
            await this.database.executeCommand({
                option: "DELETE",
                table,
                where: [
                    { column: "account_id", value: accountId },
                    { column: "code_hash", value: record.code_hash },
                ],
            });
            throw new Error("tfa_method_unavailable");
        }
        return { code, expiresAt };
    }

    async revokeLoginCode(accountId: string): Promise<void> {
        if (!this.database) throw new Error("tfa_method_unavailable");
        await this.database.executeCommand({
            option: "DELETE",
            table,
            where: [{ column: "account_id", value: accountId }],
        });
    }

    async getLoginState(
        accountId: string,
    ): Promise<Record<string, unknown> | null> {
        const revision = this.revision;
        if (!this.database || !this.current(revision)) return null;
        const result = await this.database.executeCommand({
            option: "SELECT",
            table,
            columns: ["expires_at", "account_instance_id"],
            where: [{ column: "account_id", value: accountId }],
            limit: 1,
        });
        const entry = result.rows?.[0];
        const expiresAt = entry?.expires_at;
        if (
            !entry ||
            typeof expiresAt !== "string" ||
            !(Date.parse(expiresAt) > Date.now()) ||
            !this.current(revision)
        )
            return null;
        const instanceId = await this.accountInstanceId(accountId);
        return entry.account_instance_id === instanceId &&
            this.current(revision) &&
            Date.parse(expiresAt) > Date.now()
            ? { expiresAt }
            : null;
    }

    async beginSetup(): Promise<never> {
        throw new Error("tfa_method_unavailable");
    }

    async verifySetup(): Promise<{ verified: false; message: string }> {
        return { verified: false, message: "tfa_method_unavailable" };
    }

    async verifyLogin(input: {
        lifetime: TfaChallengeLifetime;
        accountId: string;
        state: Record<string, unknown>;
        payload: Record<string, unknown>;
    }): Promise<{ verified: boolean; message?: string }> {
        const revision = this.revision;
        const lifetime = input.lifetime;
        const isCurrent = () =>
            this.current(revision) &&
            !lifetime.signal.aborted &&
            Number.isFinite(lifetime.expiresAt) &&
            Date.now() < lifetime.expiresAt;
        if (!this.database || !isCurrent())
            return { verified: false, message: "tfa_method_unavailable" };
        const code = normalizeCode(input.payload.code);
        if (!code)
            return { verified: false, message: "invalid_verification_code" };
        const instanceId = await this.accountInstanceId(input.accountId);
        if (!isCurrent())
            return { verified: false, message: "tfa_method_unavailable" };
        const result = await this.database.executeCommand({
            option: "DELETE",
            table,
            where: [
                ...liveConditions(input.accountId, instanceId, Date.now()),
                { column: "code_hash", value: hashCode(code) },
            ],
        });
        if (
            !isCurrent() ||
            (await this.accountInstanceId(input.accountId)) !== instanceId ||
            !isCurrent()
        )
            return { verified: false, message: "tfa_method_unavailable" };
        return Number(result.rowCount ?? 0) === 1
            ? { verified: true }
            : { verified: false, message: "invalid_verification_code" };
    }

    getConfigSchema() {
        return [];
    }
}

export function createAdapter(): TfaMethodAdapter {
    return new AdminCodeAdapter();
}
