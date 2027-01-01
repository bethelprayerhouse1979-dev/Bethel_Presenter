# Bethel Presenter: implementation handoff

Current target: private, offline-first Windows x64 presenter. This file is the
current handoff and task list; [README.md](README.md) is the user guide and
[DESIGN.md](DESIGN.md) records the longer discussion and historical proposals.
Where old proposals conflict, this handoff and the current code take priority.

## Current output, schedule and remote follow-up

- Service Order, Bible quick jump and word search, phone output controls and
  output recovery are implemented in source, with automated tests against
  disposable profiles. No installer has been built with them.
- [ ] Rehearse a whole service from Service Order with the real projector and
  OBS, including announcements with images and the assigned videos.
- [ ] On actual phones, check the bottom control bar (screen sizes, browser
  toolbars, on-screen keyboard), search speed over Wi-Fi and two Control phones
  used together. Review which approved devices should keep Control.
- [ ] Restore output after switching the laptop off during a slide, with the
  projector connected, disconnected and moved to another port.
- Other ideas are in [FUTURE-FEATURES.md](FUTURE-FEATURES.md).
- Stage View is implemented in 0.7.4. Validate third-screen detection and
  unplug/reconnect, readability at real viewing distances, physical phones,
  actual Wi-Fi and coexistence with projector, Chat and OBS before service use.
  Link access reuses Remote approvals and unencrypted HTTP.
- The unsigned 0.7.4 installer was built from locally cached tools, verified
  against the tested build, and was not installed or launched.
- User Management scrolling was corrected in 0.7.3. A disposable-profile test
  checks mouse-wheel and keyboard access to group creation at 1224 x 728.
  The unsigned installer was built and verified but not installed or launched.
- Group Chat and User Management are implemented in source for 0.7.2.
  Validate physical phones, access approvals, reconnects, screen sizes and
  coexistence with a real OBS setup before service use. Local HTTP is not
  encrypted; background push and read/delivery guarantees are not implemented.
- The unsigned 0.7.2 installer and targeted validation details are recorded in
  [README.md](README.md); the finished installer has not been installed or run.
- OBS Studio control is implemented in source for 0.7.1; see
  [OBS Remote expectations](OBS-REMOTE-EXPECTATIONS.md). It is separate from
  the existing Presenter OBS browser outputs and Projector Mirror.
- The unsigned 0.7.1 test installer and its verification details are recorded
  in [README.md](README.md). It has not been installed or run.
- [ ] Validate OBS Remote against real OBS Studio, including local custom-port
  discovery, scene safety, movable-tab placement, screenshots, audio, stream,
  Preview source restarts and shared/nested sources, source changes and
  reconnects. Simulated OBS is not broadcast verification.
- Implemented in source: neutral song selection, two-press Enter, dismissible
  song messages, phone Schedule drawer and a separate device-access section.
- Implemented in source: user-selected schedule files, preview/confirmation,
  missing song blocking and stable website identities. Existing in-app saved
  schedules are removed only after confirmation; existing backups are untouched.
- Implemented in source: screen-free OBS/Remote Live, adding a projector with
  confirmation and continuing screen-free if the projector disconnects.
  Projector Mirror is unavailable without a projector window.
- Implemented in source: independent reference fitting and vertically centred
  single-language / stacked bilingual OBS regions, with side-by-side optional.
  Existing applied configurations remain unchanged.
- Implemented in source: a URL-only remote QR for non-loopback addresses;
  manual address entry remains available. Physical phone scanning is unverified.
- Validate the completed build on real phones, OBS and projector, including
  reference readability, narrow artwork, Wi-Fi reachability and failures.
- Compact Songs headers, rows and previews and safe post-double-click Live
  focus are implemented and have focused tests. Check them on the target laptop.
- Overlapping remote actions, settings changes and revocation were exercised
  with delayed controller replies. Output settings still cross the
  controller-renderer boundary and are not atomic with the final projection;
  broader concurrency and delayed output acknowledgements remain open.
