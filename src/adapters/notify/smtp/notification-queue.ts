import {
    createDeliveryLifetime,
    type DeliveryLifetime,
} from "./delivery-lifetime.js";
import type { BootstrapLog } from "@cognis/core";
import type { EmailPresentation } from "./email-templates.js";
import { randomUUID } from "node:crypto";

import type { NotificationSenderQueueEntry } from "../../../gateways/notify/contracts/sender.js";

export class SmtpRateLimiter {
    private readonly lastSent = new Map<string, number>();

    readonly intervalMs: number;

    constructor(
        intervalMs: number,
        private readonly now: () => number = () => Date.now(),
    ) {
        this.intervalMs = intervalMs;
    }

    nextAvailableAt(recipient: string): number {
        const last = this.lastSent.get(recipientKey(recipient));
        if (last === undefined) return this.now();
        return last + this.intervalMs;
    }

    isThrottled(recipient: string): boolean {
        const lastSentAt = this.lastSent.get(recipientKey(recipient));
        return (
            lastSentAt !== undefined &&
            this.now() < lastSentAt + this.intervalMs
        );
    }

    record(recipient: string, sentAt: number = this.now()): void {
        for (const [key, previous] of this.lastSent) {
            if (previous + this.intervalMs <= sentAt) this.lastSent.delete(key);
        }
        this.lastSent.set(recipientKey(recipient), sentAt);
    }
}

type SmtpQueueStatus =
    "queued" | "waiting_rate_limit" | "sending" | "sent" | "failed";

interface SmtpQueueEntry extends NotificationSenderQueueEntry {
    rateKey: string;
    subject: string;
    purpose: string;
    status: SmtpQueueStatus;
    failure?: Error;
    signal?: AbortSignal;
    expiresAt?: number;
    disposeLifetime?: () => void;
    cancelDelivery?: (error: Error) => void;
    recipientEmail: string;
    body: string;
    theme?: string;
    presentation?: EmailPresentation;
    verifyUrl?: string;
    verifyButtonLabel?: string;
    config?: Record<string, unknown>;
    attachments?: import("./mime-attachments.js").MimeAttachment[];
}

// Keep a bounded in-memory history so admins can inspect recent outcomes
// without allowing long-running processes to grow this cache unbounded.
const SMTP_QUEUE_HISTORY_LIMIT = 200;
const MAX_CONCURRENT_DELIVERIES = 4;

export class SmtpRetryError extends Error {
    constructor(readonly retryAfterSeconds: number) {
        super("email_rate_limited");
    }
}

function recipientKey(email: string): string {
    return email.trim().toLowerCase();
}

function deliveryKey(email: string, scope?: string) {
    const recipient = recipientKey(email);
    return scope ? JSON.stringify([recipient, scope]) : recipient;
}

export interface SmtpNotificationQueuePayload {
    signal?: AbortSignal;
    expiresAt?: number;
    cooldownScope?: string;
    purpose: string;
    recipientEmail: string;
    subject: string;
    body: string;
    theme?: string;
    presentation?: EmailPresentation;
    verifyUrl?: string;
    verifyButtonLabel?: string;
    recipientUsername?: string;
    category?: string;
    config?: Record<string, unknown>;
    attachments?: import("./mime-attachments.js").MimeAttachment[];
}

export class SmtpNotificationQueue {
    private readonly queueById = new Map<string, SmtpQueueEntry>();
    private readonly pendingWaiters = new Map<
        string,
        Array<{
            resolve: () => void;
            reject: (error: Error) => void;
        }>
    >();
    private readonly preparing = new Set<string>();
    private closed = false;
    private wakeAt: number | null = null;

    constructor(
        private readonly rateLimiter: SmtpRateLimiter,
        private readonly sleep: (ms: number) => Promise<void>,
        private readonly sendCallback: (
            payload: SmtpNotificationQueuePayload,
        ) => Promise<void>,
        readonly purpose: string,
        private readonly log?: BootstrapLog,
    ) {}

