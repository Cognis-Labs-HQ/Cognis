# Usage

Practical procedures for Messages.

## Prerequisites

Sign in; encrypted rooms also require access to your account keyring.

## Examples

Create a room, choose recipients, write a draft, inspect Preview and send. Save repeated wording as a template when useful.

Import `uiCtx`, require `social:messagesUiClient`, and call `listRoomMessages(roomId, options)`, `openPrivateRoom(payload, options)`, or `sendRoomMessage(roomId, payload)` from browser code.

Choose **Share Message** on a message you wrote and create a link. Anyone with the link can read that message, whether signed in or visiting as a guest.

Choose **Share Room** beside **Leave Room** to share a snapshot of up to 50 recent messages. The room’s other active members and the authors of the included messages must approve. Copy the link once the request is approved.

## Expected Results

Acknowledged messages appear in the room history. Drafts survive resizing; encrypted drafts clear after acknowledgement or durable queuing.

## Troubleshooting

Check membership and keyring access. Offline opening requires prepared assets and a cached room; uncached histories need a connection.