- Mirror can retain a stale frame after connection loss; its monitor must be
  watched separately. Differently shaped browser sources keep the picture's
  aspect ratio and have transparent margins; verify this in actual OBS.
- Website interoperability with the real hosted service, physical hardware,
  accessibility and older-PC compatibility remain unverified. Optional remote
  screen wake, HTTPS and device auto-discovery remain future work.
- Windows media metadata replacement now uses the same bounded atomic-rename
  retry as song storage. Tests simulate transient and persistent locks and
  confirm old data remains intact when retries fail; sustained locks can still
  cause an explicit error and should be tested on the target PC.
- On the final source, 53 of 54 automated tests passed. One media-sync test
  failed during disposable GPUCache cleanup and passed on retry. Seven focused
  output, Mirror and schedule tests passed. Actual Windows file dialogs remain
  untested.
- The unsigned installer at
  `release-output-schedule-0.6.1\Bethel-Presenter-Setup-0.6.1-x64.exe` was
  verified but not installed or run; it shares the identity/version of previous
  0.6.1 builds and may replace them.

## Completed decisions and behavior

### Presenter and Bible

- The app has Home, Bible, Media, Settings and an implemented Songs workspace.
  The song workflow has targeted automated checks but is not fully verified
  or service-ready.
  The design aims to be lightweight, minimal, reverent and familiar to users
  of the older V4/VerseVIEW workflow.
- New libraries receive the supplied Tamil Bible as primary and KJV as
  secondary. Existing libraries and selections are preserved, not replaced.
  Users can add compatible local VerseVIEW-format SQLite Bibles and choose
  primary/secondary independently of the displayed languages.
- Pairing checks numeric reference sets and book count, but cannot prove book
  order or verse meanings match. User-selected pairs require confirmation.
  Missing, modified and empty verse data are surfaced rather than guessed.
- Book and chapter browsing does not change live output. The chapter-view
  secondary-language switch is independent of output verse/reference choices.
  Font, shadow, languages and background are captured with each selected verse.
- Verse output is centered and fitted to the screen, with a separate reference.
  Baloo Thambi 2, Noto Sans Tamil and Inter are available. Shadow is optional
  and off by default. Check actual legibility on the projector.

### Live output

- The operator chooses a screen. First Start opens black. Selecting a verse or
  available media while output is started presents it immediately, including
  after Blank. There is no Resume button.
- Blank hides content, background and logo. Stop closes output. Restart after
  an intentional stop restores the last live snapshot; stopping while blank
  restarts blank. Selecting while stopped does not replace the restorable live
  snapshot. Restored videos restart from the beginning.
- Escape, disconnection or renderer failure stops output without automatically
  restoring that content on the next start. Physical disconnect and readability
  on the actual church projector still need verification.

### Media, shortcuts and logo

- Intro, Prayer, Announcement, Communion, Monthly promise, Yearly promise,
  Special notice and Outro are globally accessible shortcuts to assigned
  gallery items, not separate features. Unassigned shortcuts are disabled.
- Default intro, looping outro and ending outro are packaged separately from
  the local gallery. Intro and ending play once and hold the final frame;
  the default looping outro repeats. Intro and looping outro are assigned by
  default. Other slots remain unassigned until the user chooses a file.
- Local MP4 videos, including previously added items, now loop when shown
  directly. The bundled defaults are unchanged. Selected automated playback
  checks passed; the actual projector has not been tested.
- The gallery accepts managed local copies of PNG, JPEG and MP4: at most 50
  local items, 500 MB each, and images up to 40 megapixels / 12,000 pixels per
  dimension. Bundled defaults do not count toward the 50. Deletion requires
  confirmation, clears assignments/background references and protects current
  or restorable output. Staged deletions are recovered on startup.
- Media fits without stretching and may show black bars; slide backgrounds
  fill and may crop. Recommend 16:9. Black, cream and wine solid backgrounds
  are also available. A background change affects the next verse; a background
  video loops silently and stays playing across verse changes.
- Audio for standalone video defaults to off and can be enabled in Settings.
  Gallery previews and background videos are always muted. Check Windows audio
  routing and codec compatibility in the actual service setup.
