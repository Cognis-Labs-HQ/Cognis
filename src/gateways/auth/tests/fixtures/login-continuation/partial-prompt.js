export function createLoginAssuranceClient({ root }) {
    return {
        showChallenge() {
            root.querySelector("#login-credential-fields").hidden = true;
            root.querySelector("#login-assurance-fields").hidden = false;
            throw new Error("fixture_prompt_failed");
        },
    };
}
