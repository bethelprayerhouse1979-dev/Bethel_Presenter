# Bethel Presenter

An early, offline-first Windows presentation app. The Bible workspace,
screen selection, projector output, local media and song workflows have
implementation code. The song workflow has targeted automated checks, but
its full operation and recovery have not been verified; do not rely on it
for a service or recovery until those checks are completed.
OBS browser outputs and a picture-only Projector Mirror are implemented, but
require verification with actual OBS and target hardware. Device auto-detection
is not implemented. Configurable keyboard
shortcuts are supported. Manual song and media downloads require a configured
website and branch key; production deployment and device testing remain open.

## Settings and keyboard controls (0.6.0)

Settings uses the full workspace width with Display, Bible, Songs, Sync,
Remote and Keyboard tabs. Service shortcuts are hidden while Settings is open.

- **Display:** screen choice, font/shadow, logo and standalone-video audio,
  private practice text and an explicit Live action.
- **Bible:** manage authorized local editions, verify the primary/secondary
  pair and choose verse/reference output roles. These preferences persist.
- **Songs:** open the existing library or import/backup workflow.
- **Sync:** store the Owner-supplied HTTPS address and encrypted branch key
  locally. Saving them does not verify a connection or start a download.
- **Remote:** save a Windows-protected access code and manually start the local
  service. Approve or revoke individual devices on the laptop. Approved devices
  can browse the selected Bibles and song Schedule. Control devices can send
  selected verses, Recent references and scheduled song slides Live while
  output is started; view-only devices cannot. An unconfirmed action must be
  checked on the laptop and the intended outputs before retrying. HTTP does not encrypt codes, sessions or content;
  use a restricted staff-only network. Saving the code does not start the service.
- **Keyboard:** assign, clear or restore shortcuts. Bindings persist on this
  Windows account. Duplicate/reserved bindings are rejected; invalid saved
  settings disable shortcuts with a visible warning.

Click a song pane's heading, empty space or output preview to activate it.
The visible Library is sorted by title using natural numeric order; this does
not reorder the saved library or Schedule.
Up/Down moves through its selected or last-focused visible item without
wrapping. Search, form controls, dialogs and resize handles retain their
normal keyboard behavior. One Enter selects; two distinct Enter presses within
800 ms on the same Schedule, Library or Preview item send it Live. A held key
does not repeat this action. Arrow navigation itself never changes Live in
those panes. Live arrows and single-clicking a Live stanza immediately project it
and clear Blank; stopped output cannot be restarted this way. Live keyboard
control has a discreet warning indicator. The active pane is outlined, while
selected items retain their own highlight and accessible focus treatment.

The initial shortcut defaults are Ctrl+Shift+F8 for Blank and Ctrl+Shift+F9
for song Go Live. Stop, service slots and song search start unassigned. Live
actions do not run while typing or while a dialog/drawer is open. Keyboard-like
remotes may use these assignments; no remote-device discovery is promised.
Bindings are manually assigned or restored to these defaults; automatic device
mapping is not implemented.

### Local remote, OBS and mirror

Set a code under **Settings > Remote**, then use the switch on the Home
**Presenter Remote** card or Settings to start the service. The card asks for a
network address on first use and remembers the selection on this PC; click
**Off** or **On** beside the switch to change the address, copy the link or see
the QR code. Stopping Remote also disconnects OBS and Mirror.
Scan the displayed QR with the phone camera or open the `/remote` URL
manually. The QR contains only the address; enter the code on the phone and
approve the request as Control or View on the laptop. A loopback address works
only on the laptop and has no phone QR. Changing the code revokes approved
devices. The service must be running for every URL. On the phone, use the Songs
**Schedule** button to open the schedule drawer. Device approval lists access
rights, not online presence. Test QR scanning and network access on the actual
phones and Wi-Fi before use.
On a shared network, HTTP exposes the code, session and content; use a
restricted staff-only network, not public Wi-Fi.

The view-only OBS browser sources are `/a1`, `/a2`, `/b1`, `/b2`, `/c1`,
`/d1`, `/e1` and `/g1` on the same origin. `/a`, `/b`, `/c`, `/d`, `/e`
and `/g` alias the corresponding `1` output; `.html` suffixes also work.
These URLs and the mirror do not require device approval: anyone able to reach
the service can view their content. Configure each output in **Settings >
Remote**. Apply saves its draft; Restore defaults affects only the selected
draft until Apply. Refresh republishes the applied settings. Imported PNGs
are copied into Presenter-managed storage. Bible language choices are
independent of projector output; songs show the complete slide as written.
Single-language Bible text is vertically centred in its configured area; two
languages default to stacked regions and may be configured side by side.
Existing output drafts and applied layouts are not overwritten on upgrade.
Reference sizing is independent of verse size and only shrinks when needed
to fit on one line; a reduced-reference warning appears in the source title.
Blank, Stop and media hide the lower-third output.
After upgrading, send a Bible verse Live again if an older restored snapshot
does not contain both translations.
When an OBS source cannot load artwork, fit text or reach Presenter, it hides
the output and reports the problem in its browser title or developer console;
watch the source separately because no warning is overlaid on the broadcast.