- Logo overlay defaults to none. Red/white static and animated styles and four
  corners are supported. Standalone media overlay is opt-in because the
  bundled intro/outro already contain a logo. Logo settings apply to live
  output; Blank hides every layer.
- [x] **Requested logo adjustment:** both supplied animated variants now
  repeat their 13.6-second sequence. Static and animated logos share a smaller
  10% output-width size instead of 15%. Reduced-motion preferences are respected.
- [ ] Check the smaller logo and repeated animation on the actual projector.
  If it still needs adjustment, agree on the desired size before adding a
  configurable control. White logos can disappear on light backgrounds.

## Songs usability: mock trial and production follow-up

The [interactive application mock](mockups/presenter-application.html) contains
fictional trials from the 26 December 2026 discussion. The user approved the
subsequent implementation of neutral selection, Enter and notifications; items
below remain open where they combine implemented behavior with further work or
validation. Compact layout and post-double-click focus are now implemented;
target-device and accessibility validation remains open.

- [ ] Validate the approved selection and shortcut behavior with mouse,
  keyboard and both themes on the target laptop.
- [ ] Distinguish the neutral Library/Schedule and Preview selections from
  the red, labeled slide actually on the projector. Show one keyboard-active
  pane at a time: blue for Schedule, Library or Preview, red for Projector.
  When focus leaves the panes, show that arrows are not controlling them
  without hiding the current selections or Live output.
- [ ] Make one Live-slide click immediately project it and activate Live
  keyboard control; clicking the pane background only activates control.
  After a successful double-click in Library, Schedule or Preview, send the
  appropriate slide Live and activate Projector. Do not steal focus if the
  operator has moved elsewhere, or activate Live after a failed action.
- [ ] Review and test keyboard access: Tab/Shift+Tab between controls,
  Up/Down within the focused pane, and Enter as the focused item's click.
  The mock trials two distinct Enter presses on the same Library, Schedule or
  Preview item within 800 ms as a double-click/Go Live. Confirm the timing and
  accidental-activation risk with the operator; held-key repeats must not
  trigger Live. Search, editing, controls, dialogs and IME composition retain
  their own behavior. These are Songs-workspace, not system-wide, shortcuts.
- [ ] The visible Library now sorts by displayed title with natural numeric
  ordering (2 before 10), without changing saved song order or Schedule.
  Filtering and saved order have a focused test; validate multilingual and
  duplicate-title behavior, edits and imports on the target device.
- [ ] Dismissible error and success messages are implemented. Check placement,
  timing and accessibility with the operator.
- [ ] Verify the compact pane headers, rows and default output previews on the
  actual 14-inch laptop, including Windows scaling and long titles. Keep lyrics
  readable, targets usable and dividers adjustable.
- [ ] Before release, test focus and selection in light/dark and high-contrast
  modes, narrow layouts, mouse and keyboard combinations, output stopped/blank,
  slow or failed projection, boundaries and repeated keys. Test actual
  projector and laptop responsiveness separately; the mock cannot verify them.

## Bible remote and session references: design and follow-up

The [Bible workspace mock](mockups/bible-workspace.html) and
[Bible remote mock](mockups/remote-bible.html) are independent fictional
simulations. They do not connect to each other, real devices or a projector.
The core remote, OBS and mirror features are implemented. The unchecked items
below include remaining real-device validation, refinements and open concerns.

- [ ] Add a session-only Recent references list to the Bible workspace and
  remote. Record successfully displayed Bible references only; order newest
  first, keep one entry per stable reference and move it to the top on replay.
  Show an empty state and allow one click/tap on an entry to show it Live.
  The desktop now records references when the output renderer reports its
  layout and supports replay using the current settings. It retains history
  through Blank/Stop and clears it on app restart; a disposable-profile test
  covers these behaviors. The remote receives the same list; Control devices
  can replay compatible entries Live. Actual
  projector display has not been verified. References from a completely different Bible
  pair are disabled until selected again from the current books, since book
  numbering cannot safely be assumed to match.
