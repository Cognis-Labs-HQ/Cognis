import { requireBootstrapScope, type Ctx } from "@cognis/core";
import type { NotifyAdapterBootstrapCtx } from "../../../gateways/notify/contracts/sender.js";

export function contributeEmailCapability(
    ctx: NotifyAdapterBootstrapCtx,
    key: string,
    value: unknown,
    publicCapability = false,
): void {
    const root = ctx.capabilities.require<Ctx>("system:ctx");
    const scope = requireBootstrapScope(root);
    const activate = () => {
        if (
            ctx.capabilities.has(key) ||
            (publicCapability && root.hasCapability(key))
        )
            throw new Error("smtp_capability_conflict");
        ctx.capabilities.contribute(key, value);
        if (publicCapability) root.contributePublicCapability(key, value);
    };
    activate();
    const dispose = () => {
        if (ctx.capabilities.get(key) === value) ctx.capabilities.remove(key);
        if (publicCapability && root.getCapability(key) === value)
            root.removeCapability(key);
    };
    dispose.reactivate = activate;
    scope.registerDisposer(dispose);
}