Use `/mirror` as a picture-only OBS browser source and `/mirror-monitor` in a
separate operator-visible browser to detect capture failures or stale
connections. Mirror captures the actual output window, including backgrounds
and video, at up to approximately five frames per second, without audio.
The picture keeps its aspect ratio; a differently shaped browser source has
transparent margins.
Blank and Stop clear the picture; connection loss retains the last frame,
which can leave stale lyrics visible. The monitor warning is not overlaid on
the broadcast. Test timing, load, transparency, reconnection and failure
handling on the actual laptop, network, projector and OBS before service use.

### Phone chat

While Remote is on, a **CHAT** tab on the left edge of Presenter opens a short
chat with the approved phones. Phones have a **Chat** button at the bottom right.

- It is one shared conversation: the PC operator and every approved phone,
  including view-only ones, can read and write. Unapproved or removed phones cannot.
- New messages show a count and a short pop-up on both sides. One-tap replies are
  available. Messages never appear on the projector, OBS outputs or mirror.
- Messages can be 500 characters and the newest 200 are kept in memory only.
  **Clear chat** or closing Presenter removes them.
- A phone gets messages only while the remote page is open and its screen is on.
- Like the rest of the remote, chat uses unencrypted HTTP on the local network.

### Stage view

A black screen for the singers and speaker. Open **Stage View** from
the Home page or the menu, turn it on and choose where it shows:

| Choice | Where it shows |
| --- | --- |
| Link only | `http://<this PC>:47836/stageview` on a phone, tablet or TV browser |
| Second screen + link | The first screen beside the one with the controls, and the link |
| Third screen + link | The next screen after that, and the link |

- **Songs** show the Live slide and, below it, the whole next stanza or only its
  first line. **Bible** shows the Live verse and reference. When Live is blank or
  stopped, only the timer and typed message remain.
- A red **timer** stays in the top right corner. It counts down or up. After zero
  it keeps counting as a minus time, in white on red.
- **Quick type** shows each letter on the stage as it is typed, beside the timer.
  It never appears on the projector, OBS or the phone remote, and stays until cleared.
- The **STAGE** tab on the left edge opens the timer and Quick type on any page.
  It turns gold while a message is showing.
- The link needs Remote to be on. A new device enters the remote code and is
  approved once, like a phone remote. View-only approval is enough.
- The projector and Stage view cannot use the same screen. Windows must be set to
  extend its screens, not duplicate them.
- If the stage screen is unplugged or closed with Escape, Stage view continues on
  the link. If a device loses the network, it keeps its last words and says so.
- Stage view starts off each time; the choices are remembered. Set tablets and
  TVs not to sleep, because a web page on the local network cannot prevent it.

### OBS Remote

**OBS Remote** controls OBS Studio 28 or later through its built-in WebSocket
server. It is separate from the browser outputs above and does not need the
phone remote to be running. In OBS choose **Tools > WebSocket Server Settings**,
turn on **Enable WebSocket server** and copy the password from **Show Connect
Info**. In Presenter open **OBS Remote**, choose **Find OBS** or enter the
address and port (normally 4455), then connect.

- The page offers scenes, Studio Mode, live and preview pictures, streaming,
  recording, virtual camera, transitions, audio levels, source visibility and
  OBS health. Starting or stopping the stream, and stopping the recording or
  virtual camera, asks for confirmation.
- While connected, an **OBS** tab on the right edge of Bible and Songs opens
  scene switching and Studio Mode only. Click it or drag it inward; Escape
  closes it. While open it covers part of the right-hand column.
- With Studio Mode on, choosing a scene changes Preview only and **Transition
  Preview to LIVE** sends it out. With Studio Mode off, choosing a scene changes
  the broadcast immediately.
- **Find OBS** runs only when pressed. It checks this computer and then the
  private /24 networks it is joined to, on the entered port.
- The password is kept in Windows secure storage for the address it was entered
  for and is never sent to a different address. OBS WebSocket traffic is not
  encrypted; use a trusted staff-only network.
- If OBS closes or stops answering, Presenter clears its scene and LIVE details
  and retries. It never repeats a command after reconnecting.

This was checked against a simulated OBS server only. Verify it with the actual
OBS computer, scenes, audio and stream before service use.

The latest unsigned x64 test installer, including screen-free output and
schedule files, is
`release-output-schedule-0.6.1\Bethel-Presenter-Setup-0.6.1-x64.exe`
(SHA-256 `D02706F75B7331BAEDFDEABE7E659B5564750D9FBFDA9C02BE0ED451D43FFF6B`).
It shares the identity and version of earlier 0.6.1 builds and may replace an
existing installation. Keep a backup and the previous installer first.
The installer archive passed its integrity check, with 7-Zip reporting trailing
data, and its application payload matches the tested build. It was not
installed or launched.