- [ ] Keep Bible browsing and history on one page. Trial the desktop mock's
  Recent button and independently scrollable popover beside Books. Avoid moving
  rows under the pointer during remote updates; show a refresh prompt and
  represent Live state accurately. Check keyboard focus, Escape, stopped output,
  long references, dark mode and 14-inch laptop scaling. Trial the remote mock's Recent button and
  phone-friendly panel on actual phones and iPads; verify scrolling, focus,
  permissions and updates while open.
- [ ] Share the current projector state and history between Presenter and
  connected remotes. A successful remote Live action navigates the desktop
  Bible book, chapter and verse selection to that reference. Desktop Live
  actions update the remote. Distinguish browsing/preview from Live; avoid
  unexpectedly disrupting active editing or presenting stale state.
- [ ] Clear history when the Presenter application session closes and reopens;
  do not clear it when output stops, is blanked or a remote disconnects.
  Decide and test app crash/restart and multiple-window lifecycle explicitly.
  Do not record stopped, rejected or failed presentations as successfully shown.
- [ ] Use stable reference identity rather than displayed text. Define behavior
  for changed Bible editions, incompatible book mappings, unavailable or missing
  verses and incomplete translations; report problems instead of showing the
  wrong text. The user confirmed replay should use the current Presenter Bible
  and display settings.
- [ ] Design the Bible remote for phone and iPad with Books, Chapter and Verse
  columns, a bilingual preview and the entire preview tile as the Live action.
  A verse-number tap only selects its preview. Primary and secondary Bible
  choices and output formatting remain managed in Presenter. Load only needed
  book/chapter data rather than the entire Bible at startup; measure actual
  Wi-Fi performance and multilingual rendering. The mock trials stacked picker
  and preview on iPhone-sized screens and side-by-side on larger iPad-sized
  viewports; test portrait, landscape, split view, zoom and safe areas on devices.
- [ ] Keep both Bible and future Songs remote visually consistent with Presenter:
  reuse its warm light palette, wine headings, Inter, Baloo and Noto Sans Tamil
  typography, logo, subtle borders and rounded cards. Preserve clear labeled
  blue Preview and red Live states and touch-sized controls. Design and verify
  dark mode, accessibility, narrow screens and locally served font/logo assets;
  the standalone mock currently trials only the light theme.
- [ ] Trial the remote's labeled blue Preview and red Live card. Preserve a
  pending preview when another device changes Live. The compact state-only
  indicator does not identify a different Live reference; review how to make
  that reference easy to find. Only mark the card Live after authoritative
  confirmation of the displayed snapshot; reference equality alone may be
  insufficient after Bible editions or display settings change. Handle pending,
  failure, blank, stopped, view-only and disconnected states explicitly; never
  imply an unconfirmed action succeeded. Verify color contrast and screen-reader
  labels as well as color-independent status.
- [ ] Review the Songs remote mock against the phone and iPad reference images.
  It trials a phone Schedule drawer that closes when a song is chosen, a
  side-by-side iPad layout and song tap to browse. The user confirmed that one
  whole-slide tap on the remote sends the slide Live without a separate
  confirmation, and that a successful remote Live action must navigate the
  laptop to the corresponding Live song and slide. Preserve schedule order,
  repeated slide positions, current Live snapshot and a clear projector status
  across Bible/Songs switches. The user liked the mock's blue selected-song
  highlight, red Live-song highlight and compact state-only projector indicator;
  implement and validate them, including when selection and Live coincide.
  Confirm how operators find the Live item when browsing elsewhere; handle empty
  schedules and lengthy lyrics.
- [ ] Design authoritative song schedule/slide updates and prevent accidental
  taps on rows that move or change while a device is in use. Handle removed,
  edited or stale slides, simultaneous controllers, pending/failed output,
  disconnection, permission changes and reconnect without replaying commands.
  Do not assume a selected song or an accepted request is already Live.
  Remote actions recheck permissions, song/Bible changes and output state before
  sending. Output settings still cross the controller-renderer boundary and
  are not an atomic transaction with the final projection; stress-test
  concurrent settings edits, devices, revocation and delayed acknowledgements.
