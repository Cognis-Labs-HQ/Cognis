import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

type Owner = Readonly<Record<string, string | number | undefined>>;

// Keep each long poll comfortably inside the login client's 15-second timeout.
const POLL_MS = 10_000;
const IDLE_MS = 60_000;

/** Each route installation owns its outstanding operations. */
export function createOperationPoller<Result extends object>(missing: string) {
    const pending = new Map<
        string,
        {
            owner: Owner;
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
            if (!saved || !isDeepStrictEqual(saved.owner, owner))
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
            pending.set(id, { owner, result, expiry });
            return { operationId: id };
        } finally {
            clearTimeout(timer!);
        }
    };
}
