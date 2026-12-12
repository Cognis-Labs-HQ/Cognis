import {
    prepareUsernames,
    readUsername,
    reserveUsername,
} from "./usernames.js";
import {
    createAccountId,
    isPrivateAccountId,
} from "../../../gateways/auth/reuse/usernames.js";
/**
 * DB-backed implementation of LocalAccountStore for the local auth adapter.
 *
 * This class is the sole concrete persistence layer for local user accounts.
 * It is instantiated by the auth gateway bootstrap and passed to the local
 * auth adapter. Nothing outside the auth gateway bootstrap should hold a
 * direct reference to this class.
 *
 * All persistence goes through the structured DatabaseExecutor DSL — no raw SQL.
 */
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { AuthContext, BootstrapLog } from "@cognis/core";
import type { LocalAccountStore } from "../../../gateways/auth/reuse/account-store.js";
import {
    externalIdentityFingerprint,
    normalizeExternalAccountId,
    normalizeUsername,
    validateUsername,
} from "../../../gateways/auth/reuse/account-store.js";
import type { DatabaseExecutor } from "../../../gateways/db/reuse/db-executor.js";

const scryptAsync = promisify(scrypt);
const PASSWORD_HISTORY_LIMIT = 10;

async function hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16).toString("hex");
    const derivedKey = (await scryptAsync(password, salt, 64)) as Buffer;
    return `scrypt:${salt}:${derivedKey.toString("hex")}`;
}

async function verifyPassword(
    stored: string,
    candidate: string,
): Promise<boolean> {
    if (!stored.startsWith("scrypt:")) {
        return false;
    }
    const [, salt, keyHex] = stored.split(":");
    const candidateKey = (await scryptAsync(candidate, salt, 64)) as Buffer;
    const storedKey = Buffer.from(keyHex, "hex");
    return (
        candidateKey.length === storedKey.length &&
        timingSafeEqual(candidateKey, storedKey)
    );
}

class DatabaseLocalAccountStore implements LocalAccountStore {
    constructor(
        private readonly db: DatabaseExecutor,
        private readonly log?: BootstrapLog,
    ) {}

    private writeLog(
        level: "debug" | "info" | "warn" | "error",
        message: string,
        meta?: Record<string, unknown>,
    ): void {
        this.log?.(level, message, meta);
    }

    async ensureExternalAccount(identity: {
        accountId: string;
        accountNamespace?: string;
        username?: string;
        provider: string;
        externalUserId: string;
        email?: string;
        displayName?: string;
        role?: string;
    }): Promise<string> {
        const proposedUsername =
            identity.username ??
            normalizeExternalAccountId(
                identity.accountNamespace ?? identity.provider,
                identity.accountId,
            );
        let normalizedAccountId = "";
        const now = new Date().toISOString();
        const role =
            identity.role === "teacher" ||
            identity.role === "moderator" ||
            identity.role === "admin"
                ? identity.role
                : "user";
        await this.db.transaction(async (transactionDatabase) => {
            const identityResult = await transactionDatabase.executeCommand({
                option: "SELECT",
                table: "auth_identities",
                columns: ["account_id"],
                where: [
                    { column: "provider", value: identity.provider },
                    {
                        column: "external_user_id",
                        value: identity.externalUserId,
                    },
                ],
                limit: 1,
            });
            const accountId = identityResult.rows?.[0]?.account_id
                ? normalizeUsername(String(identityResult.rows[0].account_id))
                : isPrivateAccountId(identity.accountId)
                  ? identity.accountId
                  : createAccountId();
            if (!isPrivateAccountId(accountId)) {
                throw new Error("legacy_sso_account_requires_recreation");
            }
            if (!identityResult.rows?.[0]?.account_id) {
                const accountResult = await transactionDatabase.executeCommand({
                    option: "SELECT",
                    table: "accounts",
                    columns: ["id"],
                    where: [{ column: "id", value: accountId }],
                    limit: 1,
                });
                if (accountResult.rows?.length) {
                    throw new Error("external_account_id_conflict");
                }
            }
            await transactionDatabase.executeCommand({
                option: "DELETE",
                table: "deleted_auth_identities",
                where: [
                    {
                        column: "id",
                        value: externalIdentityFingerprint(
                            identity.provider,
                            identity.externalUserId,
                        ),
                    },
                ],
            });
            await transactionDatabase.executeCommand({
                option: "INSERT",
                table: "accounts",
                values: {
                    id: accountId,
                    email: identity.email ?? null,
                    display_name: identity.displayName?.trim() || accountId,
                    is_admin: role === "admin",
                    role,
                    enabled: true,
                    created_at: now,
                    updated_at: now,
                },
                conflict: {
                    action: "update",
                    target: ["id"],
                    update: {
                        email: identity.email ?? null,
                        display_name: identity.displayName?.trim() || accountId,
                        is_admin: role === "admin",
                        role,
                        updated_at: now,
                    },
                },
            });
            await transactionDatabase.executeCommand({
                option: "INSERT",
                table: "auth_identities",
                values: {
                    id: `${identity.provider}:${identity.externalUserId}`,
                    account_id: accountId,
                    provider: identity.provider,
                    external_user_id: identity.externalUserId,
                    created_at: now,
                    updated_at: now,
                },
                conflict: { action: "ignore" },
            });
            const username = await reserveUsername(
                transactionDatabase,
                accountId,
                identity.provider,
                proposedUsername,
            );
            if (!identity.displayName?.trim())
                await transactionDatabase.executeCommand({
                    option: "UPDATE",
                    table: "accounts",
                    set: { display_name: username },
                    where: [{ column: "id", value: accountId }],
                });
            normalizedAccountId = accountId;
        });
        this.writeLog("info", "Ensured external account identity.", {
            component: "auth-local-store",
            accountId: normalizedAccountId,
            provider: identity.provider,
        });
        return normalizedAccountId;
    }