- [ ] Evaluate an optional device screen-wake preference, battery impact and
  browser/OS support from the reference settings. It must not grant control or
  claim to keep the screen awake when unavailable; actual pairing, permissions
  and output control remain separately managed by Presenter.
- [ ] Design local-network access management: laptop-assigned remote-control
  versus lyrics-view-only access, pairing, revocation and connection status.
  The operator sets a reusable access code; a phone/iPad requesting access
  must also be approved on the laptop for control or view-only access. OBS
  viewing is separate and does not pair as a controller. Remember approved
  devices until revoked; changing the code revokes all devices and requires
  them to enter the new code and obtain approval again. The user chose local
  HTTP for the initial version, understanding it does not encrypt the code,
  session or control traffic; use a restricted staff-only network and make
  the risk clear in the interface. HTTPS is future work.
  The current source has an opt-in local HTTP service, Windows-protected code,
  device approval and revocation, Bible/Schedule browsing, shared Recent and
  Control-only Live actions. Focused
  disposable-profile checks cover loopback pairing, browsing, persistence and
  revocation, not physical devices or network reachability.
  A local remote lock may restrict but never grant access. Enforce permissions
  and require output to be started for remote Live actions on the Presenter
  side; disconnects must not replay commands or stop laptop operation.
  Verify stale state and reconnection behavior across multiple devices.
- [ ] Design OBS Lower Third as a separate view-only output from remote control,
  with transparent HTML and theme variants inspired by A–E. Determine the
  actual rendering format and required behaviors rather than assuming SVG.
  Inspect and validate compatibility without claiming VerseVIEW parity.
- [ ] Implement the approved direction in the
  [Remote & OBS configuration mock](mockups/remote-obs-setup.html): one
  Presenter service switch for the phone remote and OBS outputs; separately
  configurable, stable output URLs and artwork; visual placement, text and
  appearance settings; per-output draft/apply and refresh. Preserve the last
  working configuration and report failures. Each output chooses Primary,
  Secondary or Both Bible languages independently of projector formatting;
  song slides display exactly as written, without guessing languages.
  Restore defaults resets only that output's draft; Apply is still required.
  The operator confirmed permission to redistribute the reference artwork.
  New Bible Live snapshots retain both verse texts and references independently
  of projector language for OBS rendering. Browser sources are implemented;
  actual OBS and target-device validation remains open.
- [ ] Add a picture-only **Projector Mirror** for OBS on either the Presenter
  laptop or another computer on the local network. Mirror the actual composed
  Live picture, including backgrounds, intro, media and transitions, rather
  than independently rebuilding slides. Do not send audio; OBS handles it.
  Stopped or blanked output is transparent, even if the physical projector is
  black. On feed loss, retain the last frame and clearly alert the operator
  outside the broadcast picture. Never claim frame-perfect timing or a working
  connection without verification. Test capture compatibility, video and
  transition timing, transparency, last-frame retention, reconnection, GPU and
  network load, and the risk of stale lyrics on actual OBS and target devices.
  The implementation captures the output window over local HTTP; verify its
  behavior with the target GPU and network before relying on it.
- [ ] Review the mock on a 14-inch laptop, phone and iPad; verify long histories,
  touch targets, accessibility, multiple controllers, race conditions, failed
  output, stop/restart, disconnect/reconnect and physical projector behavior.

## Remaining validation and future work

- [ ] Provide and validate an offline website-to-Presenter song transfer
  workflow: produce a compatible Presenter JSON file or safely convert the
  existing website NDJSON recovery archive, then review and merge it without
  internet access. Preserve stable song IDs, status, section labels, order and
  text; exclude Owner-private notes. Normal import must retain absent songs and
  local edits and flag conflicts for review. The current JSON picker does not
  accept NDJSON; do not treat renaming the file as conversion. Test with
  disposable data before relying on the workflow.
- [ ] Validate the implemented manual, download-only song and media sync
  against a staged hosted website, real private storage and target devices.
  Saving the Windows-protected branch key does not itself verify it.
