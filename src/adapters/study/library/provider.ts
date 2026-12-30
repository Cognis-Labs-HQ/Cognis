import {
    readPracticeContent,
    resolvePracticeForms,
} from "./service/practice-content.js";
import { runOperation } from "./reuse/operation.js";
import type { Ctx } from "@cognis/core";
import type { StudyAdapterBootstrapCtx } from "../../../gateways/study/gateway.js";
import type {
    LibraryService,
    LibraryProviderCapability,
} from "./service/index.js";

/** Withdraw discoverable contracts and reject retained handles while unavailable. */
export function registerLibraryCapabilities(
    ctx: StudyAdapterBootstrapCtx,
    service: LibraryService,
): void {
    const system = ctx.capabilities.require<Ctx>("system:ctx");
    const guard =
        <Arguments extends unknown[], Result>(
            operation: (...args: Arguments) => Result,
        ) =>
        (...args: Arguments): Result => {
            if (!ctx.isAdapterEnabled())
                throw new Error("study_library_unavailable");
            return operation(...args);
        };
    const registerConstructor = guard(
        service.registerFormContribution.bind(service),
    );
    let availabilityRevision = 0;
    const provider: LibraryProviderCapability = {
        resolvePracticeForms: guard((schemaId, records) =>
            resolvePracticeForms(schemaId, records, service),
        ),
        async readPracticeContent(actor, schemaId) {
            if (!ctx.isAdapterEnabled())
                throw new Error("study_library_unavailable");
            const revision = availabilityRevision;
            const principal = Object.freeze({
                accountId: actor?.accountId,
                role: actor?.role,
            });
            let content!: Awaited<ReturnType<typeof readPracticeContent>>;
            await runOperation(
                ctx.flow,
                "study:library:practiceContent",
                { actor: principal, schemaId },
                {
                    resolve: async () => {
                        content = await readPracticeContent(
                            principal,
                            schemaId,
                            service,
                        );
                    },
                },
            );
            if (!ctx.isAdapterEnabled() || revision !== availabilityRevision)
                throw new Error("study_library_unavailable");
            return content;
        },
        transformationModel: "generated",
        inspectContentPack: guard(service.inspectContentPack.bind(service)),
        ingestContentPack: guard(service.ingestContentPack.bind(service)),
        deleteContentPack: guard(service.deleteContentPack.bind(service)),
        registerConstructor,
        registerLookupProvider: guard(
            service.registerLookupProvider.bind(service),
        ),
    };
    ctx.onAvailabilityChange((enabled) => {
        availabilityRevision++;
        if (enabled) {
            ctx.capabilities.contribute("study:library", service);
            ctx.capabilities.contribute(
                "study:library:registerFormContribution",
                registerConstructor,
            );
            system.contributePublicCapability(
                "study:library:registerConstructor",
                registerConstructor,
            );
            system.contributePublicCapability(
                "study:library:provider",
                provider,
            );
        } else {
            ctx.capabilities.remove("study:library");
            ctx.capabilities.remove("study:library:registerFormContribution");
            system.removeCapability("study:library:registerConstructor");
            system.removeCapability("study:library:provider");
        }
    });
}