    async resolveExternalAccountId(
        provider: string,
        externalUserId: string,
    ): Promise<string | null> {
        const result = await this.db.executeCommand({
            option: "SELECT",
            table: "auth_identities",
            columns: ["account_id"],
            where: [
                { column: "provider", value: provider },
                { column: "external_user_id", value: externalUserId },
            ],
            limit: 1,
        });
        const accountId = result.rows?.[0]?.account_id;
        return accountId ? normalizeUsername(String(accountId)) : null;
    }

    async isExternalIdentityDeleted(
        provider: string,
        externalUserId: string,
    ): Promise<boolean> {
        const result = await this.db.executeCommand({
            option: "SELECT",
            table: "deleted_auth_identities",
            columns: ["id"],
            where: [
                {
                    column: "id",
                    value: externalIdentityFingerprint(
                        provider,
                        externalUserId,
                    ),
                },
            ],
            limit: 1,
        });
        return Boolean(result.rows?.length);
    }

    async removeExternalIdentitiesByPrefix(
        provider: string,
        externalUserIdPrefix: string,
    ): Promise<string[]> {
        const escapedPrefix = externalUserIdPrefix.replace(
            /[\\%_]/g,
            (character) => `\\${character}`,
        );
        const where = [
            { column: "provider", value: provider },
            {
                column: "external_user_id",
                operator: "LIKE" as const,
                value: `${escapedPrefix}%`,
                escape: "\\",
            },
        ];
        const result = await this.db.executeCommand({
            option: "SELECT",
            table: "auth_identities",
            columns: ["account_id"],
            where,
        });
        const accountIds = [
            ...new Set(
                (result.rows ?? []).map((row) => String(row.account_id)),
            ),
        ];
        await this.db.executeCommand({
            option: "DELETE",
            table: "auth_identities",
            where,
        });
        this.writeLog("info", "Removed external identities by source.", {
            component: "auth-local-store",
            provider,
            externalUserIdPrefix,
            accountCount: accountIds.length,
        });
        return accountIds;
    }

    async getUsername(accountId: string): Promise<string | null> {
        return readUsername(this.db, normalizeUsername(accountId));
    }