- [ ] Rehearse song backup/restore and interruption recovery with a disposable
  profile on the target PC; test against staged hosting before relying on
  recovery. Remote-device discovery remains a future concept.
- [ ] Keep the living [songs design and implementation handoff](SONGS-HANDOFF.md)
  updated as the Presenter and website song concepts are discussed.
- The following describes the historical interactive [Presenter songs concept](mockups/songs-presenter.html)
  and [website song-management concept](mockups/songs-website.html). They use
  fictional examples and in-memory demo state; they do not implement sync,
  file import/export, backups, duplicate detection or real projector output.
  The current discussion proposes website-managed songs as the shared master,
  download-only sync, separate local songs, explicit duplicate review and a
  recoverable reset. Website song export is intended to contain the full
  library; normal import does not delete absent songs. EasyWorship fallback
  export remains unverified.
  The updated Presenter concept proposes a schedule above the searchable library,
  separate preview and live panes, and an explicit Go Live action. Preview
  selection never changes live output. The current mock previews a library or
  schedule song with one click and sends its first stanza live with a double
  click. A preview or live-pane stanza can be sent with a double click; Go Live
  sends the selected preview stanza. Output must already be started; sending
  content clears Blank. Accidental double-clicks need real operator evaluation.
  Songs can be dragged to the schedule; each song ID
  can appear only once and can be reordered by dragging or using the arrow
  buttons, or removed. Live content is a snapshot, so
  editing, removal or reset does not change it. This is a proposed song-specific
  workflow, not a change to the existing Bible/media direct-presentation behavior.
  The mock uses separate rounded panels and stanza cards, with brighter blue
  preview selections in the schedule, library and stanza list, and a distinct
  labeled red live selection in both themes.
  Schedule and title-only library rows alternate subtle background shades;
  unverified lyrics are flagged in Preview and via an explanatory warning
  button in both lists without changing the preview or live output.
  The combined library defaults to title search, with a title-and-lyrics mode
  matching the website's search choices. Matches are highlighted in the list
  and Preview, never the projected output; revealing a lyric does not select it.
  For future songs, background and logo changes are to appear in Preview first
  and reach Live only when sent; details and existing Bible behavior are recorded
  in [SONGS-HANDOFF.md](SONGS-HANDOFF.md).
  The mock's local-song flow accepts a whole typed/pasted song or blank slides
  entered individually, with editable, duplicable labeled cards; the implemented
  website section/slide mapping still needs cross-product validation.
  The mock now edits a downloaded website song in place, offers whole-song
  editing and copies lyrics to the clipboard. It also simulates warning
  acknowledgement, line flags and a separate local check. Website-sync
  conflicts, review status and durable local corrections still require design; see
  [SONGS-HANDOFF.md](SONGS-HANDOFF.md).
  The mock uses sample data only.
  Previous/Next live buttons have been removed;
  operators can choose a live stanza directly or use the preview and Go Live.
  The mock places Go Live and song management beside the service shortcuts.
  Desktop pane dividers can be dragged or adjusted with arrow keys, including
  separate preview/live output heights; sizes reset on reload. Monitors start
  aligned at the bottom, keep a 16:9 aspect ratio, and stanza lists scroll
  independently. Stanza cards fit their lyrics, and mock output text scales
  with each screen; very long slides may still overflow. Real projector parity
  and overflow handling remain to be designed and tested. Smaller layouts scroll
  the page instead. Seven or eight
  fictional ordered sections per sample song exercise scrolling and choruses.
- [ ] Additional Bible editions/languages need compatible local databases and
  verified mappings; only the supplied Tamil and KJV files are bundled.
- [ ] Consider cached thumbnails for imported videos. They currently show an
  icon in the gallery and a muted preview when selected; avoid opening dozens
  of full-resolution video decoders at once.
- [ ] Test live output, font scaling, media playback, audio, reduced motion,
  blank/stop/restart and unplug/reconnect on the intended church hardware.
- [ ] Confirm the older church computer's Windows version and architecture.
  The existing installer is x64 only; 32-bit support would need a separate
  compatible approach and must not be assumed.