On the final source, the full automated run passed 53 of 54 tests. The
remaining media-sync test failed while removing its disposable Windows
GPUCache profile after its assertions, and passed when rerun separately.
Seven focused output, Mirror and schedule tests also passed. Physical phone,
OBS and projector checks and interaction with the actual Windows file dialogs
remain untested.

The previous unsigned x64 test installer is
`release-home-0.6.1\Bethel-Presenter-Setup-0.6.1-x64.exe`
(SHA-256 `92FF94933919913904465517ED9E3524CEC099AF76211617D20738C0E240503D`).
It shares the identity and version of previous 0.6.1 builds and may replace
an existing installation. Keep a backup and the previous installer first.
The installer and application executables contain the updated icon. The
installer archive passed its integrity check, with 7-Zip reporting trailing
data, and its application payload matches the final build. It was not
installed or launched.

All 50 automated tests passed with disposable profiles. After a subsequent
reduced-motion CSS adjustment, the application was rebuilt and the Home
integration and reduced-motion checks passed again. The rendered Home QR
was independently decoded locally. Physical phone scanning, OBS, projector
behavior and real website interoperability remain unverified. Remote output
settings are not atomic with the final projection; broader race testing is
still needed.

The earlier unsigned local test installer for the schedule and output changes is
`release-schedule-remote-0.6.1\Bethel-Presenter-Setup-0.6.1-x64.exe`.
It uses the same application identity and version as earlier 0.6.1 builds.
Installing it may replace an existing 0.6.1 installation. Executable resource
editing was skipped for this unsigned local build. Focused disposable-profile
remote, OBS, song, keyboard and recovery checks passed; this was not a full
suite or an actual-device test. The finished installer was not installed or
run. Concurrent output-settings changes still need further stress testing.

**Start output** offers **OBS & Remote only**, which needs no projector, or
**Projector + OBS & Remote**, which asks for a screen. Both require the
separately enabled Remote service for browser sources or phones. The service
indicator does not confirm OBS is connected or broadcasting. Screen-free mode
uses a hidden renderer for layout validation, mutes its media audio and cannot
provide Projector Mirror. Blank and Stop clear the lower thirds. After a
projector disconnects, Live continues in screen-free mode with a warning;
the mirror clears and reports that no projector is available. Use **Add
projector** to attach a screen; showing the current Live item requires
confirmation. The screen and current Live state are rechecked before it opens.
Existing blank/last-Live restoration behavior is preserved.

Quick Output settings retains screen selection and shared font/shadow.
Bible-only language/reference options appear there only on Bible. Duplicate
Selected slide, Live preview and Practice sections were removed; practice and
current-output preview are in Settings > Display. Bible quick settings shows
Output language first, then Bible pair, with a link to master Bible management.
Changing a pair requires verification and Save; current Live remains unchanged.

### Local 0.6.0 build and validation

This section describes the earlier UI build, not the current sync test build.
The unsigned x64 installer is
`release-ui-enhancements\Bethel-Presenter-Setup-0.6.0-x64.exe`.
The application type-check/build and standalone mock build passed. Eleven
selected automated checks passed on the final application build across two
runs, covering pane navigation, single-click Live, Settings/shortcut
persistence, startup/practice behavior, Bible source-change verification,
media playback/assignments, encrypted credentials and the then-disabled song sync.
This was not a full test-suite run.

Checks used disposable fictional profiles, with physical output windows
suppressed. The packaged renderer and Electron main/sync code were compared
with the tested build; bundled Bible and service-media resources were checked.
The approved temporary NSIS uninstaller-generation helper ran during packaging.
Neither the finished installer nor the packaged application was installed or
launched. No dependencies were installed, external services contacted or real
libraries modified.

The installer is not signed; Windows may warn. Application EXE icon/version
resource editing was skipped to avoid downloading an uncached helper.
Physical projector readability, real remote devices, installed-app behavior,
full recovery and website interoperability were unverified at that time.

## Bethel Announcements

**Announcements** downloads the branch's announcements from the church website
and keeps them on this computer, so they can be shown without internet.

- Save the website address and branch key once in **Settings > Sync**. They are
  the same ones used for media. Then open **Announcements** and choose **Sync now**.
- Sync is manual and download-only. It never changes the website or the Live
  output. If it fails or the computer is offline, the last download is kept.
- Choose English + Tamil, English or Tamil. A missing language falls back to the
  one that exists. The first slide has the title, date, time and venue; longer
  details are split over the following slides.
- Selecting an announcement only previews it. **Go Live** sends the selected
  slide to the projector, OBS lower third and phone Live view. While it is Live,
  Previous, Next and the slide list change the output.
- Finished announcements move to **Past**.

The website must provide the endpoint in
[ANNOUNCEMENTS-CONTRACT.md](ANNOUNCEMENTS-CONTRACT.md). Until it does, Sync now
says that the website does not offer announcements yet.

## Set up the Bible

1. A new library starts with the supplied Tamil and KJV databases as primary
   and secondary. Existing library settings are preserved and are not replaced
   or automatically supplemented. To use different editions, open **Bible
   settings** and add local VerseVIEW-format SQLite files you are authorized
   to use in **Settings > Bible**. Tamil, English, Malayalam, Hindi and Telugu
   are language labels. The workspace drawer only contains the quick pair
   and output-language choices.