    async ensureSchema() {
        await this.db.ensureTable({
            name: "auth_identities",
            columns: [
                { name: "id", type: "text", primaryKey: true },
                {
                    name: "account_id",
                    type: "text",
                    notNull: true,
                    references: {
                        table: "accounts",
                        column: "id",
                        onDelete: "CASCADE",
                    },
                },
                { name: "provider", type: "text", notNull: true },
                { name: "external_user_id", type: "text", notNull: true },
                {
                    name: "created_at",
                    type: "timestamp",
                    notNull: true,
                    default: "now",
                },
                {
                    name: "updated_at",
                    type: "timestamp",
                    notNull: true,
                    default: "now",
                },
            ],
            uniqueKeys: [["provider", "external_user_id"]],
            indexes: [{ columns: ["account_id"] }],
        });
        await this.db.ensureTable({
            name: "deleted_auth_identities",
            columns: [
                { name: "id", type: "text", primaryKey: true },
                {
                    name: "deleted_at",
                    type: "timestamp",
                    notNull: true,
                    default: "now",
                },
            ],
        });
        await this.db.ensureTable({
            name: "local_auth_password_history",
            columns: [
                { name: "account_id", type: "text", notNull: true },
                { name: "password_hash", type: "text", notNull: true },
                { name: "created_at", type: "timestamp", notNull: true },
            ],
            indexes: [{ columns: ["account_id"] }],
        });
        await prepareUsernames(this.db);
    }

    async register(
        username: string,
        password: string,
        role: "user" | "teacher" | "moderator" | "admin" = "user",
        displayName?: string,
    ) {
        const validationError = validateUsername(username);
        if (validationError) throw new Error(validationError);
        if (await this.has(username)) throw new Error("username_taken");
        const passwordHash = await hashPassword(password);
        const accountDisplayName = displayName?.trim() || username;
        try {
            await this.db.transaction(async (transactionDatabase) => {
                await transactionDatabase.executeCommand({
                    option: "INSERT",
                    table: "accounts",
                    values: {
                        id: username,
                        display_name: accountDisplayName,
                        is_admin: role === "admin",
                        role,
                        enabled: true,
                        created_at: new Date().toISOString(),
                        updated_at: new Date().toISOString(),
                    },
                });
                await reserveUsername(
                    transactionDatabase,
                    username,
                    "local",
                    username,
                );
                await transactionDatabase.executeCommand({
                    option: "INSERT",
                    table: "local_auth_credentials",
                    values: {
                        account_id: username,
                        username,
                        password_hash: passwordHash,
                        password_algorithm: "scrypt",
                        created_at: new Date().toISOString(),
                        updated_at: new Date().toISOString(),
                    },
                });
                await transactionDatabase.executeCommand({
                    option: "INSERT",
                    table: "local_auth_password_history",
                    values: {
                        account_id: username,
                        password_hash: passwordHash,
                        created_at: new Date().toISOString(),
                    },
                });
            });
        } catch (error) {
            this.writeLog("warn", "Account registration transaction failed.", {
                component: "auth-local-store",
                accountId: username,
                error: error instanceof Error ? error.message : String(error),
            });
            throw error;
        }
        this.writeLog("info", "Registered local account.", {
            component: "auth-local-store",
            accountId: username,
            role,
        });
        return { username, enabled: true, role };
    }

    async verify(
        username: string,
        password: string,
    ): Promise<AuthContext | null> {
        const lowercaseUsername = normalizeUsername(username);
        const credResult = await this.db.executeCommand({
            option: "SELECT",
            table: "local_auth_credentials",
            columns: [
                "local_auth_credentials.username",
                "local_auth_credentials.password_hash",
                { col: "accounts.is_admin", as: "is_admin" },
                { col: "accounts.role", as: "role" },
                { col: "accounts.enabled", as: "enabled" },
                { col: "account_profiles.role", as: "profile_role" },
            ],
            joins: [
                {
                    type: "INNER",
                    table: "accounts",
                    on: {
                        leftColumn: "local_auth_credentials.account_id",
                        rightColumn: "accounts.id",
                    },
                },
                {
                    type: "LEFT",
                    table: "account_profiles",
                    on: {
                        leftColumn: "accounts.id",
                        rightColumn: "account_profiles.account_id",
                    },
                },
            ],
            where: [
                {
                    column: "local_auth_credentials.username",
                    value: lowercaseUsername,
                },
            ],
        });
        const account = credResult.rows?.[0];
        if (!account) return null;
        if (!Boolean(account.enabled)) return null;
        const passwordOk = await verifyPassword(
            String(account.password_hash),
            password,
        );
        if (!passwordOk) return null;
        // Structured query cells are unknown; both projected role columns are nullable text.
        const derivedRole =
            (account.role as string | null | undefined) ??
            (account.profile_role as string | null | undefined) ??
            (Boolean(account.is_admin) ? "admin" : "user");
        return {
            accountId: lowercaseUsername,
            provider: "local",
            externalUserId: lowercaseUsername,
            role: derivedRole,
        };
    }

