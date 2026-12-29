# 06 — Art Direction and Asset Production

## 1. Asset philosophy

The reference look depends heavily on art direction. A strong React layout with random stock images will not reproduce it. Build a coherent artwork family.

All artwork should:
- share a warm cinematic colour grade,
- have consistent contrast and grain,
- use believable physical materials,
- reserve a quiet text-safe region,
- avoid embedded lettering,
- avoid fake UI or logos,
- avoid distorted hands, instruments or equipment,
- use realistic perspective and intentional lighting.

## 2. Asset list

| Asset ID | Card | Subject | Composition |
|---|---|---|---|
| `dashboard-bible-light` | Bible | Open Bible on burgundy cloth | Book weighted right; clean left text zone |
| `dashboard-bible-dark` | Bible | Same scene, deeper wine lighting | Same camera angle and crop |
| `dashboard-songs-light` | Songs | Piano keyboard and sheet music | Keyboard leads from left to right; paper on far right |
| `dashboard-songs-dark` | Songs | Same scene, deeper warm shadows | Keep sheet music readable as texture, not text |
| `dashboard-announcements-light` | Announcements | Cream envelope, burgundy wax seal, leaves | Object weighted right |
| `dashboard-media-light` | Media | Professional camera and landscape prints | Camera lens right-centre |
| `dashboard-stage-light` | Stage View | Empty church stage, microphone, warm spotlights | Stage equipment on right, text-safe left |
| `dashboard-remote-light` | Presenter Remote | Burgundy smartphone on cream surface | Phone right side, diagonal angle |
| `dashboard-obs-light` | OBS Remote | Compact production control surface | Buttons on right, no visible brand names |
| `dashboard-overlays-light` | Overlays & Mirror | Desktop monitor with abstract landscape preview | Monitor right-centre |
| `dashboard-chat-light` | Chat | Minimal message bubbles / device scene | Keep text zone open |
| `dashboard-users-light` | User Management | Two devices / admin concept | Devices weighted right |
| `dashboard-settings-light` | Settings | Refined brass dial on stone / paper | Dial right, quiet left |

## 3. Image generation prompts

Use these as prompt starting points. Generate artwork without text, logo, icons, UI labels or watermarks.

### Bible
“Premium cinematic still-life photograph for a refined Christian presentation software dashboard, an open well-loved Bible resting on deep burgundy velvet, warm golden window light falling across the pages, subtle amber highlights, elegant dark wine background, realistic paper and cloth texture, editorial product photography, subject placed on the right half, left third intentionally dark and uncluttered for white interface text, no readable text, no lettering, no logo, no hands, no watermark, wide 16:7 composition.”

### Songs
“Cinematic editorial photograph of a grand piano keyboard extending diagonally through the frame with a single sheet music page near the far right, warm amber stage light, deep burgundy and walnut tones, elegant worship music atmosphere, realistic keys and paper, subject concentrated on right side, left third dark and quiet for UI text, no readable notation, no lettering, no logo, no watermark, wide panoramic composition.”

### Announcements
“Luxury editorial still life, cream stationery envelope with a deep burgundy wax seal, delicate olive leaves and botanical sprigs, warm ivory paper background, soft natural window light, subtle antique gold details, objects arranged on right side with generous clean cream space on left for UI text, realistic paper grain, no writing, no lettering, no logo, no watermark, wide composition.”

### Media
“Premium cinematic still-life of a professional mirrorless camera and a few landscape photographic prints on deep burgundy velvet, warm amber highlights, realistic lens glass, camera placed toward right side, left third dark and uncluttered for UI text, no brand logo, no readable text, no watermark, wide composition.”

### Stage View
“Empty elegant church stage photographed cinematically, one microphone stand and subtle stage equipment toward the right, warm amber spotlights and gentle haze, deep burgundy shadows, quiet dramatic atmosphere without people, left side darker and uncluttered for UI text, no cross, no logo, no lettering, no watermark, wide panoramic composition.”

### Presenter Remote
“Premium product photograph of a modern smartphone with a refined burgundy screen, resting at a diagonal on warm ivory stone or paper, soft warm studio light, phone placed on the right half, clean cream text-safe area on the left, realistic reflections, no visible brand, no text, no logo, no watermark, wide composition.”

### OBS Remote
“Cinematic editorial product photograph of a compact live production control surface with illuminated tactile buttons in restrained amber, muted rose and burgundy, viewed at a slight angle, device on the right side, dark wine text-safe area on the left, no readable labels, no logo, no watermark, wide composition.”

### Stream Overlays & Mirror
“Elegant desktop monitor displaying an abstract warm landscape gradient with no text, placed on a refined desk, deep burgundy and warm ivory palette, soft amber light, monitor on right side, clear dark text-safe area on left, realistic editorial product photography, no brand, no lettering, no watermark, wide composition.”

### Chat
“Minimal premium still life representing team communication, two tasteful message cards and a small device on warm ivory surface, muted burgundy and antique rose accents, soft light, objects placed on right side, clear cream text-safe area on left, no readable writing, no logo, no watermark, wide composition.”

### User Management
“Premium editorial still life of two modern devices arranged on warm ivory stone, burgundy screens, subtle gold details, soft warm light, devices weighted to the right, left side clear for interface text, no visible brand, no lettering, no watermark, wide composition.”

### Settings
“Refined macro product photograph of an antique brass control dial resting on warm ivory stone with a deep burgundy background, warm directional studio light, tactile brushed metal, dial placed on right side, left side clean and quiet for UI text, no lettering, no logo, no watermark, wide composition.”

## 4. Export specifications

Preferred:
- Format: WebP for raster artwork; PNG when transparency is required.
- Use SVG for logos and simple vector ornaments.
- Export at 2× the largest expected CSS render dimensions.
- Keep source files in a design source folder outside the production bundle if they are large.
- Optimise raster assets; avoid multi-megabyte files for every card.
- Use consistent naming and avoid spaces in filenames.

Suggested sizes:
- Large feature artwork: 1800 × 700 px.
- Secondary feature artwork: 1400 × 760 px.
- Utility artwork: 1200 × 800 px.
- Small botanical transparent overlays: 1000–1600 px on the long edge.
- Logo SVG: vector, with clear-space and minimum-size rules.

These are working export targets. Derive final sizes from actual CSS card dimensions and device scale.

## 5. Crop and safe zones

- Reserve the left 32–40% for card text where text is left-aligned.
- Keep the main subject outside the title and description safe zone.
- Set `object-position` explicitly per image.
- Test the same asset at all supported viewport sizes.
- Avoid CSS stretching. Use `object-fit: cover`.
- Do not let the image crop remove the key subject.

## 6. Botanical and landscape decoration

Use separate transparent assets:
- top-left foliage,
- small corner leaves,
- lower landscape strip,
- optional subtle floral detail.

Keep decorative assets behind the text layer. Use low visual contrast and avoid placing leaves behind small text. The botanical elements should frame the brand panel, not become a border around every card.

## 7. Asset quality review

Reject assets with:
- misspelled or gibberish text,
- malformed piano keys or camera controls,
- distorted Bible pages,
- implausible equipment,
- inconsistent lighting,
- obvious repeated AI textures,
- visible watermarks,
- accidental religious symbolism not requested,
- an image focal point directly behind the text.
