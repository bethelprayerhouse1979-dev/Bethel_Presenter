# Prompt 03 — Feature cards, utility cards and artwork

Read:
- `docs/design/04-COMPONENT-SPECIFICATION.md`
- `docs/design/06-ART-DIRECTION-AND-ASSETS.md`
- `docs/design/09-RESPONSIVE-AND-ACCESSIBILITY.md`

Implement the card system and integrate supplied artwork assets.

Cards:
- Bible
- Songs
- Bethel Announcements
- Media
- Stage View
- Presenter Remote
- OBS Remote
- Stream Overlays & Mirror
- Chat
- User Management
- Settings

Requirements:
- Reuse existing destinations and actions.
- Do not invent service state.
- Use a consistent component system without making every card identical.
- Large feature cards may use image-backed composition.
- Utility cards may use simpler artwork and tighter layouts.
- Keep text in safe zones.
- Use explicit image crop positions.
- Do not bake titles or descriptions into images.
- Include hover, focus, pressed, disabled and loading states where relevant.
- Verify all artwork paths in development and packaged builds.

Do not add image assets from unlicensed sources. Report missing assets and use clearly marked temporary placeholders only if needed for local layout testing.

Run checks and stop for review.