    async has(username: string) {
        const result = await this.db.executeCommand({
            option: "SELECT",
            table: "local_auth_credentials",
            columns: ["username"],
            where: [{ column: "username", value: normalizeUsername(username) }],
            limit: 1,
        });
        return Boolean(result.rows && result.rows.length > 0);
    }

    async list() {
        const result = await this.db.executeCommand({
            option: "SELECT",
            table: "accounts",
            columns: [
                { col: "accounts.id", as: "username" },
                { col: "accounts.is_admin", as: "is_admin" },
                { col: "accounts.role", as: "role" },
                { col: "accounts.enabled", as: "enabled" },
                { col: "accounts.is_founder", as: "is_founder" },
                { col: "account_profiles.role", as: "profile_role" },
                { col: "auth_identities.provider", as: "provider" },
            ],
            joins: [
                {
                    type: "LEFT",
                    table: "auth_identities",
                    on: {
                        leftColumn: "accounts.id",
                        rightColumn: "auth_identities.account_id",
                    },
                },
                {
                    type: "LEFT",
                    table: "account_profiles",
                    on: {
                        leftColumn: "accounts.id",
                        rightColumn: "account_profiles.account_id",
                    },
                },
            ],
            orderBy: [{ column: "accounts.id", direction: "ASC" }],
        });
        return Promise.all(
            (result.rows ?? []).map(async (row) => ({
                accountId: String(row.username),
                username: (await this.getUsername(String(row.username)))!,
                enabled: Boolean(row.enabled),
                isFounder: Boolean(row.is_founder),
                role:
                    (row.role as string | undefined) ??
                    (row.profile_role as string | undefined) ??
                    (Boolean(row.is_admin) ? "admin" : "user"),
                provider: row.provider ? String(row.provider) : "local",
            })),
        );
    }

    async setRole(
        username: string,
        role: "user" | "teacher" | "moderator" | "admin",
    ) {
        const lowercaseUsername = normalizeUsername(username);
        await this.db.executeCommand({
            option: "UPDATE",
            table: "accounts",
            set: {
                is_admin: role === "admin",
                role,
                updated_at: new Date().toISOString(),
            },
            where: [{ column: "id", value: lowercaseUsername }],
        });
        this.writeLog("info", "Updated account role.", {
            component: "auth-local-store",
            accountId: lowercaseUsername,
            role,
        });
    }

