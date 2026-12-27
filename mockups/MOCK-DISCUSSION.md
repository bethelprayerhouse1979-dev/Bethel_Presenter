# Interactive Presenter mock: discussion and change record

Updated: 27 December 2026.

## Remote and OBS configuration trial: 27 December 2026

[Open the Remote & OBS setup mock](remote-obs-setup.html). This independent,
in-memory mock trials one simulated service switch, example output slots,
artwork selection, sample Bible/song preview, adjustable placement, and
per-slot draft/apply/discard controls. Uploads are read locally for the session;
refresh and service controls do not operate OBS or start a server. Nothing is
persisted. The preview is illustrative, not the VerseVIEW renderer.

The 23 PNGs in `verseview-reference-images` were copied from the user's local
VerseVIEW 7 archive for this mock. They include A, B, E and G images; the
archive contains no a2.png. A2 is an example output slot, not an image name.
Artwork rights and redistribution permissions must be checked before shipping.
Additional controls, full layout editing, OBS integration, reliable text
fitting, device/network behavior and final URLs remain design work. The mock
has not been verified in a browser or OBS.

## Bible remote mock: 27 December 2026

[Open the standalone Bible remote mock](remote-bible.html). It is a fictional,
in-memory design trial; it has no server, pairing, real Bible texts or projector
connection. Its laptop/output, access and connection controls are simulations.
Real Songs remote and access management have not been implemented.

### Songs remote trial

- The same mock now has a Songs tab with a fictional, ordered Schedule and
  original sample text. On phone-sized layouts, Schedule opens in a side drawer
  and closes after choosing a song; larger iPad-sized layouts place the
  Schedule beside a two-column slide list.
  The top status remains shared with Bible, and switching tabs does not change
  simulated output.
- Trial interaction, not a production decision: tapping a song only displays
  its slides; tapping an entire slide sends it Live without an additional
  Present button. A red **LIVE ON PROJECTOR** label identifies the simulated
  output; selecting another song does not change it. Repeated chorus labels
  remain separate ordered slides. The Schedule is not a full-library search.
- The Schedule highlights the Live song in red and the selected song in blue;
  when both are the same, red remains dominant with a blue selection edge.
  The shared projector indicator is compact and shows state without the item
  name. When browsing another item, the Live item may therefore be out of view.
- Stopped output, view-only access, the local control lock and disconnection
  prevent Live actions; browsing remains possible and disconnected output is
  unknown. Mock controls can show an empty schedule; the current fictional
  Live snapshot remains unchanged when the sample schedule is emptied.
- The screenshots illustrate an EasyWorship schedule, output and slides, plus
  device settings, but do not establish its actual protocol or behavior.
  Discuss the safety of a one-tap Live slide, slide updates during use, device
  screen wake, and whether a remotely selected song should also change desktop
  selection before production. No device, actual output or network is tested.

- Both the [Bible workspace mock](bible-workspace.html) and remote mock now
  illustrate session-only Recent references: newest first, unique by reference,
  and a previously shown reference moves to the top when shown again. Selecting
  a recent reference presents it when output and permission allow; browsing alone
  does not add it. The list survives stopping output and resets on mock reload.
- Desktop trial: a **Recent** button with a count beside Books opens a compact,
  scrollable popover. Rows show bilingual references and mark the simulated
  Live reference. Escape, outside click and the close button dismiss it.
  While open, a changed history is held in place with a refresh prompt rather
  than moving rows under the pointer. The remote now trials a **Recent** button
  beside Books too: a bottom sheet on phones and a centered panel on larger
  screens, with scrollable bilingual references and a Live marker. If its
  simulated state changes while open, it holds rows in place and requires
  refresh before presenting. Small screens, zoom and long text may still require
  normal page scrolling. Neither layout has been validated on actual devices.
- Each page is an independent simulation, not a connected pair. In the desktop
  mock, start output and use **Simulate remote** to see a remote-presented
  Psalms 23:1 navigate the desktop selection. In the remote mock, start output
  under Mock controls and use **Simulate laptop: John 3:1** to see an incoming
  laptop presentation. These actions do not communicate with the other page.
