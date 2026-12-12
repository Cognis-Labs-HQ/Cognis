import { randomUUID } from "node:crypto";
import type { CoreTfaGateway } from "../gateway.js";

type Setup = Awaited<ReturnType<CoreTfaGateway["beginMethodSetup"]>>;

// Keep each long poll comfortably inside the API client's 30-second timeout.
const POLL_MS = 10_000;
const IDLE_MS = 60_000;

/** Each route installation owns its outstanding setup operations. */
export function createSetupOperations() {
    const pending = new Map<
        string,
        {
            accountId: string;
            methodId: string;
            revision?: number;
            result: Promise<Setup>;
            expiry: NodeJS.Timeout;
        }
    >();

    return async function poll(
        owner: { accountId: string; methodId: string; revision?: number },
        operationId: unknown,
        start: () => Promise<Setup>,
    ) {
        let result: Promise<Setup>;
        if (operationId === undefined) {
            result = start();
        } else {
            if (typeof operationId !== "string")
                throw new Error("setup_not_found");
            const saved = pending.get(operationId);
            if (
                !saved ||
                saved.accountId !== owner.accountId ||
                saved.methodId !== owner.methodId ||
                saved.revision !== owner.revision
            )
                throw new Error("setup_not_found");
            // Claim the operation before waiting so concurrent polls cannot
            // consume the same setup or register additional waiters.
            pending.delete(operationId);
            clearTimeout(saved.expiry);
            result = saved.result;
        }

        let timer: NodeJS.Timeout;
        const timeout = new Promise<null>((resolve) => {
            timer = setTimeout(() => resolve(null), POLL_MS);
        });
        try {
            const setup = await Promise.race([result, timeout]);
            if (setup) return setup;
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
