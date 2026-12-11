# Resume SSO Verification

**Feature Branch:** feature-x-sso-tfa-handoff

## Continue The Issued Challenge

SSO accounts with TFA return to the normal login form to verify their existing challenge. Retry and Cancel handle interrupted sign-in without creating a session or resending email. Auth 2.2.26 supplies a short-lived HttpOnly continuation; X SSO 1.0.63 consumes its explicit login-page marker.

## Protect Pending Attempts

Expiry, atomic verification, cancellation, supersession and logout invalidate the appropriate server-owned attempt. Older tabs cannot cancel newer attempts or overwrite their cookie. Delayed browser work is scoped to its current form.

Study uses the available pane height beside the action dock, and the document scrollbar follows the active theme and appears only when content overflows.

## Keep Module Setup Available

Configure Adapters opens Administration without reporting the cancelled Marketplace refresh as an error. Meeting modules can verify a completed account deletion through Auth before removing meeting data. Sidebar menu labels share the same starting edge at every width, including wrapped labels.

## Check Shared Content Requirements

Share checks component-provided requirements before granting access to shared content. Each provider owns its prompts and validates the responses.

## Open Shared Meetings

Guests see any required checks before a link-password prompt. Once admitted, the meeting password and chat key are loaded automatically for the authorized room.

## Refresh the Selected Release Channel

A source refresh checks the selected release channel, or the installed channel when no channel has been selected. The catalog reads non-default channel metadata at the discovered commit. It retains existing entries and displays a warning when discovery fails.

## Keep Guest Pages Within Their Session Scope

Cancelling a share requirement during in-app navigation leaves the share page in its pending state. Guest sessions skip account snapshots, profile preferences, account navbar plugins, and server delivery of browser diagnostics.

## Keep Room Authorization Bound to Messages

The external-room authorization flow is unavailable while Messages is disabled. Re-enabling the adapter restores the hooks that providers still own.

## Restore sign-in controls after expiry

When a verification attempt expires, Retry restores the credential fields and configured single sign-on buttons.

## Keep the Share flow tied to the gateway

Share owns the content-loading flow. A failed bootstrap removes it, and re-enabling the gateway restores the flow with its active requirement hooks.

## Live Guest Sessions

Your shared session has ended. Sign in or register to keep using Cognis.

## Keep sign-in recovery usable

Retry restores credential sign-in when an expired verification attempt still has a required code field in the form. Auth withdraws its presentation capability whenever the gateway becomes inactive.

## Finish Guest Share Sessions

Share refreshes the provider catalog when a link asks for a requirement. The optional `onSubmitted` callback runs after the server accepts the responses, including when link-password entry is the next step. A guest opening a different link starts with fresh credentials. An ended live share offers Sign In and Register. Meeting chat and notifications show the generated guest name.

## Discover Guest Consent

The browser provider catalog includes enabled standalone providers that register flow hooks without publishing capability IDs. A directly opened share uses the session result from page authentication, so it checks consent once and passes the resolved content to the page.

## Keep consent in the share flow

Share returns HTTP 202 with pending requirements. A consent prompt is an expected step in opening a share.

## Restore the account on cancellation

If navigation cancels a pending guest keyring activation, Share ends the temporary keyring and restores the previous credentials while the cancelled attempt still owns them. A newer session retains its credentials.

## Return guests to Dashboard

Return to Dashboard requests the Dashboard page so its existing server-side redirect can open Sign In for guests.

## Move sign-in help beside the heading

The Sign-in page opens its guide from the same question-mark button used in the page shell.

## Review consent before creating an account

Registration opens the document-by-document consent dialog from Create Account. Cancelling leaves the form available without creating an account.

## Check usernames before consent

Registration validates the proposed username before opening consent and tells the user when they need to choose a different one. The Registration gateway checks signup policy and username availability through its staged preflight flow.

## Expand the sign-in guide

Open Sign-in Help from the top-right of the Login panel. The guide includes registration and single sign-on when the respective controls are available.

## Scroll error pages only when needed

The error view sizes to its content. Long messages scroll with the document.

## Scope the signup checks to their gateways

Registration owns the preflight flow and restores it on re-enable. Auth publishes the username check as a versioned capability for extensions.

## Keep Sign-in Help available

Leaving Login during setup releases its page resources so Sign-in Help can open when the page is revisited.

## Commits