- In the intended application, the desktop and connected remotes share the
  current output and recent list; a successful remote Live action also navigates
  the desktop Bible selection. The history clears when Presenter closes, not
  when output stops or a remote disconnects. Real synchronization and session
  lifecycle are not implemented or validated by the mocks.
- Later trial: choose a book, chapter and verse number in three columns, then
  check the verse preview tile and tap that tile to show it Live. Selecting a
  number alone does not change Live. The tile can present only when laptop
  output has started and the device has control permission.
- Remote preview trial: a selected reference that is not Live is blue and
  labeled **PREVIEW · NOT LIVE**; after the tile is shown Live it becomes red
  and labeled **LIVE ON PROJECTOR**. The compact projector indicator shows
  output state, not the current reference, while another verse is previewed.
  When no verse is selected, the current Live verse is shown instead. The mock keeps an
  active selection if the simulated laptop shows another verse; disconnection
  makes projector state unknown, not red. This is a mock interaction, not a
  confirmed design for asynchronous projector acknowledgements.
- The remote has more sample books and chapter numbers and 50 sample verse
  numbers per chapter to exercise scrolling. Verse texts and verse counts are
  fictional, not a Bible dataset or a performance test.
- Remote styling now trials the workspace's warm light palette, Inter, Baloo
  and Noto Sans Tamil fonts, logo, subtle borders and rounded cards. Preview
  and Live retain their blue/red labels. The light-only mock does not validate
  dark mode, asset delivery or actual phone and iPad appearance.
- Bible choices and display settings belong to Presenter; the remote is another
  control surface. The mock illustrates a Tamil primary/English secondary
  example, not independent remote settings.
- The mock allows browsing in view-only mode and while stopped or disconnected,
  but disables Live actions. On disconnection it marks projector state unknown;
  reconnect restores the fictional state without replaying a command.
- All screen sizes trial three picker columns. Phone-sized and short viewports
  place the preview below; larger tablet-sized viewports put the picker and
  preview side by side. These responsive layouts still need real-device checks.
  A future real remote should load only the book list and required chapter/verse
  data rather than sending the whole Bible.
- Pairing, role enforcement, real synchronization, missing verses and device
  testing remain future design and implementation work.
- The user confirmed the whole verse preview tile should be clickable to show
  Live, rather than a separate button. A mock Remote Settings dialog displays
  connection and laptop-assigned access; a local control lock can prevent
  accidental Live changes but cannot grant a view-only device permission.

## Songs usability trial: 26 December 2026

These are mock-only trials awaiting operator review, not production behavior
or approval. Production follow-up is tracked in [TODO.md](../TODO.md).

- Library/Schedule and Preview selections use neutral highlighting; Preview
  no longer has an "IN PREVIEW" badge. The projected slide stays red and
  labeled "ON PROJECTOR" independently of keyboard focus.
- Only the pane receiving arrow keys has a focus outline: blue for Schedule,
  Library and Preview, red for Projector. A status line identifies the active
  pane or asks the operator to click or Tab to an item. Clicking a theme
  switch or another control does not leave a pane falsely marked active.
- Single-clicking a Live slide changes it and focuses Live; clicking its
  background only focuses the pane. Successful Library, Schedule or Preview
  double-clicks send the chosen content Live and focus Projector unless the
  operator has moved focus. Stopped or failed output does not activate Live.
- Tab/Shift+Tab use normal control order; arrows navigate the focused pane.
  Enter activates a focused item. Two distinct Enter presses on the same
  Library, Schedule or Preview item within 800 ms trial the double-click
  action; held-key repeats are ignored. The timing and safety of this
  output-changing shortcut still need operator approval.
- The mock sorts visible Library titles with natural numeric ordering, and
  includes fictional English, numbered and Tamil examples. It does not reorder
  the Schedule. Multilingual ordering and ties still need agreement.
