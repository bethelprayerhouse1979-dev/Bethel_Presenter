# OBS Remote: expectations

Status: implemented in source and checked against a simulated OBS server. Not yet
verified with actual OBS Studio.

OBS Remote is for controlling OBS Studio from Bethel Presenter. It is
separate from the existing Presenter OBS browser outputs and Projector Mirror,
which send presentation content to OBS.

## Home and connection

- Provide an OBS entry point on Home, alongside Bible and Songs.
- Help the operator find an OBS WebSocket connection automatically, identify
  the port, and allow the operator to enter the port and connect.
- Show the connection state clearly, including when OBS is unavailable or
  disconnected. Do not present an unverified connection as successful.
- Keep the connection workflow practical for an operator during a service.

## Full OBS page

- Provide a dedicated OBS page, comparable in accessibility to the Bible and
  Songs pages, for comprehensive OBS controls and settings.
- Show the available scenes and allow the operator to switch them, including
  the scenes used at the start and end of a service.
- Show a preview of the current live output and support OBS Studio Mode.
- Make other OBS controls and settings available on this page rather than
  crowding the compact control described below.
- The request is for all practical OBS options. The decisions below list what is
  included so far.

## Compact control over Bible and Songs

- While OBS is active, offer a small floating pull-over control over the Bible
  and Songs workspaces.
- Clicking or dragging the control should open a larger quick-control surface.
- The expanded quick control should show all scenes for quick switching and
  allow Studio Mode to be enabled or disabled.
- Keep this surface limited to scene switching and Studio Mode. Other settings
  belong on the full OBS page.
- Keep Bible and Songs usable; the control should not obscure important
  navigation or Live actions.

## Decisions made in the first implementation

These are working defaults and can be changed.

- Discovery runs only when the operator chooses **Find OBS**. It checks this
  computer, then up to four joined private /24 networks, on the entered port. An
  address and port can always be entered by hand.
- The OBS challenge-response login is used, so the password is not sent as plain
  text. A remembered password is encrypted by Windows secure storage and tied to
  its address. It is not included in backups, logs or exports.
- The full page also has streaming, recording, virtual camera, transitions, audio
  levels, source visibility and OBS health. OBS profiles, scene collections,
  filters, replay buffer, hotkeys and scene editing are not included.
- In Studio Mode a scene choice changes Preview only; a separate Transition
  button sends it to Program. If Studio Mode changed in OBS meanwhile, the choice
  is refused instead of reaching the broadcast.
- Pictures are still images refreshed about once a second while the full page is
  open. They show a message when unavailable.
- The compact control is a tab in the right page margin, shown only while OBS is
  connected or reconnecting. It opens by click, keyboard or dragging inward, and
  closes with its button or Escape. Its position is fixed. While open it covers
  part of the right-hand column, so close it before using what is beneath.
- Starting or stopping the stream, and stopping the recording or virtual camera,
  asks for confirmation. Scene changes do not, to keep them quick.
- Changes made in OBS appear in Presenter. When the connection is lost, live
  details are cleared and Presenter retries; it does not retry after a rejected
  password or when OBS disconnects it on purpose.