    private listActiveQueue(): SmtpQueueEntry[] {
        return Array.from(this.queueById.values()).filter(
            (entry) => entry.status !== "sent" && entry.status !== "failed",
        );
    }

    private snapshotQueueEntry(
        entry: SmtpQueueEntry,
    ): NotificationSenderQueueEntry {
        return {
            notificationId: entry.notificationId,
            status: entry.status,
            createdAt: entry.createdAt,
            updatedAt: entry.updatedAt,
            ...(entry.availableAt ? { availableAt: entry.availableAt } : {}),
            ...(entry.error ? { error: entry.error } : {}),
            ...(entry.recipientUsername
                ? { recipientUsername: entry.recipientUsername }
                : {}),
            recipientEmail: entry.recipientEmail,
            ...(entry.category ? { category: entry.category } : {}),
            subject: entry.subject,
            purpose: entry.purpose,
        };
    }

    private touchQueueEntry(
        entry: SmtpQueueEntry,
        update: Partial<Omit<SmtpQueueEntry, "notificationId" | "createdAt">>,
    ): void {
        Object.assign(entry, update, { updatedAt: new Date().toISOString() });
    }

    private notifyWaiters(entry: SmtpQueueEntry): void {
        // History needs only the public receipt, never the message or SMTP credentials.
        entry.disposeLifetime?.();
        entry.config = undefined;
        entry.body = "";
        entry.verifyUrl = undefined;
        entry.attachments = undefined;
        entry.presentation = undefined;
        const waiters = this.pendingWaiters.get(entry.notificationId);
        if (!waiters || waiters.length === 0) return;
        this.pendingWaiters.delete(entry.notificationId);
        if (entry.status === "sent") {
            for (const waiter of waiters) waiter.resolve();
            return;
        }
        if (entry.status === "failed") {
            const error =
                entry.failure ?? new Error(entry.error ?? "smtp_send_failed");
            for (const waiter of waiters) waiter.reject(error);
        }
    }

    private cancelEntry(
        entry: SmtpQueueEntry,
        error: Error,
        resume = true,
    ): void {
        if (entry.status === "sent" || entry.status === "failed") return;
        this.touchQueueEntry(entry, {
            status: "failed",
            error: error.message,
            failure: error,
            availableAt: undefined,
        });
        entry.cancelDelivery?.(error);
        entry.disposeLifetime?.();
        this.notifyWaiters(entry);
        if (resume) this.drain();
        this.pruneQueueHistory();
    }

    // Promise continuations can run before an overdue timer.
    private expireIfDue(
        entry: SmtpQueueEntry,
        now: number,
        resume: boolean,
    ): boolean {
        if (entry.expiresAt === undefined || now < entry.expiresAt)
            return false;
        this.cancelEntry(entry, new Error("smtp_delivery_expired"), resume);
        return true;
    }

    private pruneQueueHistory(): void {
        const completed = Array.from(this.queueById.values())
            .filter(
                (entry) => entry.status === "sent" || entry.status === "failed",
            )
            .sort(
                (leftEntry, rightEntry) =>
                    Date.parse(rightEntry.updatedAt) -
                    Date.parse(leftEntry.updatedAt),
            );
        if (completed.length <= SMTP_QUEUE_HISTORY_LIMIT) return;
        for (const entry of completed.slice(SMTP_QUEUE_HISTORY_LIMIT)) {
            this.queueById.delete(entry.notificationId);
        }
    }