- [0e14cb6](https://github.com/Cognis-Labs-HQ/Cognis/commit/0e14cb64c42f3c5ae96710fdd1ae404db6875aed)
- [179b66a](https://github.com/Cognis-Labs-HQ/Cognis/commit/179b66ae334ffbda6a40877b39c5fa08b7005391)
- [6c07f0e](https://github.com/Cognis-Labs-HQ/Cognis/commit/6c07f0e711d0e2123a32602e13e6e4e35b935aa0)
- [ac1b45e](https://github.com/Cognis-Labs-HQ/Cognis/commit/ac1b45e4d85ad423630b2c848ca2788f5c2f40bf)
- [091f65b](https://github.com/Cognis-Labs-HQ/Cognis/commit/091f65b1e729d3fda6f2828fb97beb6b4132b55e)
- [f2bd043](https://github.com/Cognis-Labs-HQ/Cognis/commit/f2bd0437d74923d773d408a4b12e31f7fb180eee)
- [556d53f](https://github.com/Cognis-Labs-HQ/Cognis/commit/556d53fb9bdf0fd1132c0b5b4d8e2261fa32a054)
- [256fb40](https://github.com/Cognis-Labs-HQ/Cognis/commit/256fb409621c15bf1a27603f7ff9aea84f49f442)
- [cdf759a](https://github.com/Cognis-Labs-HQ/Cognis/commit/cdf759a00ac22fc2461e818018a08cd20be855ef)
- [d3c5221](https://github.com/Cognis-Labs-HQ/Cognis/commit/d3c5221109dc4b199ec003562704f237b2101d35)
- [10f3cae](https://github.com/Cognis-Labs-HQ/Cognis/commit/10f3cae0e7f8902bcc7b506089421dd098e86500)
- [2925f78](https://github.com/Cognis-Labs-HQ/Cognis/commit/2925f78f32d23a988fbbd2b529a508026c3e60fc)
- [f96cff5](https://github.com/Cognis-Labs-HQ/Cognis/commit/f96cff5eb73d61462dbccd7efd61edd82de2d9e4)
- [51c0483](https://github.com/Cognis-Labs-HQ/Cognis/commit/51c0483e9b192428b8a8ea45258fb83ecb615278)
- [d9b6df2](https://github.com/Cognis-Labs-HQ/Cognis/commit/d9b6df2ea120e211ee1b298af3b8f1dd0042d4a8)
- [eef8e0a](https://github.com/Cognis-Labs-HQ/Cognis/commit/eef8e0aae227e5054ddf0bef1a231868fe80db4a)
- [d59a914](https://github.com/Cognis-Labs-HQ/Cognis/commit/d59a9148b54f373e1762168b58c6abc532c73e7f)
- [3b3c8b7](https://github.com/Cognis-Labs-HQ/Cognis/commit/3b3c8b7d6004f8d0297896687601a5e4f399ab7b)
- [119d48d](https://github.com/Cognis-Labs-HQ/Cognis/commit/119d48d1b99f1710893cfbb15cf3bc8319cf3d77)
- [401a1a9](https://github.com/Cognis-Labs-HQ/Cognis/commit/401a1a98100a5dbef83d194a836a721cf1fb39ff)
- [8b9ca6e](https://github.com/Cognis-Labs-HQ/Cognis/commit/8b9ca6ee9d4aebf9d75dfd0ff7bcba5131653e96)
- [a749e50](https://github.com/Cognis-Labs-HQ/Cognis/commit/a749e50708d865d7cb88f132235c6987c9320c14)
- [9d565da](https://github.com/Cognis-Labs-HQ/Cognis/commit/9d565da5e2d202e5f004cd403cf0bb875521ccf4)
- [11f3371](https://github.com/Cognis-Labs-HQ/Cognis/commit/11f33718f3fff4e4099d3be7d4b9fc34a98fb9c6)
- [ff23640](https://github.com/Cognis-Labs-HQ/Cognis/commit/ff23640e4d405cd78a5f71e568cb22797817c15b)
- [e0f7f7e](https://github.com/Cognis-Labs-HQ/Cognis/commit/e0f7f7e6a2055e0be1f8fecda3723d5be74e2ed2)
- [902bbd1](https://github.com/Cognis-Labs-HQ/Cognis/commit/902bbd1215e7ffb54dbb6ee6f80ce00d780c1d30)
- [7c0402e](https://github.com/Cognis-Labs-HQ/Cognis/commit/7c0402e1af0f61f11bca93ef57c7657f42510a8c)
- [dcf6c3d](https://github.com/Cognis-Labs-HQ/Cognis/commit/dcf6c3d59378ddadc2a80381aec90351cc06a8a6)
- [2585f95](https://github.com/Cognis-Labs-HQ/Cognis/commit/2585f95175404a374fb8203f23d8e4e321196a40)
- [ebf008b](https://github.com/Cognis-Labs-HQ/Cognis/commit/ebf008b9c75e85cb807aff4be048c4c33f89a9ce)
- [8d03185](https://github.com/Cognis-Labs-HQ/Cognis/commit/8d03185be01b96351ccb6cabc28c7bd292b13d2d)
- [31e142d](https://github.com/Cognis-Labs-HQ/Cognis/commit/31e142da81b443df1e5b8c258eccd9b4956f2ac6)
- [9269fcb](https://github.com/Cognis-Labs-HQ/Cognis/commit/9269fcba3d2750ad939cd7f5274ecafef067f85d)
- [68f6536](https://github.com/Cognis-Labs-HQ/Cognis/commit/68f6536a01136866d44aaa60393f7f9ef809aeac)
- [7c3259f](https://github.com/Cognis-Labs-HQ/Cognis/commit/7c3259f8aa98135529a8a80253c9bf87775205b6)
