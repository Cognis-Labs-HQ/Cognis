import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

type Owner = Readonly<Record<string, string | number | undefined>>;

// Keep each long poll comfortably inside the login client's 15-second timeout.
const POLL_MS = 10_000;
const IDLE_MS = 60_000;

type PollResult<Result> = Result | { operationId: string };

/** Each route installation owns its outstanding operations. */
export function createOperationPoller<Result extends object>(missing: string) {
    const operations = new Map<
        string,
        {
            owner: Owner;
            resume: (onWait?: () => void) => Promise<PollResult<Result>>;
        }
    >();

    return async function poll(
        owner: Owner,
        operationId: unknown,
        start: () => Promise<Result>,
        onWait?: () => void,
    ): Promise<PollResult<Result>> {
        if (operationId !== undefined) {
            if (typeof operationId !== "string") throw new Error(missing);
            const saved = operations.get(operationId);
            if (!saved || !isDeepStrictEqual(saved.owner, owner))
                throw new Error(missing);
            return saved.resume(onWait);
        }

        onWait?.();
        const result = start();
        let id: string | undefined;
        let expiry: NodeJS.Timeout | undefined;
        let current: Promise<PollResult<Result>> | undefined;
        let waiting = false;

        // Overlapping retries share one wait. Only a pending response releases
        // it. A final value or rejection can be replayed without renewing expiry.
        function resume(beginWait?: () => void) {
            // Joined requests also need their own continuation cookie.
            if (!current || waiting) beginWait?.();
            return (current ??= wait());
        }

        async function wait(): Promise<PollResult<Result>> {
            waiting = true;
            clearTimeout(expiry);
            let timer: NodeJS.Timeout;
            const timeout = new Promise<null>((resolve) => {
                timer = setTimeout(() => resolve(null), POLL_MS);
            });
            try {
                const completed = await Promise.race([result, timeout]);
                if (completed !== null) return completed;
                if (!id) {
                    id = randomUUID();
                    operations.set(id, { owner, resume });
                }
                current = undefined;
                return { operationId: id };
            } finally {
                waiting = false;
                clearTimeout(timer!);
                if (id) {
                    const key = id;
                    expiry = setTimeout(
                        () => operations.delete(key),
                        IDLE_MS,
                    ).unref();
                }
            }
        }

        return resume();
    };
}