    // Only the oldest pending entry per recipient can compete for a slot.
    // Recompute from actual successes so a failed attempt never costs a cooldown.
    private drain(): void {
        if (this.closed) return;
        const active = this.listActiveQueue();
        const recipients = new Set<string>();
        let slots =
            MAX_CONCURRENT_DELIVERIES -
            active.filter((entry) => entry.status === "sending").length;
        let earliest = Infinity;
        const now = Date.now();
        for (const entry of active) {
            const key = entry.rateKey;
            if (recipients.has(key)) continue;
            recipients.add(key);
            if (entry.status === "sending") continue;
            const available = this.rateLimiter.nextAvailableAt(key);
            if (available > Date.now()) {
                earliest = Math.min(earliest, available);
                this.touchQueueEntry(entry, {
                    status: "waiting_rate_limit",
                    availableAt: new Date(available).toISOString(),
                });
                continue;
            }
            if (slots <= 0) break;
            // Continue this pass without recursively draining the same snapshot.
            if (this.expireIfDue(entry, Date.now(), false)) {
                recipients.delete(key);
                continue;
            }
            slots--;
            this.touchQueueEntry(entry, {
                status: "sending",
                availableAt: undefined,
            });
            void this.deliver(entry);
        }
        if (
            Number.isFinite(earliest) &&
            (this.wakeAt === null || earliest < this.wakeAt)
        ) {
            this.wakeAt = earliest;
            void this.sleep(Math.max(0, earliest - now)).then(() => {
                if (this.wakeAt !== earliest) return;
                this.wakeAt = null;
                this.drain();
            });
        }
    }

    private async deliver(nextEntry: SmtpQueueEntry): Promise<void> {
        try {
            await this.sendCallback({
                purpose: nextEntry.purpose,
                recipientEmail: nextEntry.recipientEmail,
                subject: nextEntry.subject,
                body: nextEntry.body,
                theme: nextEntry.theme,
                presentation: nextEntry.presentation,
                verifyUrl: nextEntry.verifyUrl,
                verifyButtonLabel: nextEntry.verifyButtonLabel,
                recipientUsername: nextEntry.recipientUsername,
                category: nextEntry.category,
                config: nextEntry.config,
                attachments: nextEntry.attachments,
                signal: nextEntry.signal,
            });
            if (this.closed || nextEntry.status !== "sending") return;
            const completedAt = Date.now();
            if (this.expireIfDue(nextEntry, completedAt, true)) return;
            this.rateLimiter.record(nextEntry.rateKey, completedAt);
            this.touchQueueEntry(nextEntry, {
                status: "sent",
                availableAt: undefined,
                error: undefined,
            });
            this.notifyWaiters(nextEntry);
        } catch (error) {
            if (this.closed || nextEntry.status !== "sending") return;
            const log = this.log;
            log?.("error", "smtp_queue_delivery_failed", {
                component: "notify-smtp",
                operation: "deliver",
                notificationId: nextEntry.notificationId,
                purpose: this.purpose,
                errorName: error instanceof Error ? error.name : "UnknownError",
            });
            const message =
                error instanceof Error ? error.message : String(error);
            this.touchQueueEntry(nextEntry, {
                status: "failed",
                availableAt: undefined,
                error: message,
                failure: error instanceof Error ? error : new Error(message),
            });
            this.notifyWaiters(nextEntry);
        }

        this.pruneQueueHistory();
        this.drain();
    }

    // Reserve before asynchronous rendering. Recheck the queue at insertion,
    // since a background notification can arrive during preparation.
    async runInteractive<T>(
        recipientEmail: string,
        scope: string | undefined,
        operation: () => Promise<T>,
    ): Promise<T> {
        if (this.closed) throw new Error("smtp_purpose_disposed");
        const key = deliveryKey(recipientEmail, scope);
        this.assertAvailable(key);
        if (this.preparing.has(key)) throw new SmtpRetryError(1);
        this.preparing.add(key);
        try {
            return await operation();
        } finally {
            this.preparing.delete(key);
        }
    }

    private assertAvailable(key: string) {
        const remaining = this.rateLimiter.nextAvailableAt(key) - Date.now();
        if (remaining > 0)
            throw new SmtpRetryError(Math.ceil(remaining / 1000));
        // An in-flight delivery has no known completion time.
        if (this.listActiveQueue().some((entry) => entry.rateKey === key))
            throw new SmtpRetryError(1);
    }

