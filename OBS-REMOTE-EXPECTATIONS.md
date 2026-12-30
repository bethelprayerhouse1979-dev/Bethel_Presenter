# OBS Remote: expectations

Status: implemented in source for 0.7.1. Simulated OBS and disposable-profile
tests have passed; actual OBS Studio and a real broadcast remain unverified.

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
- Clicking the control opens a larger quick-control surface; dragging moves it.
- The expanded quick control should show all scenes for quick switching and
  allow Studio Mode to be enabled or disabled.
- Keep this surface focused on scenes, Studio Mode and preparing Preview.
  Other settings belong on the full OBS page.
- Keep Bible and Songs usable; the control should not obscure important
  navigation or Live actions.

## Implemented behavior and limits

- Find OBS checks the local OBS WebSocket configuration for `server_port`, and
  probes that port and the entered port on this PC. It probes up to four local
  private /24 networks only on the entered port. Reading a configuration file
  does not prove a running server exists: discovery requires a WebSocket reply.
  Configurations in other locations or formats need a manually entered port.
- OBS 28+ authentication is supported. A remembered password is protected by
  Windows secure storage, associated with its address and excluded from Presenter
  backups. The WebSocket transport is unencrypted; use a trusted network.
- The full page offers scenes, Studio Mode, screenshots, stream and recording,
  virtual camera, transition, audio volume/mute, source visibility and health.
  It does not expose all OBS functions, including scene editing and filters.
- Pictures update about once per second while the page is open and can be
  refreshed manually. These are scene screenshots without audio or transitions,
  not a continuous monitor or proof of the actual broadcast.
- With Studio Mode on, scene selection changes Preview; Transition sends
  Preview to Program. With it off, scene selection changes Program immediately
  without confirmation. Presenter checks the current mode before sending a scene command; OBS does not
  offer an atomic mode-and-scene operation, so simultaneous changes in OBS can
  still race. Check OBS directly before broadcasting.
- The quick tab snaps to the left, right or bottom edge below the service bar;
  its position is saved locally. Clicking opens the inward-facing panel; drag
  moves it. The panel includes keyboard-accessible edge choices. It can cover
  workspace content and may be closed with Escape, the close button, or an
  outside click. An outside click also activates the underlying control.
- In Studio Mode, Restart Preview sources walks enabled Preview scene items,
  including nested scenes and groups, and requests restart for FFmpeg or VLC
  media inputs and refresh for browser inputs. It does not transition or restart
  the stream. Cameras, captures and other inputs are reported as unsupported.
  Presenter checks the Live scene graph, including hidden items, and skips known
  shared inputs. It rechecks before each source and reports partial results.
  Browser refresh support and cache behavior depend on OBS and the source.
  OBS offers no atomic graph-check-and-restart operation; scene changes or
  indirect sharing, captures, global audio or external dependencies can still
  affect Live. Test with the actual OBS setup before use.
- Stream start/stop and stopping recording or the virtual camera require
  confirmation. Audio and source changes may affect the live broadcast
  immediately, even in Studio Mode. Changes made in OBS are reflected through
  events. On disconnection, the live details clear and eligible connections retry.