- Errors have a dismiss button and remain until dismissed; success notices
  can be dismissed and otherwise disappear after five seconds. Notifications
  float without shifting the workspace.
- The mock trials more compact pane headers, list spacing and desktop output
  previews to make more room for songs. Text and review information remain
  visible and dividers remain adjustable. The user liked the mock and asked
  for a production todo. Actual 14-inch laptop sizing and Windows display
  scaling still need verification.

The mock was built and its principal keyboard, focus and sorting interactions
checked in a browser with fictional data. Physical keyboard/mouse timing,
accessibility and actual projector behavior remain unverified.

## Production promotion: 0.6.0

The user approved implementing the discussed UI in production Presenter and
building its installer without installation. The historical mock-only sections
below describe the design discussion; this section records the promotion.

- Added real full-width master Settings tabs with Bible management, Display
  preferences and practice output, Songs maintenance entry and Sync credential
  configuration. Existing persistent Bible/media APIs are reused.
- Persisted Bible verse/reference preferences and validated shortcut bindings
  in account-local storage. Credential storage remains Windows-protected and
  separate from backups.
- Implemented native centered startup dialog with cancellation, focus return,
  screen refresh and revalidation; no simulated DOM/drawer startup adapter.
- Implemented pane navigation inside the actual Songs component, not mock
  document handlers. Single-click Live and whole-pane activation use real
  projection APIs and preserve the existing Live snapshot.
- Removed debug-style arrow labels. Active-pane outlines remain; Live uses the
  discreet "Keyboard controls Live" indicator and an accessible explanation.
- Simplified production quick drawers as agreed. Master MediaSettings content
  is placed inside its correct tabpanel rather than hidden by CSS position.
- Production song download is blocked at the Electron API boundary before any
  endpoint/key read or network access. The unfinished experimental connector is
  retained behind a fixed disabled gate; no integration success is claimed.
- The standalone mock now reuses these production components directly; it still
  substitutes fictional in-memory APIs and must never receive real credentials.

Validation uses existing local build tools and disposable fictional profiles.
No installation, real-library operation or external-service access is permitted.
Actual projector/remote testing and full website integration remain outstanding.

### Completed local build and checks

- Production type-check/build and regenerated standalone mock build passed.
- Eleven selected checks passed on the final application build across two
  runs. These cover pane navigation, single-click Live, master Settings,
  persistent shortcuts, startup/practice, Bible re-verification after a source
  change, media preservation/playback, encrypted keys and disabled song sync.
  The full suite was not run.
- Built the unsigned x64 0.6.0 installer in
  `../release-ui-enhancements/Bethel-Presenter-Setup-0.6.0-x64.exe`.
  Verified its packaged application code matches the tested build and its
  bundled Bible/media resources are present.
- The user explicitly permitted the temporary NSIS build helper. No finished
  installer or packaged application was installed or launched; no real
  libraries, external services or dependency installations were involved.
- Executable icon/version-resource editing was skipped because its helper was
  not cached. Physical output, remote devices, installed-app behavior, full
  recovery and website interoperability remain unverified.
- Keyboard bindings are manually assigned or restored to defaults; automatic
  remote-device mapping is not implemented.

## Scope and status

[Open the standalone mock](presenter-application.html). It reuses the current
Presenter React components with fictional data and an in-memory API adapter.
This record captures the interactive-application mock discussion, including
later decisions that supersede older mock behavior. It is not production
release documentation or a claim that website interchange works.

The following sections record the historical mock design phase. Production
source was not edited during that phase; the approved UI refinements have now
been promoted as recorded above. Mock API operations remain fictional and do
not verify production persistence, recovery or website interoperability.

- Reload resets songs, settings, shortcut bindings and simulated output.
- No real library, file import, reset, clipboard write, projection window,
  credential storage or website connection is performed.
- Never enter a real branch key. Local storage is replaced by an in-memory
  implementation. Fictional import/backup actions are not recovery evidence.
