export interface ShareApprovalSummary {
    allResponded: boolean;
    anyDeclined: boolean;
}

export function approvalTargets(
    accountIds: readonly string[],
    requesterAccountId: string,
): string[] {
    return [...new Set(accountIds.map((id) => id.trim()))].filter(
        (id) => id && id !== requesterAccountId,
    );
}

export function decideShareApproval(
    summary: ShareApprovalSummary | null,
    requiresExplicitApproval: boolean,
): { approved: boolean; reason?: string } {
    if (summary?.anyDeclined) {
        return { approved: false, reason: "share_approval_declined" };
    }
    if (requiresExplicitApproval && !summary?.allResponded) {
        return { approved: false, reason: "share_approval_incomplete" };
    }
    return { approved: true };
}
