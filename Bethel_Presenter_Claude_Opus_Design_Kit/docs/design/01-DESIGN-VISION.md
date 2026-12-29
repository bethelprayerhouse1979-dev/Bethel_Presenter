# 01 — Design Vision

## 1. Product character

Bethel Presenter should feel like a carefully art-directed worship presentation tool: calm, reverent, warm, premium, dependable, and immediately understandable under live-service pressure.

The dashboard is not a generic SaaS admin panel. It is the launch surface for the operator's most frequent presentation tasks. The visual language should communicate:
- **Trust:** stable layout, clear statuses, predictable actions.
- **Warmth:** ivory, burgundy, muted gold, botanical details, soft landscape painting.
- **Clarity:** strong card hierarchy, short labels, consistent iconography.
- **Craft:** restrained editorial typography and cinematic but controlled artwork.
- **Operational confidence:** output status and Start Output remain unmistakable.

## 2. Artistic direction

Use an editorial composition that combines:
1. A warm ivory canvas.
2. A deep wine/burgundy card family.
3. A narrow, atmospheric branding panel on the left.
4. A structured grid of large feature cards and smaller utility cards.
5. Botanical linework and foliage as framing details, not clutter.
6. Watercolour hills as a quiet lower-edge transition.
7. Gold as a small highlight, never as a dominant fill.

The dashboard should look designed, not decorated. Every leaf, glow, line, image and border must support hierarchy.

## 3. Visual hierarchy

Priority order:
1. Application toolbar and output state.
2. Main feature actions: Bible and Songs.
3. Secondary feature actions: Announcements, Media, Stage View.
4. Operational utilities: Presenter Remote, OBS Remote, Stream Overlays & Mirror.
5. Supporting utilities: Chat, User Management, Settings.
6. Branding panel and Scripture.

The most important action should be visually obvious without being the loudest object on the screen.

## 4. Reference composition

At a wide desktop viewport:
- Top toolbar spans the full width.
- Left branding panel occupies roughly 19–21% of the content width.
- Right workspace occupies the remaining 79–81%.
- Main feature row has two wide cards.
- Secondary row has three cards.
- Utility row uses a flexible 3–5 column arrangement, with Chat and User Management stacked in one column.
- Settings remains visible in the far-right utility area when width permits.

Use CSS Grid with named areas or explicit grid placement. Avoid manually positioned cards.

## 5. Mood and restraint

Use:
- warm window light,
- soft amber highlights,
- burgundy velvet / wine shadows,
- antique gold details,
- botanical olive and muted leaf green,
- cream paper textures,
- subtle painterly landscape.

Avoid:
- neon purple,
- pure black as the main dark surface,
- harsh drop shadows,
- glossy glassmorphism,
- excessive gradients,
- random floating decorations,
- large crosses or religious stock clichés,
- visual noise behind text,
- over-saturated gold,
- AI-generated text inside artwork.

## 6. Design integrity

Artwork must never be responsible for conveying essential UI labels, statuses or actions. Text, icons, focus states, controls and card interactions remain HTML/React elements. Artwork is a background or supporting image only.

## 7. Design success criteria

A successful result:
- feels recognisably Bethel Presenter,
- is readable at normal desktop viewing distance,
- remains balanced in both themes,
- preserves all existing actions,
- can be resized without overlap,
- uses a consistent image family,
- has no accidental image text,
- has clear hover, focus, active, disabled and loading states.
