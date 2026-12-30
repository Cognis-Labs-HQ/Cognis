import {
    DatabaseNotificationStore,
    DatabaseNotificationPreferenceStore,
} from "../notification-store.js";
import { type GatewayBootstrapContext } from "../../shared.js";
import type { DatabaseExecutor } from "../../db/reuse/db-executor.js";

export async function loadNotificationStores(
    ctx: GatewayBootstrapContext,
): Promise<{
    notificationStore: DatabaseNotificationStore;
    notificationPreferenceStore: {
        getSenderIds(
            recipientUsername: string,
            category: string,
        ): Promise<string[]>;
    };
}> {
    const databaseExecutor =
        ctx.capabilities.require<DatabaseExecutor>("db:executor");
    const notificationStore = new DatabaseNotificationStore(databaseExecutor);
    const notificationPreferenceStore = new DatabaseNotificationPreferenceStore(
        notificationStore,
    );
    return { notificationStore, notificationPreferenceStore };
}