2. Select different **Primary** and **Secondary** Bibles. Tamil and English
   are suggested when first added.
3. Verify that the editions have the same book order and corresponding verse
   meanings, confirm this in the settings, and save. The bundled pair is
   initialized after checking numeric references; the app cannot prove their
   semantic correspondence. The app also checks that
   their reference-number sets match exactly. Matching numbers alone do not
   prove correct book order, translation or versification.

The app remembers paths to user-added files and reads them locally; it does
not copy them. Keep those files in place. Bundled files are resolved relative
to the installation. If a selected file changes, disappears
or cannot be opened, review the pair in Bible settings. Removing a library
entry does not delete the original file. Existing 0.3.0 Tamil and English
selections are preserved but must be confirmed as a pair.

The app cannot automatically map editions with different reference sets.
Databases must use the VerseVIEW `configuration` and `words` schema and
Unicode verse text. Check the names and rendering of each edition: they come
from its database, and Windows supplies fallback fonts for scripts not covered
by the bundled fonts. Some editions contain empty verses; these are marked as
unavailable, and cannot be sent in a selected output language. This is a
private local build using the supplied Tamil and KJV databases.

## Present a verse

The **Recent** button beside Books lists Bible references rendered during the
current app session. Replay uses the current Bibles and display settings.
References from an entirely different Bible pair are disabled because their
book numbering may not match; select them again from Books. Recent history
survives Blank and Stop but is cleared when Presenter closes. If the list
changes while open, use Refresh to see the new order. The list records the
output renderer's layout acknowledgement, not physical projector verification.

1. Choose **Start output** and select screen-free mode, or choose projector
   mode and a screen. The primary screen may cover the controls; Escape closes
   the output. Windows controls extended versus mirrored displays.
2. The first start opens black. Search or browse a
   book and chapter, then select a verse to show it immediately. Browsing books
   or chapters alone never changes the live slide.
3. **Blank output** turns the screen black. The next verse selection is shown
   immediately. **Stop output** closes the window. Starting again restores the
   last live slide, unless stopped while blank. A selection made while stopped
   does not replace that restored slide.
4. A disconnected display switches to screen-free output with a warning. Escape
   or an output failure stops output without restoring its content automatically
   on the next start.

The chapter-view secondary-language switch does not change projector settings.
In Output settings, choose primary, secondary or both independently for verse
text and reference, as well as a font and optional shadow (off by default).
Changed settings and Bible roles apply to the next verse selection, not the
current live snapshot. The operator can also
explicitly show a short practice slide from **Settings > Display**.

The projector uses centered, automatically fitted text with a separate
reference. Very long slides can become difficult to read; the controls warn
when the fitted text is unusually small. Check actual projector readability,
script rendering and verses before presenting. The previews approximate the
output and do not replace testing on the target display.

## Media and service shortcuts

Open **Media** to add PNG, JPEG or MP4 files. The app copies each file into
its local user-data folder; the original is not changed. The gallery holds up
to 50 local files, each up to 500 MB. Images are limited to 40 megapixels and
12,000 pixels per dimension. Default intro and outro videos are included
separately and do not count toward the limit. The bundled intro and outro
ending play once and hold the final frame; the bundled outro loop repeats.
Locally added videos loop when shown directly, including videos already in
the gallery. Selected automated playback checks passed with a temporary
profile; playback on the actual projector has not been tested.

Select an item to show it, assign it to a service shortcut, or use it as the
background for the next selected Bible verse. Replacing or clearing an
assigned shortcut requires confirmation; a shortcut that changed during
review must be reviewed again. These changes do not delete the media file or
alter Live output. Assignments and settings are saved locally. Unassigned
shortcuts are disabled. Once the gallery is full,
delete a local item to make room. Deleting clears its assignments and
background selection; a file used by the current or restorable output cannot
be deleted until that output is replaced or blanked.

Use 16:9 media where possible. Standalone media fits within the output and may
show black bars. Bible backgrounds fill the screen and may be cropped; videos
used as backgrounds loop silently. Black, cream and deep wine are also
available. Background changes affect the next verse selection, never the
current slide. Check text contrast and image/video playback on the projector.

In **Settings**, choose an optional static or animated logo, its corner, and
whether it also appears over standalone media. The supplied intro and outro
already contain a logo. Static and animated logos use the same smaller size.
Animated logos repeat their 13.6-second sequence and respect reduced-motion
settings.
Standalone video audio is off by default and can be
enabled explicitly; previews and backgrounds remain muted. Video playback
restarts after output is stopped and started. Blank hides media and overlays.
MP4 files need a codec supported by Electron; a file that cannot play is
reported in the controls.

