import {
    getSelectedReminderOffsets,
    normalizeReminderOffsets,
    renderReminderField,
} from "./popup-manager-reminders.js";
import { renderInfoTooltip } from "/static/reuse/info-tooltip.js";
import { uiCtx } from "/static/reuse/ui-ctx.js";
async function openCalendarSharePopup({ calendar, i18n }) {
    const openSharePopup = uiCtx.capabilities.get("share:openPopup");
    if (typeof openSharePopup !== "function") return;
    await openSharePopup({
        resourceType: "calendar",
        resourceId: calendar.id,
        contentUrl: `/calendar?calendarId=${encodeURIComponent(calendar.id)}`,
        passwordRequired: calendar.visibility === "private",
        grantedCapabilities: ["calendar:read", "calendar:write"],
        supportsReadOnly: true,
        title: i18n.translate("gateway.calendar.share_calendar"),
        labels: {
            empty: i18n.translate("gateway.calendar.share_links_details"),
            untitled: i18n.translate(
                "gateway.calendar.share_link_name_fallback",
            ),
            copyLink: i18n.translate("gateway.calendar.share_link_copy"),
            revoke: i18n.translate("ui.reuse.remove"),
            confirm: i18n.translate("ui.reuse.confirm"),
            shareOptions: i18n.translate(
                "gateway.calendar.share_links_heading",
            ),
            mail: i18n.translate("ui.reuse.mail"),
            send: i18n.translate("gateway.calendar.share_email_send"),
            cancel: i18n.translate("ui.reuse.cancel"),
            emailSent: i18n.translate("gateway.calendar.share_email_sent"),
            emailFailed: i18n.translate("gateway.calendar.share_email_failed"),
            emailRecipientsRequired: i18n.translate(
                "gateway.calendar.share_email_recipients_required",
            ),
            label: i18n.translate(
                "gateway.calendar.share_link_name_placeholder",
            ),
            labelPlaceholder: i18n.translate(
                "gateway.calendar.share_link_name_placeholder",
            ),
            expiryLabel: i18n.translate(
                "gateway.calendar.share_expiry_datetime_optional",
            ),
            generateLink: i18n.translate(
                "gateway.calendar.share_link_generate",
            ),
            createLinkShare: i18n.translate(
                "gateway.calendar.share_link_generate",
            ),
            updateLinkShare: i18n.translate(
                "gateway.calendar.share_link_update",
            ),
            updateUserShare: i18n.translate(
                "gateway.calendar.share_user_update",
            ),
            shareWithPrefix: i18n.translate(
                "gateway.calendar.share_with_prefix",
            ),
            usersCountLabel: i18n.translate(
                "gateway.calendar.share_users_count",
            ),
            close: i18n.translate("ui.reuse.close"),
            createFailed: i18n.translate("gateway.calendar.share_link_failed"),
            duplicateUserShare: i18n.translate(
                "gateway.calendar.share_user_duplicate",
            ),
            copySuccess: i18n.translate("gateway.calendar.share_link_copied"),
            copyFailed: i18n.translate("gateway.calendar.share_link_failed"),
            deleteFailed: i18n.translate("gateway.calendar.share_link_failed"),
            deleteConfirmTitle: i18n.translate(
                "gateway.calendar.share_user_delete_confirm_title",
            ),
            deleteConfirmMessage: i18n.translate(
                "gateway.calendar.share_user_delete_confirm",
            ),
            statusActive: i18n.translate("gateway.calendar.visibility_shared"),
            statusExpired: i18n.translate(
                "gateway.calendar.share_link_expiry_never",
            ),
            expiresAtLabel: i18n.translate(
                "gateway.calendar.share_links_heading",
            ),
            expiredAtLabel: i18n.translate(
                "gateway.calendar.share_links_heading",
            ),
            createdAtLabel: i18n.translate("gateway.calendar.share_created_at"),
            users: i18n.translate("gateway.calendar.share_users_heading"),
            userEmpty: i18n.translate("gateway.calendar.share_users_empty"),
            emailRecipients: i18n.translate(
                "gateway.calendar.share_email_recipients",
            ),
            emailRecipientsPlaceholder: i18n.translate(
                "gateway.calendar.share_email_recipients_placeholder",
            ),
            userSearchPlaceholder: i18n.translate(
                "gateway.calendar.attendees_placeholder",
            ),
            removeUser: i18n.translate(
                "gateway.calendar.share_user_delete_confirm_title",
            ),
            permission: i18n.translate(
                "gateway.calendar.share_link_permission",
            ),
            readPermission: i18n.translate(
                "gateway.calendar.share_link_permission_read",
            ),
            writePermission: i18n.translate(
                "gateway.calendar.share_link_permission_write",
            ),
            accessMode: i18n.translate(
                "gateway.calendar.share_link_permission",
            ),
            password: i18n.translate(
                "gateway.calendar.share_password_optional",
            ),
            passwordPlaceholder: i18n.translate(
                "gateway.calendar.share_password_placeholder",
            ),
            passwordRequiredInfo: i18n.translate(
                "gateway.calendar.share_password_required_info",
            ),
            generatePassword: i18n.translate(
                "gateway.calendar.share_password_generate",
            ),
            passwordPopupTitle: i18n.translate(
                "gateway.calendar.share_password_popup_title",
            ),
            passwordPopupLabel: i18n.translate(
                "gateway.calendar.share_password_popup_label",
            ),
            passwordReveal: i18n.translate(
                "gateway.calendar.share_password_reveal",
            ),
            passwordCopy: i18n.translate(
                "gateway.calendar.share_password_copy",
            ),
            passwordCopied: i18n.translate(
                "gateway.calendar.share_password_copied",
            ),
            moreInformation: i18n.translate("ui.reuse.more_information"),
            webVariant: i18n.translate("gateway.calendar.share_link_web"),
            icsVariant: i18n.translate("gateway.calendar.share_link_ics"),
            caldavVariant: i18n.translate("gateway.calendar.share_link_caldav"),
        },
        linkAccessOptions: [
            {
                id: "read",
                label: i18n.translate(
                    "gateway.calendar.share_link_permission_read",
                ),
                permissions: ["read"],
                grantedCapabilities: ["calendar:read"],
            },
            {
                id: "write",
                label: i18n.translate(
                    "gateway.calendar.share_link_permission_write",
                ),
                permissions: ["read", "write"],
                grantedCapabilities: ["calendar:read", "calendar:write"],
            },
        ],
    });
}

