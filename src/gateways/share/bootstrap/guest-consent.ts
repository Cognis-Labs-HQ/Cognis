import { createHash } from "node:crypto";
import type { Ctx, FlowApi } from "@cognis/core";

const flowId = "share:loadGuestConsentDocuments";
const noticeVersion = 1;

interface ConsentDocument {
    path: string;
    version: string;
    titleKey: string;
    stringsBaseUrl: string;
}

export interface GuestConsentChallenge {
    revision: string;
    documents: ConsentDocument[];
}

export function registerGuestConsentDocuments(root: Ctx): void {
    if (root.hasFlow(flowId)) return;
    root.registerFlow({
        id: flowId,
        stages: ["collect"],
    });
}

function localPath(value: unknown): value is string {
    return (
        typeof value === "string" &&
        /^\/[a-zA-Z0-9][a-zA-Z0-9/_-]*$/.test(value)
    );
}

function consentDocument(value: unknown): ConsentDocument {
    const document = value as Partial<ConsentDocument> | null;
    if (
        !document ||
        !localPath(document.path) ||
        !localPath(document.stringsBaseUrl) ||
        typeof document.version !== "string" ||
        !document.version ||
        typeof document.titleKey !== "string" ||
        !document.titleKey
    )
        throw new Error("share_guest_consent_document_invalid");
    return {
        path: document.path,
        version: document.version,
        titleKey: document.titleKey,
        stringsBaseUrl: document.stringsBaseUrl,
    };
}

export async function loadGuestConsent(
    flow: FlowApi,
    shareId: string,
): Promise<GuestConsentChallenge> {
    const result = await flow.run(flowId);
    const documents = result.stageResults.collect
        .flatMap((contribution) => {
            if (!Array.isArray(contribution))
                throw new Error("share_guest_consent_documents_invalid");
            return contribution.map(consentDocument);
        })
        .sort((left, right) => left.path.localeCompare(right.path));
    if (
        new Set(documents.map((document) => document.path)).size !==
        documents.length
    )
        throw new Error("share_guest_consent_document_duplicate");
    const revision = createHash("sha256")
        .update(JSON.stringify([shareId, noticeVersion, documents]))
        .digest("base64url");
    return { revision, documents };
}