In **Media**, check the website and select shared files and website assignments
to apply. Existing assignments are kept unless explicitly selected, including
website clears. A new media version is stored alongside the old one; website
deletions never delete local copies. Failed items are reported for retry and
dependent assignments are skipped. The shared gallery limit is 50 files.
Live output remains unchanged. Media downloads require a filesystem supporting
hard links; download and recovery failures are reported without deleting
existing media.
The branch-key controls in Settings store one key using Windows-backed
Electron secure storage and do not check it against the website. Storage and
removal were exercised with a temporary Windows profile; real hosted services
and devices remain unverified. A rotated key must be replaced
on every Presenter in the branch. Keys are not included in song backups or
exports.

## Songs

The Songs workspace has a local library, schedule, Preview and Live. A single
click previews a song; a double-click sends its first slide live. Select a
Preview slide and choose **Go Live**, or double-click it, to send that slide.
Output must already be started. The Live song and its appearance are a
snapshot; editing, hiding, importing, restoring or resetting songs does not
change it. Background and logo use the current media settings when a song is
sent; there are no separate song appearance controls.

**Manage songs** and **Go Live** sit beside the service shortcuts. Schedule,
Library, Preview and Live have separate selections; the Live pane also marks
the held song slide when output is blank. On desktop, drag the dividers or use
their arrow keys to resize the panes.

The Schedule save and open icons use Windows file dialogs. Choose a location
outside Presenter app data; confirm before overwriting an existing file.
Opening previews the selected file before replacing the current order; it
never changes Live. Schedules contain references, not lyrics, so later edits
appear when reopened. Missing or hidden songs are shown and block opening
until resolved. Local song IDs may not exist on another PC; website songs use
their stable library and song IDs. Songs are never matched by title. Save the
current order first if it must be retained. File schedules are not included
in Presenter backups; copy them separately. Existing in-app saved schedules
remain in storage until the operator explicitly confirms their removal.
That removal leaves the current schedule and existing backups unchanged.

A schedule is a UTF-8 JSON file, at most 16 MB, with the exact shape
`{"format":"bethel-presenter-schedule","version":1,"songs":[...]}`.
Each ordered entry is either
`{"kind":"local","id":"...","title":"..."}` or
`{"kind":"website","libraryId":"...","songId":"...","title":"..."}`.
Titles are for identification only. Unsupported versions, unexpected fields,
duplicate references and malformed files are rejected.

In **Manage songs**, type or paste a whole song and review its blank-line
separated slides, or enter labeled slides individually. Edits to a website
song remain a local override on the same entry. Website status, acknowledgement
and local review are distinct; those review warnings do not block Go Live.
Songs with more than 1,000 displayable slides cannot be sent Live; the app
shows a warning and the website base remains unchanged. A local edit must
be reduced to 1,000 slides or fewer before it can be saved. Existing local
edits remain separate from the website base. This does not add v2 import or
increase the experimental v2 parser's 1,000-slide limit. Line flags
preserve their original text and become stale when content changes. Copying
lyrics does not copy labels. Same-title duplicate suggestions never merge
songs automatically.

**Import & backup** stages website snapshots for merge or deliberate whole
library replacement. Merge does not delete absent songs. Replacement and
standalone reset clear the song schedule, validate a pre-operation backup and
require confirmation. A Presenter song backup includes website bases, local
edits, review/flags, hidden songs, the current schedule and any retained old
in-app schedules, but not Bible, media or credentials. The app retains three successful app-managed import and backup
versions; manually exported files are not pruned or overwritten. A synthetic
1,000-song v1 backup/restore round trip and journal-state recovery checks
passed. Actual crash recovery and large-library restores remain unverified.
Run only one Presenter instance against a user-data directory: concurrent
song writes across instances are not coordinated.
Existing version 1 and 3 libraries and backups still open; restoring a backup
can restore older in-app saved schedules and will prompt for their removal.
Older Presenter builds cannot read version 3 libraries.

On recovery of a prepared v1 journal, Presenter refuses to replace a library
with an unexpected generation or different content at the previous
generation. Keep the library and journal intact for investigation if recovery
is refused. A v1 journal does not contain a target-content digest: content at
the target generation cannot be verified against the intended operation.

To check the website manually, enter its HTTPS origin and the Owner-issued
branch key in **Settings > Sync**. For songs, open **Settings > Songs > Open
import & backup**, choose **Download and review website songs**, inspect the
summary and explicitly confirm the merge. For media, use **Media > Check
website media**, select the files and reviewed shortcut changes, and confirm.
Selecting an assignment also selects any required file; review that download
before confirming. A website clear never deletes the existing local file.
After a partial media failure, check the website again before retrying.
Current media downloads request authenticated chunks of at most 3 MiB and
verify the complete file before adding it. A legacy website may still return
the whole file; large downloads through such a website can exceed host limits.
Website restore may not be detected by Presenter; the Owner must coordinate
review manually. Key rotation affects every Presenter using that branch key.

The website implements an authenticated full snapshot endpoint. Manual song
submissions are not uploaded and cannot yet
be imported by the website. See [SONG-TRANSFER-CONTRACT.md](SONG-TRANSFER-CONTRACT.md)
for exact formats, limits, recovery behavior and the branch-key
connector. Direct downloads require review and confirmation before merging. This
Presenter accepts version 1 song snapshots and backups; unsupported newer
versions are rejected. Do not downgrade against newer song data: use a
compatible Presenter version instead.

