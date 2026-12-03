export function addOnboardingEmail(executeOnboarding, email) {
    return executeOnboarding("notify:smtp:email:add", { email });
}

export function verifyOnboardingEmail(executeOnboarding, email, code) {
    return executeOnboarding("notify:smtp:email:verify", { email, code });
}
