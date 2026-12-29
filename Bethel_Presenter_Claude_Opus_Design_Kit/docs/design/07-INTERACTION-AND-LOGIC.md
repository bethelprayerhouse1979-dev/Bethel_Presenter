# 07 — Interaction and Logic Specification

This document describes expected UI behaviour. The actual implementation must connect to existing repository services and state. Claude must not invent backend logic.

## 1. Interaction principles

- A card is an action surface only if it has a real action.
- Every interactive element has hover, focus, pressed and disabled states.
- Avoid nested click targets that cause double activation.
- Prevent duplicate requests while an action is in progress.
- Show meaningful feedback when an operation fails.
- Keep visual state synchronised with real service state.

## 2. Dashboard feature mapping

| Feature | User intent | UI behaviour | Integration rule |
|---|---|---|---|
| Bible | Open Scripture presentation | Activate Bible destination | Use existing route/action |
| Songs | Prepare worship lyrics | Activate Songs destination | Use existing route/action |
| Announcements | Present announcement slides | Open announcement workflow | Preserve existing data source |
| Media | Browse images/videos/backgrounds | Open media workflow | Preserve existing media service |
| Stage View | Display stage information | Open stage view controls | Preserve existing stage output |
| Presenter Remote | Control from phone | Show actual remote status / open config | Use existing remote service |
| OBS Remote | Control OBS scenes | Show connection state / open controls | Use existing OBS integration |
| Overlays & Mirror | Manage overlays and mirror | Open existing overlay workflow | Preserve output routing |
| Chat | Review approved team messages | Open chat view | Preserve access rules |
| User Management | Approve devices / manage groups | Open management view | Preserve permission checks |
| Settings | Configure app | Open settings | Preserve settings model |

## 3. Output lifecycle

Expected visible states:
- `closed`
- `starting`
- `open`
- `stopping`
- `error`

The dashboard should display the state returned by the existing output subsystem. Do not assume a successful start because the button was clicked.

During `starting`:
- disable repeated Start Output clicks,
- show a clear progress state,
- retain the previous known status until confirmed or show “Starting…”,
- handle timeout or error through existing error handling.

During `open`:
- show output open status,
- expose the correct stop action if the product supports it,
- do not show a false “closed” badge.

During `error`:
- show a concise message,
- allow retry only if safe,
- preserve diagnostic detail in the existing logging system.

## 4. Presenter Remote

Display:
- actual service enabled/disabled state,
- connection / availability state if available,
- optional endpoint or QR action only if already implemented.

Do not conflate:
- remote feature enabled,
- server running,
- phone connected,
- phone authorised.

These are different states and should not be collapsed into one green indicator.

## 5. OBS Remote

Display the actual OBS connection state. Distinguish:
- disconnected,
- connecting,
- connected,
- connection error.

Only show scene controls when the existing service reports that the connection is ready and the current user is allowed to control it.

## 6. Chat and user management

- Show unread counts only when backed by real data.
- Keep approval state and permissions from the existing backend.
- Do not expose private messages or user information in dashboard previews.
- Ensure actions are permission-checked by the existing service, not merely hidden in UI.

## 7. Theme and navigation

- Theme switch should update the whole dashboard.
- Navigation active state should derive from the current route or existing navigation state.
- Theme changes must not cause route changes.
- Do not add a second navigation state store.

## 8. Error and empty states

Each data-driven card should have a considered empty or error state:
- no connection,
- no content yet,
- permission unavailable,
- service loading,
- service unavailable.

Use existing toast, modal or notification patterns where available. Do not introduce a new notification framework without approval.

## 9. Analytics and logging

Do not add telemetry by default. Use the existing application logging system for technical failures. Never log secrets, tokens, personal message contents or private user data.
