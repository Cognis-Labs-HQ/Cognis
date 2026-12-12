import { randomUUID } from "node:crypto";

type Owner = {
    accountId: string;
    methodId: string;
    loginAttemptId?: string;
    revision?: number;
};

// Keep each long poll comfortably inside the login client's 15-second timeout.
const POLL_MS = 10_000;
const IDLE_MS = 60_000;

/** Each route installation owns its outstanding challenge operations. */
export function createChallengeOperations<Result extends object>(
    missing: string,
) {
    const pending = new Map<
        string,
        Owner & {
            result: Promise<Result>;
            expiry: NodeJS.Timeout;
        }
    >();

    return async function poll(
        owner: Owner,
        operationId: unknown,
        start: () => Promise<Result>,
    ) {
        let result: Promise<Result>;
        if (operationId === undefined) {
            result = start();
        } else {
            if (typeof operationId !== "string") throw new Error(missing);
            const saved = pending.get(operationId);
            if (
                !saved ||
                saved.accountId !== owner.accountId ||
                saved.methodId !== owner.methodId ||
                saved.loginAttemptId !== owner.loginAttemptId ||
                saved.revision !== owner.revision
            )
                throw new Error(missing);
            // Claim the operation before waiting so concurrent polls cannot
            // consume the same result or register additional waiters.
            pending.delete(operationId);
            clearTimeout(saved.expiry);
            result = saved.result;
        }

        let timer: NodeJS.Timeout;
        const timeout = new Promise<null>((resolve) => {
            timer = setTimeout(() => resolve(null), POLL_MS);
        });
        try {
            const completed = await Promise.race([result, timeout]);
            if (completed) return completed;
            const id = operationId ?? randomUUID();
            const expiry = setTimeout(
                () => pending.delete(id),
                IDLE_MS,
            ).unref();
            pending.set(id, { ...owner, result, expiry });
            return { operationId: id };
        } finally {
            clearTimeout(timer!);
        }
    };
}
