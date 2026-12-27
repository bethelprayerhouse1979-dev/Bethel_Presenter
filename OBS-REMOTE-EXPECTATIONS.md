# OBS Remote: expectations

Status: requested future feature; not implemented or tested.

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
- The request is for all practical OBS options; the exact supported controls,
  OBS versions and boundaries still need to be agreed before implementation.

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

## Details to decide before implementation

- What automatic discovery should cover: OBS on the same computer, other
  computers on the local network, or both; and what manual host/address
  fallback is needed.
- How WebSocket authentication, password storage and connection security
  should work. Do not put credentials in backups, logs or exports.
- Which OBS actions beyond scenes, live preview and Studio Mode belong on the
  full page, including whether streaming and recording controls are wanted.
- In Studio Mode, whether a quick scene choice changes Preview or Program,
  and how transitions to the live Program output should be handled.
- How the live preview should behave when unavailable or disconnected, and
  the acceptable performance and refresh rate.
- The floating control's exact placement, drag behavior, persistence and
  keyboard/accessibility behavior.
- Appropriate confirmations and clear feedback for actions that change a live
  broadcast, and behavior when OBS disconnects or changes outside Presenter.
