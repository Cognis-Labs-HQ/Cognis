import { studyAttempt, type StudyAttempt } from "../reuse/attempt.js";
import type { UserPreferenceStore } from "../../../api/reuse/preference-store.js";
import { SerialOperations } from "../../../api/reuse/serial-operations.js";

const MAX_DRAWING_RECEIPTS = 1024;

interface DrawingReceipts {
    attemptIds?: string[];
    attempts?: StudyAttempt[];
    discardedThrough?: StudyAttempt;
}

function compareAttempts(first: StudyAttempt, second: StudyAttempt): number {
    if (first.occurredAt !== second.occurredAt)
        return first.occurredAt < second.occurredAt ? -1 : 1;
    if (first.id === second.id) return 0;
    return first.id < second.id ? -1 : 1;
}

function recordDrawingAttempt(
    receipts: DrawingReceipts,
    attempt: StudyAttempt,
): void {
    const ordered = [...(receipts.attempts ?? []), attempt].sort(
        compareAttempts,
    );
    if (ordered.length > MAX_DRAWING_RECEIPTS) {
        receipts.discardedThrough =
            ordered[ordered.length - MAX_DRAWING_RECEIPTS - 1];
    }
    receipts.attempts = ordered.slice(-MAX_DRAWING_RECEIPTS);
}

export const DRAWING_PROGRESS_FLOWS = [
    {
        id: "study:drawing:readProgress",
        stages: ["authorize", "validate", "read"],
    },
    {
        id: "study:drawing:complete",
        stages: ["authorize", "validate", "persist"],
    },
];

export interface DrawingProgress {
    completed: boolean;
    hiddenStrokeCount: number;
}

export interface DrawingCompletion {
    attempt?: StudyAttempt;
    result?: "correct" | "incorrect";
    assisted?: boolean;
    strokeCount: number;
    mistakes: number;
}

export function validateDrawingCardId(cardId: string): void {
    if (!/^[a-zA-Z0-9:_-]{1,200}$/.test(cardId))
        throw new Error("invalid_drawing_card");
}

export function validateDrawingCompletion(
    input: unknown,
): asserts input is DrawingCompletion {
    const value = input as DrawingCompletion | null;
    if (value?.attempt !== undefined) studyAttempt(value.attempt);
    if (
        !value ||
        (value.result !== undefined &&
            !["correct", "incorrect"].includes(value.result)) ||
        (value.assisted !== undefined && typeof value.assisted !== "boolean") ||
        !Number.isSafeInteger(value.strokeCount) ||
        value.strokeCount < 1 ||
        value.strokeCount > 10000 ||
        !Number.isSafeInteger(value.mistakes) ||
        value.mistakes < 0 ||
        value.mistakes > 100000
    )
        throw new Error("invalid_drawing_completion");
}

function parseDrawingProgress(stored: string | null): DrawingProgress {
    if (stored === null) return { completed: false, hiddenStrokeCount: 0 };
    const value = JSON.parse(stored) as DrawingProgress;
    if (
        typeof value.completed !== "boolean" ||
        !Number.isSafeInteger(value.hiddenStrokeCount) ||
        value.hiddenStrokeCount < 0 ||
        value.hiddenStrokeCount > 10000
    )
        throw new Error("invalid_drawing_progress");
    return {
        completed: value.completed,
        hiddenStrokeCount: value.hiddenStrokeCount,
    };
}

/** Persist completion and a hiding count per account/card, never sampled positions. */
export class DrawingProgressStore {
    private readonly operations = new SerialOperations();

    constructor(private readonly preferences: UserPreferenceStore) {}

    async get(accountId: string, cardId: string): Promise<DrawingProgress> {
        validateDrawingCardId(cardId);
        const stored = await this.preferences.get(
            accountId,
            `study-drawing:${cardId}`,
        );
        return parseDrawingProgress(stored);
    }

    async complete(
        accountId: string,
        cardId: string,
        input: unknown,
    ): Promise<DrawingProgress> {
        validateDrawingCardId(cardId);
        validateDrawingCompletion(input);
        return this.operations.run(
            JSON.stringify([accountId, cardId]),
            async () => {
                const stored = await this.preferences.get(
                    accountId,
                    `study-drawing:${cardId}`,
                );
                const previous = parseDrawingProgress(stored);
                const { attemptIds, attempts, discardedThrough } = stored
                    ? (JSON.parse(stored) as DrawingReceipts)
                    : {};
                const receipts: DrawingReceipts = {
                    attemptIds,
                    attempts,
                    discardedThrough,
                };
                if (input.attempt) {
                    const attempt = studyAttempt(input.attempt);
                    if (
                        attemptIds?.includes(attempt.id) ||
                        attempts?.some(
                            (receipt) => receipt.id === attempt.id,
                        ) ||
                        (discardedThrough &&
                            compareAttempts(attempt, discardedThrough) <= 0)
                    )
                        return previous;
                    recordDrawingAttempt(receipts, attempt);
                }
                const progress = {
                    completed:
                        previous.completed || input.result !== "incorrect",
                    hiddenStrokeCount: Math.min(
                        input.strokeCount,
                        previous.hiddenStrokeCount +
                            (input.result !== "incorrect" &&
                            !input.assisted &&
                            input.mistakes <= 1
                                ? 1
                                : 0),
                    ),
                };
                await this.preferences.set(
                    accountId,
                    `study-drawing:${cardId}`,
                    JSON.stringify({ ...progress, ...receipts }),
                );
                return progress;
            },
        );
    }
}