- The HTML is generated from [mock sources](presenter-app/); do not edit its
  bundled JavaScript manually.

## Application and Songs workspace

The interactive mock includes Home, Bible, Songs, Media and Settings.
Songs retain the compact Schedule/Library, Preview and Live layout, blue
Preview and red Live treatments, search, editing and review dialogs.
Manage songs and Go Live sit alongside the service controls rather than in
a second large page toolbar. Existing component workflows are reused instead
of replacing them with decorative buttons.

Fictional data supports discussing song creation by typing/pasting, labeled
slides, local edits, warnings, schedule changes and import/backup dialogs.
Live remains a snapshot, separate from the selected song and current edits.
The mock does not certify persistence or production recovery.

## Active-pane mouse and arrow navigation

The user requested that clicking within Schedule, Library, Preview or Live
selects the pane that receives subsequent Up/Down arrows.

| Active pane | Up/Down behavior | Changes Live? |
| --- | --- | --- |
| Schedule | Select adjacent scheduled song | No |
| Library | Select adjacent visible song, respecting filtering | No |
| Preview | Select adjacent slide in that preview | No |
| Live | Immediately show adjacent slide in the Live snapshot | Yes |

- Navigation stops at the first/last item; no wrap-around.
- Selected adjacent items scroll into view. Navigating never reorders the
  schedule or library.
- Single-click on a Live slide now projects it immediately, matching Live
  arrows. It no longer requires the inherited double-click interaction.
- Showing another Live slide clears Blank. Stopped Live controls do not
  restart output. Repeated held-arrow keydown events are ignored in Live.
- Preview and Live selections remain independent.
- Search fields, editing controls, warning/reorder/remove buttons and
  separators retain their own keyboard behavior. Modified arrows and IME
  composition are not intercepted. Drawers and dialogs block pane navigation.

### Visual focus decision

Later refinement: clicking a pane heading, empty area or output preview also
activates the entire pane without selecting or projecting an item. The next
arrow moves from its selected item, or last focused visible item; if neither
exists, it selects the first available item. Empty panes do nothing. Search,
buttons and resize controls retain their own focus and keyboard behavior.
Clicking Live background never sends content Live; its subsequent arrows
still immediately project, subject to the stopped-output and repeat guards.

The user preferred highlighting the entire active pane rather than adding a
different square solely for keyboard-selected items.

- Active Schedule/Library/Preview receive a blue outline and active label.
- Active Live receives a red outline and a Live-control label.
- Selected/Live tile styling still identifies the current item.
- Redundant focus outlines are suppressed only on already selected song
  rows/tiles, except in forced-colors mode. Other controls keep focus cues.

Safety concern: a Live click is an output action, not harmless browsing.
The red pane treatment and labels are essential. Pane highlighting must not
replace identifiable item focus or high-contrast accessibility support.

## Keyboard Settings and configurable shortcuts

The user requested a visible shortcut page and automatic key capture.
The mock provides this in Settings > Keyboard, not device auto-detection.

- Choose Assign, then press a key or combination.
- Duplicate bindings are rejected; Clear and Restore defaults are available.
- Escape cancels capture; Tab exits capture and retains normal navigation.
- Reserved navigation/browser/OS combinations are rejected where the mock
  can identify them. Windows/Command and AltGr bindings are excluded.
- Actions do not run while typing, composing, holding repeated keys, or
  while a drawer/dialog is open.
- Unavailable actions report that state instead of silently succeeding.
- Bindings reset on reload; production shortcut persistence is not implemented.

Mock defaults: Ctrl+Shift+F8 for Blank output and Ctrl+Shift+F9 for song
Go Live. Stop output, service-slot actions and Search songs start unassigned.
Live-changing actions carry a LIVE marker. No import/reset/delete shortcuts
were added. These defaults are trials, not final production assignments.

Official EasyWorship documentation was consulted during the discussion with
permission. VerseVIEW shortcut details could not be verified; this mock does
not claim parity with either product. Real remote/device mapping, OS conflicts
and projector safety need separate validation before production rollout.