    async setPassword(username: string, password: string) {
        const lowercaseUsername = normalizeUsername(username);
        const credentialResult = await this.db.executeCommand({
            option: "SELECT",
            table: "local_auth_credentials",
            columns: ["account_id", "password_hash"],
            where: [{ column: "username", value: lowercaseUsername }],
            limit: 1,
        });
        const accountId = credentialResult.rows?.[0]?.account_id;
        const currentPasswordHash = String(
            credentialResult.rows?.[0]?.password_hash ?? "",
        );
        if (!accountId) {
            throw new Error("not_found");
        }

        const passwordHistoryResult = await this.db.executeCommand({
            option: "SELECT",
            table: "local_auth_password_history",
            columns: ["password_hash", "created_at"],
            where: [{ column: "account_id", value: accountId }],
            orderBy: [
                { column: "created_at", direction: "DESC" },
                { column: "password_hash", direction: "DESC" },
            ],
            limit: PASSWORD_HISTORY_LIMIT,
        });
        for (const row of passwordHistoryResult.rows ?? []) {
            const passwordMatch = await verifyPassword(
                String(row.password_hash ?? ""),
                password,
            );
            if (passwordMatch) {
                throw new Error("Password was used previously.");
            }
        }
        const currentPasswordReused = await verifyPassword(
            currentPasswordHash,
            password,
        );
        if (currentPasswordReused) {
            throw new Error("Password was used previously.");
        }

        const passwordHash = await hashPassword(password);
        await this.db.transaction(async (transactionDatabase) => {
            const currentPasswordHistoryResult =
                await transactionDatabase.executeCommand({
                    option: "SELECT",
                    table: "local_auth_password_history",
                    columns: ["password_hash"],
                    where: [{ column: "account_id", value: accountId }],
                });
            const hasCurrentPasswordHash = (
                currentPasswordHistoryResult.rows ?? []
            ).some(
                (row) =>
                    String(row.password_hash ?? "") === currentPasswordHash,
            );
            if (currentPasswordHash && !hasCurrentPasswordHash) {
                await transactionDatabase.executeCommand({
                    option: "INSERT",
                    table: "local_auth_password_history",
                    values: {
                        account_id: accountId,
                        password_hash: currentPasswordHash,
                        created_at: new Date().toISOString(),
                    },
                });
            }
            await transactionDatabase.executeCommand({
                option: "UPDATE",
                table: "local_auth_credentials",
                set: {
                    password_hash: passwordHash,
                    password_algorithm: "scrypt",
                    updated_at: new Date().toISOString(),
                },
                where: [{ column: "username", value: lowercaseUsername }],
            });
            await transactionDatabase.executeCommand({
                option: "INSERT",
                table: "local_auth_password_history",
                values: {
                    account_id: accountId,
                    password_hash: passwordHash,
                    created_at: new Date().toISOString(),
                },
            });
            const trimmedHistoryResult =
                await transactionDatabase.executeCommand({
                    option: "SELECT",
                    table: "local_auth_password_history",
                    columns: ["password_hash", "created_at"],
                    where: [{ column: "account_id", value: accountId }],
                    orderBy: [
                        { column: "created_at", direction: "DESC" },
                        { column: "password_hash", direction: "DESC" },
                    ],
                });
            const rowsToDelete = (trimmedHistoryResult.rows ?? []).slice(
                PASSWORD_HISTORY_LIMIT,
            );
            for (const historyRow of rowsToDelete) {
                await transactionDatabase.executeCommand({
                    option: "DELETE",
                    table: "local_auth_password_history",
                    where: [
                        { column: "account_id", value: accountId },
                        {
                            column: "password_hash",
                            value: String(historyRow.password_hash ?? ""),
                        },
                        {
                            column: "created_at",
                            value: String(historyRow.created_at ?? ""),
                        },
                    ],
                });
            }
        });
        this.writeLog("info", "Updated local account password.", {
            component: "auth-local-store",
            accountId: lowercaseUsername,
        });
    }

    async setFounder(username: string, isFounder: boolean) {
        const lowercaseUsername = normalizeUsername(username);
        await this.db.executeCommand({
            option: "UPDATE",
            table: "accounts",
            set: {
                is_founder: isFounder,
                updated_at: new Date().toISOString(),
            },
            where: [{ column: "id", value: lowercaseUsername }],
        });
        this.writeLog("info", "Updated account founder status.", {
            component: "auth-local-store",
            accountId: lowercaseUsername,
            isFounder,
        });
    }

    async isFounder(username: string): Promise<boolean> {
        const lowercaseUsername = normalizeUsername(username);
        const result = await this.db.executeCommand({
            option: "SELECT",
            table: "accounts",
            columns: ["is_founder"],
            where: [{ column: "id", value: lowercaseUsername }],
            limit: 1,
        });
        return Boolean(result.rows?.[0]?.is_founder);
    }

    async exists(username: string): Promise<boolean> {
        const result = await this.db.executeCommand({
            option: "SELECT",
            table: "accounts",
            columns: ["id"],
            where: [{ column: "id", value: normalizeUsername(username) }],
            limit: 1,
        });
        return (result.rows?.length ?? 0) > 0;
    }

    async getDisplayName(username: string): Promise<string | null> {
        const lowercaseUsername = normalizeUsername(username);
        const result = await this.db.executeCommand({
            option: "SELECT",
            table: "accounts",
            columns: ["display_name"],
            where: [{ column: "id", value: lowercaseUsername }],
            limit: 1,
        });
        const value = result.rows?.[0]?.display_name;
        if (!value) return lowercaseUsername;
        return String(value);
    }

    async setEnabled(username: string, enabled: boolean) {
        const lowercaseUsername = normalizeUsername(username);
        await this.db.executeCommand({
            option: "UPDATE",
            table: "accounts",
            set: { enabled, updated_at: new Date().toISOString() },
            where: [{ column: "id", value: lowercaseUsername }],
        });
        this.writeLog("info", "Updated account enabled state.", {
            component: "auth-local-store",
            accountId: lowercaseUsername,
            enabled,
        });
    }