    enqueue(
        input: SmtpNotificationQueuePayload,
        rejectIfBusy = false,
    ): { notificationId: string } {
        if (this.closed) throw new Error("smtp_purpose_disposed");
        if (input.purpose !== this.purpose)
            throw new Error("smtp_purpose_mismatch");
        const key = deliveryKey(input.recipientEmail, input.cooldownScope);
        if (rejectIfBusy) this.assertAvailable(key);
        const pending =
            !rejectIfBusy &&
            this.listActiveQueue().some((entry) => entry.rateKey === key);
        const available = this.rateLimiter.nextAvailableAt(key);
        const now = Date.now();
        const nextAttemptAt = pending
            ? Math.max(available, now + this.rateLimiter.intervalMs)
            : available;
        const lifetime =
            input.signal !== undefined || input.expiresAt !== undefined
                ? createDeliveryLifetime(input as DeliveryLifetime)
                : undefined;
        const nowIso = new Date().toISOString();
        const notificationId = randomUUID();
        const entry: SmtpQueueEntry = {
            rateKey: key,
            notificationId,
            signal: lifetime?.signal,
            expiresAt: input.expiresAt,
            disposeLifetime: lifetime?.dispose,
            cancelDelivery: lifetime?.cancel,
            recipientEmail: input.recipientEmail,
            purpose: input.purpose,
            recipientUsername: input.recipientUsername,
            category: input.category,
            subject: input.subject,
            body: input.body,
            theme: input.theme,
            presentation: input.presentation
                ? structuredClone(input.presentation)
                : undefined,
            verifyUrl: input.verifyUrl,
            verifyButtonLabel: input.verifyButtonLabel,
            config: input.config,
            attachments: input.attachments,
            createdAt: nowIso,
            updatedAt: nowIso,
            status:
                nextAttemptAt > Date.now() ? "waiting_rate_limit" : "queued",
            ...(nextAttemptAt > Date.now()
                ? { availableAt: new Date(nextAttemptAt).toISOString() }
                : {}),
        };
        this.queueById.set(notificationId, entry);
        lifetime?.signal.addEventListener(
            "abort",
            () => this.cancelEntry(entry, lifetime.signal.reason as Error),
            { once: true },
        );
        this.drain();
        return { notificationId };
    }

    close(): void {
        this.closed = true;
        this.wakeAt = null;
        for (const entry of this.listActiveQueue())
            this.cancelEntry(entry, new Error("smtp_purpose_disposed"));
    }

    completion(notificationId: string): Promise<NotificationSenderQueueEntry> {
        const entry = this.queueById.get(notificationId);
        if (!entry) throw new Error("smtp_queue_item_missing");
        return this.waitForResult(notificationId).then(
            () => this.snapshotQueueEntry(entry),
            () => this.snapshotQueueEntry(entry),
        );
    }

    async waitForDelivery(notificationId: string): Promise<void> {
        try {
            await this.waitForResult(notificationId);
        } catch (cause) {
            throw new Error("email_delivery_unavailable", { cause });
        }
    }

    async waitForResult(notificationId: string): Promise<void> {
        const item = this.queueById.get(notificationId);
        if (!item) throw new Error("smtp_queue_item_missing");
        if (item.status === "sent") return;
        if (item.status === "failed") {
            throw item.failure ?? new Error(item.error ?? "smtp_send_failed");
        }
        await new Promise<void>((resolve, reject) => {
            const waiters = this.pendingWaiters.get(notificationId) ?? [];
            waiters.push({ resolve, reject });
            this.pendingWaiters.set(notificationId, waiters);
        });
    }

    listQueue(): NotificationSenderQueueEntry[] {
        return Array.from(this.queueById.values())
            .sort(
                (leftEntry, rightEntry) =>
                    Date.parse(rightEntry.updatedAt) -
                    Date.parse(leftEntry.updatedAt),
            )
            .map((entry) => this.snapshotQueueEntry(entry));
    }

    getQueueItem(notificationId: string): NotificationSenderQueueEntry | null {
        const entry = this.queueById.get(notificationId);
        if (!entry) return null;
        return this.snapshotQueueEntry(entry);
    }
}