## Centered Start output

The user requested replacing the corner setup workflow with a centered modal:

1. Choose Start output from the header.
2. The rest of the interface is dimmed and unavailable behind the modal.
3. Choose a connected display; Refresh is available.
4. Use Start output within the modal, or Cancel/close/Escape.

The modal shows screen dimensions and warns for the primary screen. Starting
is disabled without a selected available display. Availability is rechecked
before starting. Cancel does not start output, and focus returns to the opener.
Display selection is shared with master Display Settings and the output drawer.
Changing the screen while output is active remains disabled.

The first start is blank. After stopping, the last Live content may return;
stopping while Blank does not restore it. A selection made while stopped
does not replace the last Live snapshot. The modal describes the restart
behavior rather than promising that every start is blank.

Safety concern: restoring the last Live song/verse/media may surprise an
operator. Do not silently change this existing behavior while polishing UI.

## Master Settings

The user requested a single minimal, functional Settings destination organized
with marker-style tabs. Intro/Prayer/etc. service buttons are hidden on this
page, not deleted from the application.

The user subsequently requested using the full page width. The former 1,120px
page and 920px content caps were removed. Tabs and setting cards now fill the
available workspace width with existing responsive edge padding; vertical
scrolling remains available for content that cannot fit on screen.

| Tab | Mock contents |
| --- | --- |
| Display | Screen selection/refresh, output font/shadow, private practice text and preview, explicit Show practice slide Live, current-output preview, logo position/style, standalone-video audio and link to Media |
| Bible | Verse language and reference preferences, installed editions, add/remove example editions, primary/secondary pairing and verification |
| Songs | Links to Songs and Import & backup, backup scope, merge/replacement safeguards and Live-limit explanation |
| Sync | Example website address, shared branch-key controls, explicit unavailable-sync result and current contract caveats |
| Keyboard | Shortcut guide, capture, conflicts, clear and default reset |

Tabs support Left/Right, Home and End navigation. Master and quick controls
share application state, rather than retaining unrelated copies of output
language/font/screen choices.

Practice typing is private; explicitly showing it replaces Live. Logo/audio
settings reuse existing media components. A link to Media keeps background
and service-media management in its existing workspace.

Not every possible future setting has been invented or implemented. Songs
maintenance opens existing workflows; it is not duplicated as another editor.
Some reused media settings are visually grouped by CSS outside the tabpanel
DOM, so semantic placement needs review before production adoption.

## Bible quick settings: latest decisions

The user rejected Bible import/removal management in the workspace drawer.
The final quick-settings order is:

1. **Output language**: Verse text and Reference, independently selecting
   Primary only, Secondary only or Primary + secondary.
2. **Bible pair**: Primary Bible and Secondary Bible selectors.

Adding/removing editions and their file/language management live only in
Settings > Bible. A small Manage Bibles in Settings link opens that tab.

Pair changes are staged until saved. Verification and Save appear only when
the pair differs from the saved pair or is not ready. Selecting the same
edition for both roles gives a warning and disables Save. Semantic book order
and corresponding meanings still require human verification: numeric reference
checks alone cannot establish translation compatibility.

Verse/reference preferences apply to the next verse selected, never the
current Live snapshot. Closing without saving the pair does not apply it.
The existing workspace Secondary verses switch affects the operator's
chapter display, not the projector language.

Safety concern: a quick drawer should not become a library-management page,
but reducing clutter must not remove pair-validation safeguards.

## Songs output settings: latest correction

The screenshot showed the shared header Output settings drawer while using
Songs. It is not a separate song-library settings page.

- Bible output, Verse text and Reference are now shown only in the Bible
  workspace, not Songs, Media, Home or master Settings.
- Shared screen selection and font/shadow remain available.
- The user subsequently approved removing Selected slide, Live output preview
  and Practice slide from the quick Output settings drawer on all pages.
  Songs retains its own Preview/Live panes. Practice text and current-output
  preview remain in Settings > Display, where showing practice text is an
  explicit Live action.