## Develop

The discussion, safeguards and promotion into production are documented in
[Mock discussion record](mockups/MOCK-DISCUSSION.md). Local interoperability
has been tested; hosted services and actual devices still need validation.

For an offline, interactive interface discussion, open
[presenter-application.html](mockups/presenter-application.html). It uses the
current application components with fictional in-memory data. Reload resets
the mock; file selection, media playback, real projection and website sync
are not performed. Never enter real credentials. The copied application sync
wording may be outdated and is not evidence that integration is complete.
To rebuild the standalone mock with existing local dependencies:

```powershell
node .\node_modules\vite\bin\vite.js build --config .\mockups\presenter-app\vite.config.mts
node .\mockups\presenter-app\make-single.cjs
```

With Node.js 22.12 or later and npm installed:

```powershell
npm ci
npm start
```

`npm test` builds and runs desktop tests using invented fixture text. Tests
require a graphical Windows desktop. Sync checks make network requests only
when the operator explicitly initiates them; the sync tests use loopback
fictional fixtures.
The isolated song-storage regression tests can also run without a desktop:
`node --test tests\song-atomic-write.test.cjs` after building. They inject
Windows rename failures while merging and restoring fictional songs. Song
storage retries only Windows `EPERM`, `EACCES` and `EBUSY` rename errors, up to
five attempts with 20/40/80/160 ms waits, without deleting the destination.
Persistent errors still fail the operation and preserve rollback/history safeguards.
The existing V4 fonts are included with their OFL licenses. Baloo Thambi 2 is
used for projector text; VerseVIEW uses the related Baloo Thambi family. No
fonts were copied from the supplied VerseVIEW archive.

### Provisional song-transfer fixture

The offline, test-only framing harness does not connect to either app, import
songs, establish authorization or restore authority, or validate every v2
song field. It cannot apply data. It accepts a candidate manifest and ordered
raw chunks, verifies chunk and payload hashes, strict UTF-8/JSON without
duplicate keys, envelope identity and the canonical eligible-ID digest.
Matching digests do not prove that the website selected every eligible song.

With an existing Node installation, create and check a fictional fixture:

```powershell
node tests\song-transfer-mock.cjs --make-sample C:\Temp\bethel-transfer-sample
node tests\song-transfer-mock.cjs --check C:\Temp\bethel-transfer-sample
node --test tests\song-transfer-candidate.test.cjs tests\song-transfer-mock.test.cjs
```

The sample command requires a nonexistent destination and never removes it.
The check is read-only and returns `framing-checked-only`, `authenticated:
false`, `restoreAuthorityVerified: false` and `applyAllowed: false`.

To check an independently produced fictional fixture from any directory:

```powershell
node "D:\Personal\church_final\Bethel_Presenter\tests\song-transfer-mock.cjs" --check "C:\path\to\fixture"
```

Exit code 0 means only that the framing checks passed; the JSON output still
states that authentication and restore authority were not verified and apply
is prohibited. Invalid or incomplete input produces exit code 1, an error on
stderr and no success output. The check reads only the selected fixture files;
it does not locate or open a Presenter profile. Use fictional data in a
separate temporary directory, never credentials or a real library.

A fixture contains `manifest.json` and `chunks\000000.bin`,
`chunks\000000.json`, etc., with six-digit, zero-based indices. The manifest
uses the proposed `bethel-presenter-song-transfer` v1 fields:
`format`, `version`, `intent`, `branchId`, `libraryId`, `snapshotId`,
`contentRevision`, `authorizationRevision`, `exportedAt`, `leaseExpiresAt`,
`payloadFormat`, `payloadVersion`, `songCount`, `totalBytes`, `chunkBytes`,
`chunkCount`, `payloadSha256`, and `eligibleIdsSha256`. Each chunk JSON has
exactly `snapshotId`, `index`, `offset`, `length`, and `sha256`; its matching
binary contains the raw bytes. Chunks may split UTF-8 characters and songs.
The sample shows candidate field values; it is not an agreed wire contract.

For the file-fixture interface, all JSON objects described below have exactly
the listed envelope fields; unknown or duplicate keys fail. The manifest
requires these values and constraints:

- `format`: `bethel-presenter-song-transfer`; `version`: `1`; `intent`:
  `immutable-website-snapshot`; `payloadFormat`: `bethel-presenter-songs`;
  `payloadVersion`: `2`.
- `branchId`: canonical lowercase UUID. `libraryId`, `snapshotId`,
  `contentRevision`, and `authorizationRevision`: nonblank strings of at
  most 200 UTF-16 code units. These are fixture values, not verified claims.
- `exportedAt` and `leaseExpiresAt`: valid UTC strings in
  `YYYY-MM-DDTHH:mm:ss.sssZ` form. Expiry is **not** checked against the clock.
- `songCount`, `totalBytes`, `chunkBytes`, and `chunkCount`: safe integers.
  The byte counts and chunk count are positive, and `chunkCount` equals
  `ceil(totalBytes / chunkBytes)`. See mock limits below.