    async delete(
        username: string,
        options: { recordExternalIdentityDeletion?: boolean } = {},
    ) {
        const lowercaseUsername = normalizeUsername(username);
        try {
            await this.db.transaction(async (transactionDatabase) => {
                const identityResult = await transactionDatabase.executeCommand(
                    {
                        option: "SELECT",
                        table: "auth_identities",
                        columns: ["provider", "external_user_id"],
                        where: [
                            { column: "account_id", value: lowercaseUsername },
                        ],
                    },
                );
                for (const identity of options.recordExternalIdentityDeletion ===
                false
                    ? []
                    : (identityResult.rows ?? [])) {
                    const provider = String(identity.provider);
                    const externalUserId = String(identity.external_user_id);
                    await transactionDatabase.executeCommand({
                        option: "INSERT",
                        table: "deleted_auth_identities",
                        values: {
                            id: externalIdentityFingerprint(
                                provider,
                                externalUserId,
                            ),
                            deleted_at: new Date().toISOString(),
                        },
                        conflict: { action: "ignore" },
                    });
                }
                await transactionDatabase.executeCommand({
                    option: "DELETE",
                    table: "local_auth_credentials",
                    where: [{ column: "account_id", value: lowercaseUsername }],
                });
                await transactionDatabase.executeCommand({
                    option: "DELETE",
                    table: "local_auth_password_history",
                    where: [{ column: "account_id", value: lowercaseUsername }],
                });
                await transactionDatabase.executeCommand({
                    option: "DELETE",
                    table: "accounts",
                    where: [{ column: "id", value: lowercaseUsername }],
                });
            });
        } catch (error) {
            this.writeLog(
                "warn",
                "Local account deletion transaction failed.",
                {
                    component: "auth-local-store",
                    accountId: lowercaseUsername,
                    error:
                        error instanceof Error ? error.message : String(error),
                },
            );
            throw error;
        }
        this.writeLog("info", "Deleted local account.", {
            component: "auth-local-store",
            accountId: lowercaseUsername,
        });
    }

    async getInfo(username: string): Promise<{
        accountId: string;
        username: string;
        createdAt: string | null;
        lastLogin: string | null;
        enabled: boolean;
        isFounder: boolean;
        role: string;
        provider: string;
    } | null> {
        const lowercaseUsername = normalizeUsername(username);
        const result = await this.db.executeCommand({
            option: "SELECT",
            table: "accounts",
            columns: [
                { col: "accounts.id", as: "id" },
                { col: "accounts.created_at", as: "created_at" },
                { col: "accounts.last_login", as: "last_login" },
                { col: "accounts.enabled", as: "enabled" },
                { col: "accounts.is_admin", as: "is_admin" },
                { col: "accounts.is_founder", as: "is_founder" },
                { col: "accounts.role", as: "role" },
                { col: "auth_identities.provider", as: "provider" },
            ],
            joins: [
                {
                    type: "LEFT",
                    table: "auth_identities",
                    on: {
                        leftColumn: "accounts.id",
                        rightColumn: "auth_identities.account_id",
                    },
                },
            ],
            where: [{ column: "accounts.id", value: lowercaseUsername }],
            limit: 1,
        });
        const row = result.rows?.[0];
        if (!row) return null;
        return {
            accountId: String(row.id),
            username: (await this.getUsername(String(row.id)))!,
            createdAt: row.created_at ? String(row.created_at) : null,
            lastLogin: row.last_login ? String(row.last_login) : null,
            enabled: Boolean(row.enabled),
            isFounder: Boolean(row.is_founder),
            role:
                (row.role as string | undefined) ??
                (Boolean(row.is_admin) ? "admin" : "user"),
            provider: row.provider ? String(row.provider) : "local",
        };
    }

    async updateLastLogin(username: string): Promise<void> {
        const lowercaseUsername = normalizeUsername(username);
        await this.db.executeCommand({
            option: "UPDATE",
            table: "accounts",
            set: {
                last_login: new Date().toISOString(),
                updated_at: new Date().toISOString(),
            },
            where: [{ column: "id", value: lowercaseUsername }],
        });
        this.writeLog("debug", "Updated last-login timestamp for account.", {
            component: "auth-local-store",
            accountId: lowercaseUsername,
        });
    }
}
export { DatabaseLocalAccountStore };