## Architecture and data boundaries

- [electron/main.cts](electron/main.cts) owns projection state, screen/window
  lifecycle, authorized IPC and the ID-based `presenter-media:` stream,
  including byte ranges needed for video playback.
- [electron/media.cts](electron/media.cts) owns managed copies, metadata,
  assignments, bounds, file checks, serialized changes and deletion recovery.
  Do not expose arbitrary local paths to renderers or replace live files during
  future synchronization.
- [electron/songs.cts](electron/songs.cts) owns song persistence, staged
  transfers and app-managed history. Simulated interruption recovery has
  tests, but real crash recovery remains unverified. Serialization is
  process-local; do not use simultaneous instances with the same user data.
- [electron/bible.cts](electron/bible.cts) owns Bible metadata, pairing and
  read-only database access. Added Bibles remain at their original paths.
  Bundled edition paths resolve relative to the installation. File stamps may
  require a pair to be confirmed again after a file changes or an update.
- [shared/display.ts](shared/display.ts) and [electron/preload.cts](electron/preload.cts)
  define the typed bridge; renderer windows are sandboxed, context-isolated and
  have no Node integration. [src/Slide.tsx](src/Slide.tsx) renders the actual
  layered output; [src/MediaPanel.tsx](src/MediaPanel.tsx) is the gallery and
  media settings UI.
- User data is stored under Electron's `userData` directory, including
  `bible-files.json`, `media-library.json` and managed `media` files. Uninstall
  preserves app data. Do not delete or overwrite a user's existing library.
- The standalone [mock](mockups/bible-workspace.html) is a design reference,
  not the production app or a real projector connection.

## Build and verification

- An unsigned remote/OBS test installer was built from local tools at
  `release-remote-obs-0.6.1\Bethel-Presenter-Remote-OBS-TEST-0.6.1-x64.exe`.
  It has the same application identity and version as earlier 0.6.1 builds.
  Focused disposable-profile checks passed; actual devices, OBS, projectors
  and concurrent settings changes remain to be tested. The finished installer
  was not installed or run.
- An **incomplete** local installer containing desktop Recent references,
  title sorting and remote-code storage was built in `release-remote-incomplete`.
  It predates the current source's remote service and approval work; it does
  not contain the current remote, OBS or Projector Mirror changes.
  The installer has not been installed or launched and is not suitable for a
  service; it uses the same application identity and version as 0.6.1.
  Six focused application checks passed against disposable profiles; neither
  the full suite nor physical projectors and devices were tested.
- Version 0.6.1 is an unsigned local test installer; see the Windows installer
  section of [README.md](README.md) for its checksum, local source and
  packaged HTTPS test results, and installation/rollback precautions.
- The app uses Electron, React, TypeScript and Vite. Node.js 22.12 or newer is
  required for the project; `npm test` builds and runs Electron integration tests
  on a graphical Windows desktop. Do not install dependencies unless needed.
- Before the song-workflow changes, version 0.5.1 built successfully, passed
  both targeted media tests against the source app and passed all five
  integration tests against the unpacked
  Windows app. These cover Bible selection, projection transitions, actual
  media playback, gallery limits, persistence, deletion/recovery and streaming.
  Logo tests also check that both animated variants keep changing after their
  first cycle and that animated and static logos use the same smaller width.
  Those results do not validate the current song changes.
- Song workspace, projection and simulated recovery have selected automated
  coverage with disposable profiles. Local cross-product website journeys
  have also been reported; real hosting and devices remain unverified. NSIS
  executes a temporary uninstaller-generation helper during packaging.
- The x64 NSIS installer is unsigned and may trigger Windows SmartScreen.
  Automated tests do not establish physical projector quality or verify that an
  installer was actually run. See [README.md](README.md) for normal commands.
- On the development machine, the system Node may be too old. The VS Code
  executable can run a suitable Node runtime with `ELECTRON_RUN_AS_NODE=1`;
  clear that variable for Electron child processes. If Electron archive
  extraction is locked during packaging, using the existing unpacked
  `node_modules\electron\dist` as `electronDist` was successful.