- `payloadSha256` and `eligibleIdsSha256`: 64-character lowercase hex.

Each chunk metadata JSON has the same `snapshotId` as the manifest, a numeric
`index`, `offset = index * chunkBytes`, the actual numeric `length`, and a
lowercase SHA-256 `sha256` of its binary file. Every nonfinal chunk is exactly
`chunkBytes` bytes; the last contains the remainder. The reassembled raw
bytes must match `totalBytes` and `payloadSha256`.

The reassembled UTF-8 JSON payload envelope has exactly `format`, `version`,
`intent`, `libraryId`, `snapshotId`, `exportedAt`, `songCount`, and `songs`.
Its intent is `website-full-snapshot`; the other shared values match the
manifest. `songs` must contain `songCount` objects, each with a canonical
lowercase UUID `id`, uniquely sorted in unsigned UUID-byte order. The
harness checks no other song fields, including restore provenance; passing
does not establish that the payload is a valid or safe v2 song snapshot.
For `eligibleIdsSha256`, hash the ASCII domain
`bethel-presenter-eligible-song-ids-v1`, a zero byte, the ID count as
unsigned 64-bit big-endian, and each UUID decoded left-to-right into 16 bytes
in sorted order. The [candidate vectors](tests/song-transfer-candidate-vectors.json)
provide examples.

For this harness only, payloads are capped at 64 MiB, 100,000 songs and
65,536 chunks; the manifest and each chunk metadata file are capped at 64 KiB,
and JSON nesting at 64. These are not approved product capacities. Existing Presenter
library, backup and journal limits still apply independently; the harness
does not check whether a payload can be stored or projected. It does not
implement resumable staging, authenticated requests, freshness checks,
restore conflict handling, or atomic application. After interruption, rerun
the complete check. Neither the sample nor a passing check proves
website–Presenter interoperability.

### Experimental v2 song model

`shared\songTransferV2.ts` is an isolated prototype, not an app import path
or production storage migration. It accepts candidate v2 snapshots up to
64 MiB and 100,000 songs. Per song it accepts a title and Tamil title up to
4,096 UTF-16 code units, nullable author and copyright up to 4,096, and 1–100
sections. Each section must have nonblank text of at most 20,000 UTF-16 code
units and a nullable label of at most 512. Section kinds are `verse`,
`chorus`, `pre-chorus`, `bridge`, `other` and `unclassified`. Text must be
valid Unicode without NUL. The parser accepts `published`, `needs_review` or
`conflict`, separate `reviewStatus`, and either no warning or one generic
`needs_attention` warning. It accepts a nonnegative safe-integer
`lastRestoreEpoch` and only `restoreProvenance: null`; these fields do not
prove that a restore was detected or authorized.

For display, each section is split at blank-line separators (CRLF, CR or LF,
with optional spaces/tabs and repeated blank lines). Empty blocks are
discarded; remaining lyric text, labels, section kinds, line endings and
section order are retained. The candidate must produce 1–1,000 displayable
slides across the song. A larger result rejects the entire snapshot with an
explicit count; it is not truncated or partially merged. Presenter Live
limits are unchanged. These limits are implementation bounds, not a frozen
wire contract.

Unknown or duplicate JSON fields, invalid Unicode, unsupported provenance,
or an exceeded field/section/slide/payload bound rejects the snapshot. No
accepted source fields are changed in the experimental model or its JSON
round-trip. Existing v1 local-song editing and Live limits remain unchanged.

Its proposed local library representation has version `2`; each website
entry has `libraryId`, version-tagged `base` and `incoming`, `reviewReason`
and `decision`. Prototype backups have version `2` and contain this library.
The model can read v1 backups and transform v1 data in memory while preserving
local edits, flags, hidden songs, schedule and existing conflicts. Older v1
readers reject the new version. No production library, journal, backup or
UI uses this representation, and no v2 journal recovery has been added.
Isolated file tests exercise prototype backup round-trips after actual v1
journal recovery and rejection by the production v1 reader, including
hypothetical mixed-version interruption states. They do not implement a
durable v2 migration, an actual v2 journal, or a power-loss test.

The merge preview does not require independent restore authority and always
returns `applyAllowed: false`. A detectable lower song version or changed
restore-epoch hint stages a `manual-coordination` candidate; unchanged hints
cannot prove that a restore did not happen. The Owner coordinates Presenter
review after website restore; automatic per-song rollback detection is not
guaranteed. Normal sync must never reset a device or discard local edits, and
reset remains separately confirmed. Prototype review decisions require the
previously reviewed song record and reject changes to that record before
deciding; this is not authorization or a durable compare-and-write. Durable
migration, journal recovery, backup restore, conflict UI and sync remain
unimplemented.

Run its isolated tests with existing local dependencies; compiled output goes
only to a temporary directory:

