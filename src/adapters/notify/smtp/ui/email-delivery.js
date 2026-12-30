/** Query email delivery availability without exposing provider configuration. */
export async function isEmailDeliveryAvailable(apiFetchCallback) {
    const response = await apiFetchCallback("/api/v1/notify/email-delivery");
    if (response.status === 404 || response.status === 503) return false;
    if (!response.ok) throw new Error("email_delivery_status_unavailable");
    return (await response.json()).data?.available === true;
}