export function createCalendarEditPopupHandler({
    i18n,
    apiFetch,
    showToast,
    openPopup,
    escapeHtml,
    calendarUi,
    reloadState,
    refreshComposer,
}) {
    async function openCalendarEditPopup(calendar) {
        await openPopup({
            title: i18n.translate("gateway.calendar.edit_calendar"),
            maxWidth: "460px",
            body: () => {
                const isShared = calendar.visibility === "shared";
                const sharedSuffixMatch = isShared
                    ? String(calendar.name).match(/( \(Shared by .+\))$/)
                    : null;
                const editableCalendarName = sharedSuffixMatch
                    ? String(calendar.name).slice(
                          0,
                          -sharedSuffixMatch[1].length,
                      )
                    : String(calendar.name);
                const immutableSharedSuffix = sharedSuffixMatch?.[1] ?? "";
                const nameFieldDisabledAttribute = calendar.isDefault
                    ? " disabled"
                    : "";
                const isPrivate = calendar.visibility !== "public";
                const shareControlsMarkup = isShared
                    ? ""
                    : `<div class="calendar-share-controls"><button type="button" id="calendar-open-share-popup" class="btn-confirm btn-no-animation">${escapeHtml(i18n.translate("gateway.calendar.share_calendar"))}</button></div>`;
                return `<div class="calendar-edit-popup">
          <div class="calendar-create-row">
            <input id="calendar-edit-color" type="color" value="${escapeHtml(calendarUi.normalizeHexColor(calendar.color))}" class="calendar-color-picker-bare" />
            <input id="calendar-edit-name" type="text" maxlength="30" value="${escapeHtml(editableCalendarName)}" placeholder="${escapeHtml(i18n.translate("gateway.calendar.calendar_name_placeholder"))}" required${nameFieldDisabledAttribute} />
            ${immutableSharedSuffix ? `<span class="calendar-shared-name-suffix">${escapeHtml(immutableSharedSuffix)}</span>` : ""}
          </div>
          ${
              isShared
                  ? `<div class="calendar-share-label">${escapeHtml(i18n.translate("gateway.calendar.visibility_shared"))} ${renderInfoTooltip(i18n.translate("gateway.calendar.shared_calendar_local_color"), i18n.translate("ui.reuse.more_information"), `shared-calendar-${calendar.id}`)}</div>`
                  : `<div class="calendar-visibility-row">
            <p class="calendar-share-label">${escapeHtml(i18n.translate("gateway.calendar.visibility_heading"))}</p>
            <select id="calendar-edit-visibility">
              <option value="private"${isPrivate ? " selected" : ""}>${escapeHtml(i18n.translate("gateway.calendar.visibility_private"))}</option>
              <option value="public"${!isPrivate ? " selected" : ""}>${escapeHtml(i18n.translate("gateway.calendar.visibility_public"))}</option>
            </select>
          </div>`
          }
          ${shareControlsMarkup}
          ${
              isShared
                  ? ""
                  : renderReminderField({
                        i18n,
                        escapeHtml,
                        selectedOffsets:
                            calendar.defaultReminderOffsetsMinutes ?? [],
                        showDefaultTooltip: true,
                    })
          }
        </div>`;
            },
            closeProtection: false,
            actions: [
                {
                    id: "save",
                    label: i18n.translate("gateway.calendar.update_calendar"),
                    variant: "confirm",
                },
                ...(!calendar.isDefault
                    ? [
                          {
                              id: "delete",
                              label: i18n.translate(
                                  "gateway.calendar.delete_calendar",
                              ),
                              variant: "cancel",
                          },
                      ]
                    : []),
                {
                    id: "cancel",
                    label: i18n.translate("ui.reuse.cancel"),
                    variant: "cancel",
                },
            ],
            onOpen: (overlay, closePopup) => {
                if (calendar.visibility !== "shared") {
                    overlay
                        .querySelector("#calendar-open-share-popup")
                        ?.addEventListener("click", () => {
                            closePopup();
                            void openCalendarSharePopup({
                                calendar,
                                i18n,
                            });
                        });
                }
            },
            onAction: async (actionId, overlay) => {
                if (actionId === "delete") {
                    const confirmed = await openPopup({
                        title: i18n.translate(
                            "gateway.calendar.delete_calendar_confirm_title",
                        ),
                        body: `<p>${escapeHtml(
                            i18n.translate(
                                calendar.visibility === "shared"
                                    ? "gateway.calendar.delete_shared_calendar_confirm"
                                    : "gateway.calendar.delete_calendar_confirm",
                            ),
                        )}</p>`,
                        variant: "danger",
                        actions: [
                            {
                                id: "delete",
                                label: i18n.translate(
                                    "gateway.calendar.delete_calendar",
                                ),
                                variant: "cancel",
                            },
                            {
                                id: "cancel",
                                label: i18n.translate("ui.reuse.cancel"),
                                variant: "neutral",
                            },
                        ],
                    });
                    if (confirmed !== "delete") return false;
                    const res = await apiFetch(
                        `/api/v1/calendar/calendars/${encodeURIComponent(calendar.id)}`,
                        { method: "DELETE" },
                    );
                    if (!res.ok) {
                        showToast(
                            i18n.translate(
                                "gateway.calendar.delete_calendar_failed",
                            ),
                            "error",
                        );
                        return false;
                    }
                    await reloadState();
                    showToast(
                        i18n.translate(
                            "gateway.calendar.delete_calendar_success",
                        ),
                        "success",
                    );
                    refreshComposer();
                    return true;
                }
                if (actionId !== "save") return true;
                const isShared = calendar.visibility === "shared";
                const editedName = String(
                    overlay.querySelector("#calendar-edit-name")?.value ?? "",
                ).trim();
                const name = calendar.isDefault ? undefined : editedName;
                if (!calendar.isDefault && !name) return false;
                const color = calendarUi.normalizeHexColor(
                    overlay.querySelector("#calendar-edit-color")?.value,
                );
                const visibility = isShared
                    ? "shared"
                    : String(
                          overlay.querySelector("#calendar-edit-visibility")
                              ?.value ?? "private",
                      );
                const defaultReminderOffsetsMinutes = isShared
                    ? (calendar.defaultReminderOffsetsMinutes ?? [])
                    : getSelectedReminderOffsets(overlay);
                const normalizedCurrentReminderOffsets =
                    normalizeReminderOffsets(defaultReminderOffsetsMinutes);
                const hasCalendarChanges =
                    (name !== undefined && name !== calendar.name) ||
                    color !== calendarUi.normalizeHexColor(calendar.color) ||
                    visibility !== calendar.visibility ||
                    !areNumericListsEqual(
                        normalizedCurrentReminderOffsets,
                        normalizeReminderOffsets(
                            calendar.defaultReminderOffsetsMinutes ?? [],
                        ),
                    );
                if (!hasCalendarChanges) return true;
                const updatePayload = isShared
                    ? { name, color }
                    : {
                          ...(name !== undefined ? { name } : {}),
                          color,
                          visibility,
                          defaultReminderOffsetsMinutes:
                              normalizedCurrentReminderOffsets,
                      };
                const res = await apiFetch(
                    `/api/v1/calendar/calendars/${encodeURIComponent(calendar.id)}`,
                    {
                        method: "PATCH",
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify(updatePayload),
                    },
                );
                if (!res.ok) {
                    showToast(
                        i18n.translate(
                            "gateway.calendar.update_calendar_failed",
                        ),
                        "error",
                    );
                    return false;
                }
                await reloadState();
                showToast(
                    i18n.translate("gateway.calendar.update_calendar_success"),
                    "success",
                );
                refreshComposer();
                return true;
            },
        });
    }

    return { openCalendarEditPopup };
}
