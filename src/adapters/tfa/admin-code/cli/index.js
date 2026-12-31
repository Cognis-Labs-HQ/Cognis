import { registerHttpCommands } from "../../../../tooling/cli/http-command-plugin.ts";

export function registerCommands({ register }) {
    registerHttpCommands(
        [
            {
                name: "tfa:admin-code:generate",
                method: "POST",
                path: "/api/v1/tfa/admin/users/:username/methods/admin-code/code",
                params: ["username"],
                description:
                    "Generate a single-use Admin Code valid for 24 hours for a TFA-enrolled user.",
                section: "Admin Code Adapter",
            },
        ],
        register,
    );
}
