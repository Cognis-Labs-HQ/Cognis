import { createI18n } from "/static/reuse/i18n.js";
import { apiFetch } from "/static/reuse/api-client.js";
import { openPopup } from "/static/reuse/popup.js";
import { isViewingAsGuest } from "./reuse/share-button.js";
import { formatApprovalMessage } from "./approval-message.js";

/**
 * Share gateway navbar plugin: polls for pending share-link creation
 * approval requests targeting the current user and surfaces each as a
 * tick/cross popup ("User X has requested to create a share link"). Each
 * popup uses the resource’s approval policy for dismissal and timeout.
 *
 * Because the Share gateway registers this script as a navbar plugin, it is
 * only ever loaded when the Share gateway is enabled — if the gateway is
 * disabled, `/api/v1/ui/navbar-plugins` never advertises this script and no
 * approval popups are ever shown.
 */

const POLL_INTERVAL_MS = 5_000;
const APPROVAL_TIMEOUT_MS = 60_000;

const shownApprovalIds = new Set();
let isPopupOpen = false;
let pollTimer = null;
let stopPollingForAuthFailure = false;

async function fetchPendingApprovals() {
    try {
        const response = await apiFetch("/api/v1/share/approvals/pending");
        if (response.status === 401) {
            return { approvals: [], unauthorized: true };
        }
        if (!response.ok) return { approvals: [], unauthorized: false };
        const payload = await response.json().catch(() => null);
        return {
            approvals: Array.isArray(payload?.data) ? payload.data : [],
            unauthorized: false,
        };
    } catch {
        return { approvals: [], unauthorized: false };
    }
}

async function respondToApproval(approvalId, decision) {
    try {
        await apiFetch(
            `/api/v1/share/approvals/${encodeURIComponent(approvalId)}/respond`,
            {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ decision }),
            },
        );
    } catch {
        // The server applies the resource’s policy when the request expires.
    }
}

async function showApprovalPopup(approval, i18n) {
    if (isPopupOpen) return;
    isPopupOpen = true;
    shownApprovalIds.add(approval.id);
    try {
        const message = formatApprovalMessage(
            i18n.t(
                approval.requiresExplicitApproval
                    ? "share.approval.public.content"
                    : "share.approval.message",
            ),
            approval.requiresExplicitApproval &&
                approval.target === approval.resourceType
                ? { ...approval, target: i18n.t("share.approval.chat") }
                : approval,
            {
                action: i18n.t("share.approval.default_action"),
                target: approval.resourceType || "",
            },
        );
        const result = await openPopup({
            title: i18n.t("share.approval.title"),
            body: message,
            actions: [
                {
                    id: "declined",
                    label: i18n.t("share.approval.decline"),
                    variant: "cancel",
                },
                {
                    id: "approved",
                    label: i18n.t("share.approval.approve"),
                    variant: "confirm",
                },
            ],
            timeoutMs: APPROVAL_TIMEOUT_MS,
            timeoutActionId: approval.requiresExplicitApproval
                ? null
                : "approved",
        });
        if (
            approval.requiresExplicitApproval &&
            result !== "approved" &&
            result !== "declined"
        )
            return;
        const decision = result === "declined" ? "declined" : "approved";
        await respondToApproval(approval.id, decision);
    } finally {
        isPopupOpen = false;
    }
}

async function refreshApprovals(i18n) {
    const { approvals, unauthorized } = await fetchPendingApprovals();
    if (unauthorized) {
        stopPollingForAuthFailure = true;
        return;
    }
    const nextApproval = approvals.find(
        (approval) => !shownApprovalIds.has(approval.id),
    );
    if (!nextApproval || isPopupOpen) return;
    await showApprovalPopup(nextApproval, i18n);
}

async function startPolling(i18n) {
    await refreshApprovals(i18n);

    const runTick = async () => {
        if (stopPollingForAuthFailure) {
            pollTimer = null;
            return;
        }
        await refreshApprovals(i18n);
        pollTimer = setTimeout(runTick, POLL_INTERVAL_MS);
    };

    pollTimer = setTimeout(runTick, POLL_INTERVAL_MS);
}

(async function initializeApprovalPoller() {
    if (!localStorage.getItem("cognis_access_token")) return;
    if (isViewingAsGuest()) return;
    if (pollTimer) clearTimeout(pollTimer);
    stopPollingForAuthFailure = false;
    try {
        const i18n = await createI18n({
            componentStringBaseUrls: ["/static/gateways/share/languages"],
        });
        await startPolling(i18n);
    } catch {
        // Approval polling is best-effort; the page continues without it.
    }
})();