```powershell
$testBuild = Join-Path $env:TEMP ("bethel-v2-tests-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $testBuild | Out-Null
try {
  node node_modules\typescript\bin\tsc --target ES2022 --module commonjs --moduleResolution node --types node --skipLibCheck --rootDir . --outDir $testBuild shared\songTransferV2.ts electron\songs.cts
  if ($LASTEXITCODE -ne 0) { throw "TypeScript compilation failed." }
  $env:PRESENTER_V2_TEST_BUILD = $testBuild
  node --test tests\song-transfer-v2-experimental.test.cjs tests\song-transfer-v2-file.test.cjs tests\song-journal-isolated.test.cjs tests\song-v2-storage-isolated.test.cjs
} finally {
  Remove-Item -LiteralPath $testBuild -Recurse -Force
  Remove-Item Env:\PRESENTER_V2_TEST_BUILD -ErrorAction SilentlyContinue
}
```

The journal test calls the existing v1 recovery code with a stubbed Electron
profile path and fictional files. It simulates journal states; it does not
test an actual crash or v2 journal recovery.

While the temporary compilation and `PRESENTER_V2_TEST_BUILD` are available,
the v2 file adapter can also check an independently produced fictional chunk
fixture using the directory format above:

```powershell
node tests\song-transfer-v2-file-check.cjs --check C:\path\to\fixture
```

It verifies framing, passes the reassembled UTF-8 through the experimental
v2 parser, confirms unknown authority blocks review, and runs an in-memory
preview using a fictional epoch. Its result is `experimental-parser-only`,
with authentication and restore authority unverified and apply disabled.
It reads the selected fixture only, never a Presenter profile; it does not
establish that a website actually generated the fixture.

## Windows installer

For a personal-PC test, first close Presenter and keep the previous installer.
If the PC already has Presenter data, export a song backup and make a separate,
protected copy of the complete Presenter user-data directory while the app is
closed. On Windows the default directory is `%APPDATA%\bethel-presenter`.
Also retain any user-added Bible files stored elsewhere; the app references
them at their original paths. The song backup alone does not include media,
Bible settings or credentials. Keep these copies private; the full directory
can contain encrypted credentials and other local data.

Run the x64 installer on 64-bit Windows under the intended Windows account.
It installs per user and preserves existing app data; the installer is
unsigned and Windows may warn. Start the app after installation and test
offline behavior first. Configure the Owner-supplied HTTPS origin and branch
key only for an authorized, prepared test website. Review downloads before
applying them; neither saving the key nor a successful local test verifies
production. Website media endpoints are disabled by default until the website
operator enables them after staging checks.

To roll back, close Presenter, preserve a separate copy of the current data,
then reinstall the previous installer and restore its matching pre-upgrade
user-data copy while the app remains closed. Restoring that copy loses changes
made after it was taken; do not overwrite the only copy of those changes.
Do not assume older versions understand data written by newer versions.
If the older installer refuses to replace the newer version, uninstall the
application through Windows first; the configured uninstaller preserves app
data, but make and verify the separate copies before uninstalling.
Credentials are protected for the original Windows account and may need to be
entered again on another account or PC. Uninstall preserves app data, but
preservation is not a substitute for a backup. Rehearse this procedure on
disposable data before relying on it; installation and rollback have not been
verified on the target PC.

### Local sync test build: 0.6.1

The unsigned x64 installer is
`release-sync-0.6.1\Bethel-Presenter-Setup-0.6.1-x64.exe`.
SHA-256:
`637BEB415550591526BC27587B009F80C4F3BCA1CF60248B4398895E757A1FF3`.
The supported-runtime source build passed. The full source suite passed 31
tests using disposable fictional profiles; 10 additional song-model tests
passed. The updated song/media sync tests passed again against source and
against the unpacked packaged application using a temporary local HTTPS
server and test-only trust certificate. Five packaged offline, settings,
navigation, practice-output and Bible checks also passed. Physical output
windows were suppressed.

The installer-embedded application archive matches the tested unpacked build.
The installer archive integrity check passed, with 7-Zip reporting trailing
data in the NSIS executable. The temporary NSIS uninstaller-generation helper
ran during the build; the finished installer was not run or installed. The
application executable's icon/version resource editing was skipped because
the helper was not cached. Actual installation, rollback, hosted HTTPS,
Netlify/R2, physical devices, real crashes and simultaneous app instances
remain unverified. Website media upload and sync are default-off on the
website; upload has additional experimental deployment restrictions.

```powershell
npm ci
npm run package:windows
```

The unsigned x64 installer in `release` includes Electron, does not require
Node.js on the destination computer, and preserves app data on uninstall.
Windows may show a SmartScreen warning. It does not support 32-bit Windows.
The package includes the supplied Tamil/KJV databases and default media.

After packaging, run the desktop tests against the unpacked executable:

```powershell
$env:BETHEL_TEST_EXECUTABLE = 'release\win-unpacked\Bethel Presenter.exe'
node --test tests\app.test.cjs
Remove-Item Env:\BETHEL_TEST_EXECUTABLE
```

Current decisions and follow-up tasks are in [TODO.md](TODO.md); the longer
discussion and historical design are in [DESIGN.md](DESIGN.md).
