import type { DatabaseExecutor } from "../../../../gateways/db/reuse/db-executor.js";

export interface NotificationUserEmailStore {
    getUserEmails(
        accountId: string,
    ): Promise<Array<{ email: string; primary: boolean; verified: boolean }>>;
    addUserEmail(
        accountId: string,
        email: string,
        isPrimary?: boolean,
    ): Promise<void>;
    removeUserEmail(accountId: string, email: string): Promise<void>;
    removeUnverifiedEmail(accountId: string, email: string): Promise<void>;
    isEmailRegisteredByOtherUser(
        email: string,
        excludeAccountId: string,
    ): Promise<boolean>;
    setPrimaryEmail(accountId: string, email: string): Promise<void>;
    verifyUserEmail(accountId: string, email: string): Promise<void>;
    upsertVerifiedPrimaryEmail(accountId: string, email: string): Promise<void>;
    getPrimaryEmail(accountId: string): Promise<string | null>;
    hasVerifiedEmail(accountId: string): Promise<boolean>;
    isEmailRegistered(email: string): Promise<boolean>;
}

export class SmtpEmailStore implements NotificationUserEmailStore {
    constructor(private readonly db: DatabaseExecutor) {}

    async ensureSchema(): Promise<void> {
        await this.db.ensureTable({
            name: "user_emails",
            columns: [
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
                { name: "email", type: "text", textLength: 320, notNull: true },
                {
                    name: "is_primary",
                    type: "boolean",
                    notNull: true,
                    default: "false",
                },
                {
                    name: "verified",
                    type: "boolean",
                    notNull: true,
                    default: "false",
                },
            ],
            primaryKey: ["account_id", "email"],
            uniqueKeys: [["email"]],
        });
    }

    async getUserEmails(
        accountId: string,
    ): Promise<Array<{ email: string; primary: boolean; verified: boolean }>> {
        const result = await this.db.executeCommand({
            option: "SELECT",
            table: "user_emails",
            columns: ["email", "is_primary", "verified"],
            where: [{ column: "account_id", value: accountId }],
            orderBy: [
                { column: "is_primary", direction: "DESC" },
                { column: "email", direction: "ASC" },
            ],
        });
        return (result.rows ?? []).map((row) => ({
            email: row.email as string,
            primary: Boolean(row.is_primary),
            verified: Boolean(row.verified),
        }));
    }

    async hasVerifiedEmail(accountId: string): Promise<boolean> {
        const emails = await this.getUserEmails(accountId);
        return emails.some((emailEntry) => emailEntry.verified);
    }

    async addUserEmail(
        accountId: string,
        email: string,
        isPrimary = false,
    ): Promise<void> {
        const existing = await this.getUserEmails(accountId);
        const effectiveIsPrimary = isPrimary || existing.length === 0;
        if (effectiveIsPrimary) {
            await this.db.executeCommand({
                option: "UPDATE",
                table: "user_emails",
                set: { is_primary: false },
                where: [{ column: "account_id", value: accountId }],
            });
        }
        await this.db.executeCommand({
            option: "INSERT",
            table: "user_emails",
            values: {
                account_id: accountId,
                email,
                is_primary: effectiveIsPrimary,
                verified: false,
            },
            conflict: {
                action: "ignore",
            },
        });
    }

    async verifyUserEmail(accountId: string, email: string): Promise<void> {
        await this.db.executeCommand({
            option: "UPDATE",
            table: "user_emails",
            set: { verified: true },
            where: [
                { column: "account_id", value: accountId },
                { column: "email", value: email },
            ],
        });
        const emails = await this.getUserEmails(accountId);
        if (
            emails.length === 1 &&
            emails[0].email === email &&
            !emails[0].primary
        ) {
            await this.setPrimaryEmail(accountId, email);
        }
    }

    async removeUserEmail(accountId: string, email: string): Promise<void> {
        const existing = await this.getUserEmails(accountId);
        if (existing.length <= 1) {
            throw new Error("cannot_remove_last_email");
        }
        const target = existing.find(
            (emailEntry) => emailEntry.email === email,
        );
        if (target?.primary) {
            throw new Error("cannot_remove_primary_email");
        }
        await this.db.executeCommand({
            option: "DELETE",
            table: "user_emails",
            where: [
                { column: "account_id", value: accountId },
                { column: "email", value: email },
            ],
        });
    }

    async removeUnverifiedEmail(
        accountId: string,
        email: string,
    ): Promise<void> {
        const existing = await this.getUserEmails(accountId);
        const target = existing.find(
            (emailEntry) => emailEntry.email === email,
        );
        if (!target) return;
        if (target.verified) {
            throw new Error("cannot_remove_verified_email");
        }
        await this.db.executeCommand({
            option: "DELETE",
            table: "user_emails",
            where: [
                { column: "account_id", value: accountId },
                { column: "email", value: email },
            ],
        });
    }

    async isEmailRegisteredByOtherUser(
        email: string,
        excludeAccountId: string,
    ): Promise<boolean> {
        const result = await this.db.executeCommand({
            option: "SELECT",
            table: "user_emails",
            columns: ["account_id"],
            where: [
                { column: "email", value: email },
                {
                    column: "account_id",
                    operator: "!=",
                    value: excludeAccountId,
                },
            ],
            limit: 1,
        });
        return (result.rows?.length ?? 0) > 0;
    }

    async isEmailRegistered(email: string): Promise<boolean> {
        const result = await this.db.executeCommand({
            option: "SELECT",
            table: "user_emails",
            columns: ["account_id"],
            where: [{ column: "email", value: email }],
            limit: 1,
        });
        return (result.rows?.length ?? 0) > 0;
    }

    async getPrimaryEmail(accountId: string): Promise<string | null> {
        const emails = await this.getUserEmails(accountId);
        return (
            emails.find(
                (emailEntry) => emailEntry.primary && emailEntry.verified,
            )?.email ?? null
        );
    }

    async getAccountIdByEmail(email: string): Promise<string | null> {
        const result = await this.db.executeCommand({
            option: "SELECT",
            table: "user_emails",
            columns: ["account_id"],
            where: [
                { column: "email", value: email },
                { column: "verified", value: true },
                { column: "is_primary", value: true },
            ],
            limit: 1,
        });
        return (result.rows?.[0]?.account_id as string | undefined) ?? null;
    }

    async setPrimaryEmail(accountId: string, email: string): Promise<void> {
        await this.db.executeCommand({
            option: "UPDATE",
            table: "user_emails",
            set: { is_primary: false },
            where: [{ column: "account_id", value: accountId }],
        });
        await this.db.executeCommand({
            option: "UPDATE",
            table: "user_emails",
            set: { is_primary: true },
            where: [
                { column: "account_id", value: accountId },
                { column: "email", value: email },
            ],
        });
    }

    async upsertVerifiedPrimaryEmail(
        accountId: string,
        email: string,
    ): Promise<void> {
        const takenByOther = await this.isEmailRegisteredByOtherUser(
            email,
            accountId,
        );
        if (takenByOther) {
            throw new Error("email_taken");
        }

        await this.db.executeCommand({
            option: "UPDATE",
            table: "user_emails",
            set: { is_primary: false },
            where: [{ column: "account_id", value: accountId }],
        });

        await this.db.executeCommand({
            option: "INSERT",
            table: "user_emails",
            values: {
                account_id: accountId,
                email,
                is_primary: true,
                verified: true,
            },
            conflict: {
                action: "update",
                target: ["account_id", "email"],
                update: {
                    is_primary: true,
                    verified: true,
                },
            },
        });
    }
}