- Font/shadow are labeled **Text appearance**, not **Bible output**.
- The introductory copy is content-neutral, rather than instructing Songs
  users to select a verse.

Safety concern: text appearance is genuinely shared and still useful for
Songs. Removing it along with Bible-only preferences would hide a relevant
control. Changes apply on the next send; existing Live output remains intact.

## Website contract and unresolved work

The mock is not a successful website connector:

- All branches receive shared non-retired songs, including unpublished songs.
  Absence never deletes local copies; normal merge preserves local edits and
  conflicts require review. Website status and local review are distinct.
- Owner-only private notes must not be exported.
- Intended sync is manual, download-only and category-selectable. Production
  interoperability and media/category sync remain unresolved and disabled.
- One read-only credential is shared per branch; rotation affects every
  Presenter using it. Credentials must not enter exports, backups or logs.
- After website restore, the Owner coordinates Presenter review manually.
  A content digest alone does not provide automatic rollback protection.
- Media exact-version verification, assignment/revalidation, partial download
  success and the 50-item capacity rules need actual connector integration.
- Live supports at most 1,000 slides. Valid larger website songs must never
  be silently omitted/truncated or lose local edits; complete v2 retention
  and integration remain unresolved. Extreme virtualization was not requested.

Old copied sync wording is not authoritative. The obsolete published-only
maintenance section is hidden in this mock. Existing v1-only file-import
copy describes the current import implementation, not final v2 compatibility.
Normal merge, staged replace, backup/restore and reset are distinct workflows.
Backups cover songs, local edits/review/flags, hidden songs and song schedule,
not Bible files, media or credentials. Successful app-managed histories retain
current plus two previous versions; user-owned files must not be pruned.

## Validation and limitations

During mock development, local TypeScript checks and standalone builds passed.
Fictional browser checks covered:

- Song pane arrows, boundaries/filtering, Preview/Live independence, Blank,
  stopped output, dialog isolation and Live repeat protection.
- Single-click Live behavior and consistent active-pane indicators.
- Shortcut capture/conflicts/defaults and tab/capture isolation.
- Modal start/cancel, first blank start, restart description and shared
  Settings/drawer/modal display selection.
- Five Settings tabs, hidden service strip, master/quick language/font values,
  Bible pairing, maintenance navigation and explicit sync failure.
- Compact Bible drawer order; duplicate pair warning/verification; preferences
  reflected in master Settings and next-verse output without changing Live.
- Latest Songs output-drawer check: Bible heading, Verse text and Reference
  absent; shared font retained. Switching to Bible restores
  its language/reference controls and preserves the shared font selection.
- After the approved removal, the Songs quick drawer contains only Connected
  screens and Text appearance sections; all three removed headings are absent.
  Practice text and current-output preview remain in master Display Settings.
- Whole-pane activation checks: Schedule/Library headings and Preview output
  activate their panes and arrows select adjacent items; empty filtered Library
  and search focus stay safe. Live heading/output clicks preserve current
  output and Blank; subsequent arrows advance/unblank; stopped output stays
  stopped. The active Live pane has its red outline.

Some browser interactions used synthetic click events because pointer
stability waits timed out. These checks do not certify physical mouse,
remote-device, screen-reader, actual projector, file recovery or real sync.
No dependency install, production launch, real data operation or external
service call was needed for the latest settings changes.

## Rebuild locally

From the Presenter project root, using existing local dependencies:

```powershell
node .\node_modules\typescript\bin\tsc -p .\mockups\presenter-app\tsconfig.json
node .\node_modules\vite\bin\vite.js build --config .\mockups\presenter-app\vite.config.mts
node .\mockups\presenter-app\make-single.cjs
```

Run dependent steps only after the previous command succeeds. The generated
standalone HTML is the deliverable; the intermediate mock build directory can
be removed after successful generation.
