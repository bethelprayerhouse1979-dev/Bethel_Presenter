# 04 — Component Specification

The names below are conceptual. Map them to existing components after the repository audit. Do not create duplicate components if equivalents exist.

## 1. DashboardPage

Responsibility:
- Compose toolbar, branding panel and dashboard workspace.
- Read existing app state through established hooks/store.
- Remain a layout component, not a second business-logic layer.

Must not:
- Directly call Electron APIs.
- Duplicate IPC logic.
- Own OBS or output service implementation.

## 2. AppToolbar

Contains:
- Menu control.
- Brand mark / wordmark.
- Existing navigation.
- Theme control.
- Output status.
- Start/Stop output action.
- Overflow menu.

States:
- normal,
- navigation active,
- output closed,
- output starting,
- output open,
- output stopping,
- output error,
- action disabled.

## 3. BrandingPanel

Contains:
- Brand label.
- Scripture statement.
- Reference.
- Decorative artwork.

Use semantic text in React, not baked into the image. Support both themes using dedicated artwork variants or controlled overlays.

## 4. FeatureCard

Suggested data contract:
```ts
type FeatureCardProps = {
  title: string;
  description: string;
  icon: React.ReactNode;
  artwork?: string;
  theme: "light" | "dark";
  onActivate: () => void;
  disabled?: boolean;
  ariaLabel?: string;
};
```

The actual project may use a different prop pattern. Adapt rather than forcing this exact interface.

Cards:
- Bible — read and present Scripture.
- Songs — prepare lyrics and lead worship.
- Announcements — website posts as readable slides.
- Media — images, videos and backgrounds.
- Stage View — words, timer and messages for the stage.

Each card must invoke its existing destination or action.

## 5. UtilityCard

Cards:
- Presenter Remote.
- OBS Remote.
- Stream Overlays & Mirror.
- Chat.
- User Management.
- Settings.

Utility cards may have:
- status label,
- connection indicator,
- secondary action,
- badge,
- compact mode.

Do not make a card appear connected merely because its UI toggle is on. The displayed state must come from the real service state.

## 6. IconButton / ArrowButton

- Use the icon library already installed.
- Do not use emoji as primary UI icons.
- Provide tooltip or accessible name for icon-only controls.
- Use consistent stroke weight and size.
- Keep the arrow as a navigation affordance, not a decorative symbol with no action.

## 7. ThemeToggle

- Controlled by the existing theme state.
- Must not introduce a second independent theme state.
- Persist only using the application's established persistence mechanism.
- Avoid flash of the wrong theme on startup if the current app supports early theme restoration.

## 8. Card interaction states

| State | Visual response |
|---|---|
| Default | Normal border and artwork |
| Hover | Slight lift / border emphasis |
| Focus | Strong visible focus ring |
| Pressed | Brief pressed feedback |
| Disabled | Muted appearance and no action |
| Loading | Spinner/progress, prevent duplicate action |
| Error | Clear inline message or toast using existing system |

## 9. Component boundaries

Keep presentational components free from:
- direct filesystem access,
- direct Node APIs,
- raw IPC channel strings,
- OBS service orchestration,
- persistence implementation.

Use existing hooks, services or typed preload bridge.
