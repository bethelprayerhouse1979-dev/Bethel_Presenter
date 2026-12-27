# Bethel Presenter — Living Design

This is a working discussion document, not a final specification. The
feature vision in section 20 is confirmed by the user; technical approaches
elsewhere are proposals unless explicitly described as requirements.
For current implementation, completed decisions and outstanding work, see
[TODO.md](TODO.md). Later approved changes supersede earlier proposals here,
including the former Resume workflow and one-shot logo animation.

## 1. Product Position

Bethel Presenter is a Windows presentation application for live church
operations. It will be developed independently of VerseVIEW, but it will
preserve familiar workflows and aim for technical interoperability where
legally appropriate and practically useful.

Bethel Master is the future central management interface. Bethel Cloud is
the website/backend platform that remains a source of content, not a
dependency for live local services.

## 2. Core Principles

1. Presentation stability is more important than feature speed.
2. A live presentation must continue if synchronization or the internet fails.
3. Centrally managed content is downloaded one way: Bethel Cloud -> local.
4. Local-only content is never uploaded automatically.
5. Every branch and registered device is uniquely identified and isolated.
6. Central management must not become a runtime dependency.
7. Projector and OBS display the same selected content, using their respective
   output layouts; Stage View remains a separate view of presentation state.
8. Existing workflows can change only after an operator can perform the
   replacement reliably.

## 3. Confirmed Product Direction

- The application is a Windows desktop application.
- The long-term backend remains an extension of the existing Bethel
  infrastructure where practical.
- The product must support multiple branches.
- Offline operation is mandatory.
- VerseVIEW is a reference and compatibility target, not the underlying engine.
- Workflow compatibility is expected first.
- The interface may be redesigned.
- Bethel themes and brand direction must be used for application and presentation
  surfaces.
- The V4 website's actual light/dark theme, accents and brand identity are
  the reference for the Presenter interface.
- Tamil and English are the initial Bible and presentation languages. The
  operator interface's language options remain to be decided.

## 4. Existing Assets and Reuse

The V4 application already provides relevant foundations:

- Private song library with review status; not every song is necessarily reviewed.
- EasyWorship staging and conversion workflow.
- English/Tamil and Tamil font handling.
- Shared schedule/presentation concepts.
- Document and Word/PDF export patterns.
- Existing Bethel public-site theme tokens and botanical assets.
- Branch, role and cloud infrastructure conventions.
- Separate main and Members PostgreSQL databases.

The following are foundations to reuse conceptually, not copy directly:

- Song and revision data model.
- Branch scope.
- Owner/Pastor access conventions.
- Theme tokens.
- Export behavior.
- R2 storage patterns.
- Request authentication and audit principles.

## 5. VerseVIEW Compatibility Boundary

The supplied VerseVIEW archive contains:

- Local Bible SQLite databases.
- Bible presentation JavaScript.
- Lower Third web themes and scripts.
- Remote-control/localhost web assets.
- Background and thumbnail assets.
- Tamil and multilingual fonts.

The archive is useful evidence of existing workflows and assets. It is not
proof of the complete protocol surface. Protocol requests, ports, commands,
authentication behavior and state responses must be observed from a running
authorized installation or documented interface.

Before compatibility work begins, record:

- Local ports and listeners.
- Supported HTTP and WebSocket routes.
- Bible and song selection commands.
- Next/previous/blank/clear commands.
- Current-state payloads.
- Lower Third and Stage View payloads.
- Remote client behavior.
- Security and network exposure.

Compatibility means a demonstrated behavior contract with tests, not merely
a similar screen or copied asset.

## 6. Feature Groups

### 6.1 Core Presentation

- Bible verse presentation.
- Song lyric presentation.
- Announcements.
- Images and videos.
- Background selection.
- Presentation themes and templates.
- Service-specific content and service order.
- Next/previous navigation.
- Blank screen and immediate clear.
- Freeze, restore and emergency output state.
- Projector and Lower Third use the same selected content, with different layouts.
- Multiple Windows display support.

### 6.2 Bible

- Local Bible database.
- Book/chapter/verse navigation.
- English/Tamil and future language support.
- Verse ranges and verse-by-verse or range presentation.
- Search and favorites.
- Lower Third output.
- Offline operation.
- Central distribution may be selective instead of downloading every Bible.

### 6.3 Songs

- Search by title, lyrics and metadata.
- Search remains usable with Tamil text.
- Stages/sections and section navigation.
- Multi-screen and Lower Third lyric output.
- Review status must remain visible.
- Cloud content remains separate from local-only modifications.
- EasyWorship migration must preserve original source data and reports.
- The local application must not silently upload central-song edits.

### 6.4 Announcements and Media

- English/Tamil announcements.
- Posters and date-specific content.
- Start, end, monthly-promise and special-event videos.
- Bible and presentation backgrounds.
- Branch-targeted media.
- Video, image and document metadata.
- Local-only images, videos and backgrounds.
- No automatic upload of local-only media.

### 6.5 Service Order

- Ordered list of service items.
- Song, verse, announcement, video and media item types.
- Current item and next-item state.
- Stage View current/next information.
- Safe state changes during a live presentation.
- Presentation state must survive application restart where practical.

### 6.6 Lower Third

- Bible verse Lower Third.
- Song lyric Lower Third.
- Independent activation and formatting.
- Transparent browser output suitable for OBS.
- Independent projector and broadcast configuration.
- Projector and OBS show the same selected verse or song, with independently
  configured visual layouts.
- Theme variants and content-safe layouts.
- Reliable update behavior without flicker.

### 6.7 Stage View

- Current and next content.
- Operator-visible presentation status.
- Browser or separate-window output.
- Independent configuration from Lower Third.
- Phone/tablet and LAN access should remain local-network restricted.

### 6.8 Remote Control

- Song and Bible search.
- Next and previous.
- Blank and clear.
- Current presentation state.
- Lower Third state.
- Stage View state.
- Local HTTP/WebSocket access.
- Trusted LAN devices only.
- Existing VerseVIEW clients should be evaluated separately from the UI.

### 6.9 Windows Integration

- MSI or similarly appropriate Windows installer.
- Signed application and updates.
- Uninstaller and startup options.
- Secure local credential storage.
- Local database migrations and integrity checks.
- Display detection and projector selection.
- LAN interface detection.
- Narrow inbound firewall rules.
- Controlled network adapters and ports.
- Local backup and restore.
- Administrator elevation only when genuinely required.

### 6.10 Bethel Cloud and Master

- Website remains the central source of truth for managed content.
- Master manages branches and centrally approved content.
- Master manages branches, devices and application releases.
- Branch Administrators receive branch-only permissions.
- Presentation Operators receive local operation permissions.
- Master is not required to present a local service.

## 7. Multi-Branch and Device Model

Each Windows installation is registered to exactly one branch.

Recommended identity model:

- A device generates a public/private key pair.
- The private key is protected by Windows user or DPAPI mechanisms.
- A branch administrator approves a short-lived registration code.
- Bethel Cloud issues a revocable device credential.
- The server derives branch access from the credential.
- The branch cannot be changed through an editable configuration or database
  field.
- Each credential can be revoked independently.

Do not use MAC address, IP address or computer name as primary identity.

## 8. Branch and Content Isolation

Every centrally managed item needs an explicit scope:

- GLOBAL.
- BRANCH.
- OPTIONAL DEVICE.

A branch must never receive private content from another branch, including:

- Metadata.
- Download URLs.
- Media bytes.
- Sync manifests.
- Device or synchronization information.

Server-side authorization is mandatory even when a direct URL is known.

## 9. Synchronization Model

Synchronization is category-based and one-way.

Examples:

- Songs.
- Announcements and date-specific content.
- Start video.
- Monthly promise video.
- End video.
- Bible databases.
- Backgrounds.
- Posters.
- Local-presenter releases.

Proposed synchronization metadata:

- Category revision/checksum.
- Record IDs and source revisions.
- Asset IDs and SHA-256 digests.
- Scope and target-branch information.
- Soft-deleted record state.

Synchronization must:

1. Read category revisions.
2. Download changed category manifests.
3. Download only missing or changed assets.
4. Verify SHA-256 content digests.
5. Resume interrupted downloads.
6. Stage updates outside the active presentation snapshot.
7. Prepare a complete, verified set of database changes and assets.
8. Atomically switch the database's active snapshot to the prepared set.
9. Preserve the previous snapshot on failure.
10. Never interrupt a live presentation.

## 10. Local Database

SQLite is the leading choice for the local database.

It should store:

- Songs and lyric revisions.
- Bible database references or packaged databases.
- Announcements and dates.
- Media metadata and digests.
- Service order.
- Theme configuration.
- Active and staged sync snapshots.
- Device registration state.
- Network and display settings.
- Presentation recovery state.
- Local-only content references.

Use transactions for synchronization and automatic migrations. Store large media
outside SQLite in a content-addressed asset store.

## 11. Presentation Engine

The presentation engine should be separate from:

- UI components.
- Network APIs.
- Cloud synchronization.
- Theme rendering.
- OBS/browser output.
- Storage implementation.

The engine should maintain an explicit presentation state:

- Active output.
- Selected item.
- Current section/verse.
- Current and next items.
- Blank/clear state.
- Theme and layout.
- Projector and lower-third output configuration.

All outputs subscribe to engine state. State changes must be validated and
preferably observed/transactional, rather than directly mutated by multiple
UI or network handlers.

## 12. Application Technology

Electron with React and TypeScript is the user's selected desktop technology
because of:

- React/TypeScript reuse potential.
- Node.js integration.
- Local HTTP/WebSocket services.
- Existing Windows development knowledge.
- Browser-based Lower Third and Stage View.
- Cross-platform future potential.

Electron limitations, package size, updater security and Windows display
behavior must still be evaluated against actual prototype results.

The system should remain modular enough to replace the desktop shell later.

## 13. Presentation Reliability

Before production use, demonstrate:

- Projection continues during Internet loss.
- Projection continues during cloud sync.
- Sync failure preserves the prior snapshot.
- Application restart restores a usable presentation state.
- Display disconnection does not crash or blank unrelated outputs.
- Duplicate network clients cannot corrupt presentation state.
- Corrupt asset digests prevent activation.
- A blank or clear command cannot be hidden by stale network state.
- OBS/browser outputs reconnect without flickering.
- Output updates remain responsive on a mid-range Windows PC.

## 14. Theme System

The Bethel theme system should be configuration, not hard-coded CSS.

Recommended theme properties:

- Brand mark and botanical assets.
- Light/dark palette.
- Bethel-red accent.
- Wine, grape, olive and sage accents.
- Tamil and English fonts.
- Background variants.
- Bible layout.
- Song layout.
- Announcement layout.
- Lower Third layout.
- Stage View layout.
- Safe-area values.
- OBS transparent modes.

The existing theme tokens in V2/V3/V4 are a strong starting point, but the
desktop presenter needs previewable, versioned and offline-stored theme packs.

## 15. Security

- Never expose remote-control APIs to the public Internet.
- Bind local services only to approved network interfaces.
- Require LAN or local pairing.
- Use short-lived tokens for remote control.
- Keep device credential private keys outside ordinary editable files.
- Add narrow Windows Firewall rules.
- Never disable Windows Firewall globally.
- Use HTTPS for Bethel Cloud.
- Authenticate every sync and media request.
- Never trust a requested branch in the local application.
- Audit registration, revocation and synchronization failures.

## 16. Migration and Source Preservation

EasyWorship migration must:

- Preserve original source IDs and source files.
- Detect RTF/encoding risks.
- Handle legacy Tamil encodings conservatively.
- Never silently corrupt source lyrics.
- Keep original migration reports.
- Preserve the current website library.
- Distinguish EASYWORSHIP-managed songs from WEBSITE-created songs.
- Publish warning/review state accurately.
- Keep source revisions and update history.

The previously discussed 2,879-song staging snapshot is not automatically
reviewed. Preserve its individual review and conversion-warning status.

## 17. Scope Considerations

The following are candidates for later discussion, not agreed exclusions or
milestones:

- Live presentation monitoring.
- Full Master reporting.
- Central backup-to-device UI.
- Broad media editing.
- Automatic local media upload.
- Public remote presentation control.
- Cross-branch content editing.
- Replacing all existing VerseVIEW workflows at once.

## 18. Open Design Decisions

### 18.1 Compatibility

- The office laptop cannot install or run VerseVIEW 7.
- The supplied ZIP cannot by itself certify the localhost protocol.
- Compatibility evidence must come from an authorized branch or test PC, existing
  documentation, network captures or behavior recordings.
- Static web assets in the ZIP provide UI/workflow clues but not a complete
  protocol specification.
- Which VerseVIEW protocol behaviors are mandatory.
- Whether old remote clients must continue unchanged.
- Which screens are expected to feel familiar.
- What workflows can use Bethel's redesigned UI.

### 18.2 Technology

- Electron versus native or .NET shell.
- SQLite access library.
- Update mechanism.
- Installer framework.
- Local HTTP versus WebSocket for remote control.
- OBS browser-source integration details.

### 18.3 Cloud

- Sync API shape.
- Category manifest format.
- Registration endpoint and revocation workflow.
- Device certificate/token strategy.
- Cloud backup of branch configuration.
- Retention and deletion behavior.

### 18.4 Operations

- Who operates the local presentation.
- Who approves a registered device.
- Which network is trusted.
- Which outputs exist at each branch.
- How a branch is initially provisioned or receives updates if it is
  permanently disconnected; ordinary operation must work without Internet.
- Sunday fallback/recovery procedure.

## 19. Documentation Workflow

This file is the living product baseline. The next updates should add:

- Feature-by-feature requirements.
- Compatibility observations.
- Architecture options and recommendations.
- Data contracts.
- Windows integration constraints.
- Acceptance criteria.
- Verified/proposed/decision-needed labels.

## 20. Feature Vision — 22 December 2026

This section records the user's current vision. It refines the earlier
high-level feature list without deciding implementation details.

### 20.1 Overall and visual identity

- Bethel Presenter is a Windows application that is predominantly offline
  ("95% offline" expresses the intended experience, not a measured target).
  Everyday presentation must work without Internet.
- Use the same theme, accents and identity as the V4 website. The actual V4
  light theme uses cream, deep red and gold; its dark theme uses deep
  wine-colored surfaces, light text, olive and gold accents, with botanical
  details. Earlier experimental palettes are references, not a replacement
  for the shipped V4 design.
- Retain VerseVIEW's useful Bible and Lower Third workflows while improving
  song performance, song operation and the remote experience.
- Local network access is separate from Internet access: phone remotes and
  OBS should work over an available local network even without Internet.

### 20.2 Bible and displays

- Focus on Tamil and English Bible presentation.
- Preserve the familiar VerseVIEW verse display experience and existing
  capabilities, including screen selection and aspect-ratio settings.
- Make choosing one language or two languages easier.
- Allow the verse reference to be shown in Tamil, English or both.
- Support font selection and the addition of extra fonts.
- Detect available displays and let the operator select the intended second
  screen/projector and related display settings.
- Exact language arrangement, display behavior and existing VerseVIEW
  settings require further discussion or observation.

### 20.3 Lower Third, OBS and remote

- Preserve the comfortable VerseVIEW-style local browser workflow for both
  Bible verses and songs.
- Offer selectable Lower Third styles identified in the familiar A/B/C/etc.
  manner, with browser-source output usable in OBS.
- Projector and OBS show the same selected verse or song at the same time;
  their presentation layouts can differ.
- When the local Lower Third service is enabled, make verse and song remote
  access available. A phone or other device should connect using the
  presenter's local network address.
- The remote must be easier than the existing song workflow that exposes
  confusing Get/Get Schedule/Present actions.
- Provide a clear song remote with selectable lyric tiles, inspired by the
  ease of EasyWorship's remote experience.
- Provide an IP-accessible display-only view as well as operator control;
  its precise contents and permissions are still to be decided.
- Bethel must have its own implementation. Exact compatibility with
  existing VerseVIEW URLs, styles and clients remains to be verified on an
  authorized machine, and reuse of third-party assets requires permission.

### 20.4 Songs and schedules

- Make searching and presenting songs fast and reliable compared with the
  user's current VerseVIEW song experience.
- Provide a global song search on one side and a schedule area at the top.
- Allow schedules to be saved for later use.
- Show a selected song in preview as lyric/section tiles before sending the
  chosen content live. Provide a clear blank option for live output.
- Make songs available in both projector output and Lower Third.
- Take inspiration from EasyWorship/ProPresenter workflows while creating a
  Bethel interface rather than assuming exact feature or visual parity.
- Support song import/export and obtain website song updates through sync.
  File formats, local editing and conflict behavior still need discussion.

### 20.5 Backgrounds, media and service screens

- Let the local operator add PNG/JPEG images and MP4 videos as backgrounds
  and display them appropriately.
- Provide a default Bethel background for slides, with local import and
  override options.
- Support start, end, monthly promise, yearly promise, prayer and communion
  screens, plus extra posters. A start screen may be an image or video.
- Make centrally managed backgrounds, screens, promises, announcements and
  posters available for download from the website.
- Allow a downloaded announcement or poster to be presented.
- Local-only media must stay local and not be uploaded automatically.

### 20.6 Website synchronization and branch identity

- Each Presenter installation has its own identity mapped to a branch in the
  website administration.
- When the operator selects Sync, the device identifies itself and obtains
  authorized song, announcement, poster, promise and other content updates
  for its branch and shared content.
- New or updated website content should appear locally after a successful
  sync without manual song-by-song re-entry. Whether background sync also
  runs automatically is not yet decided.
- Content synchronization is website to Presenter only; local content is not
  uploaded automatically. Sync must not interrupt presentation.
- Preserve last successfully downloaded content when offline or when a sync
  fails. The server, not a user-editable branch selection, determines a
  registered device's branch.
- Decide separately how website deletions, local edits and saved schedules
  referencing changed songs should behave.

### 20.7 Relationship to the actual V4 application

- The V4 website has a private song library, EasyWorship staging, song review
  status and published lyrics; these can be sources for Presenter, but a
  device-specific sync API does not yet follow merely from their existence.
- V4 currently has one shared current song list, not saved schedule history.
  Its present view shows song sections on the same device; it is not the
  requested offline projector, OBS or remote presentation system.
- V4 theme assets and design provide the visual reference. The desktop
  application needs its own offline-available assets and operator-friendly
  layouts.
- The supplied VerseVIEW ZIP contains local Bible databases, Lower Third and
  Stage View browser assets. Its contents alone do not prove running behavior,
  licensing rights or full protocol compatibility.

### 20.8 Decisions for continued discussion

- Which Bible translations and editions are required, and do we have rights
  to use and distribute their texts and fonts offline?
- Exactly which Bible, projector and Lower Third settings are used today?
- What should the display-only remote show, and who can connect or control?
- Can locally edited synced songs be overwritten during sync as proposed in
  the original prompt, and should the operator receive a warning?
- Are schedules local to each device, shared within a branch, or both?
- Should automatic sync happen in the background in addition to the Sync
  button, and how should changes be applied during a service?

## 21. Proposed Build Order and Synchronization

This is a discussion-oriented dependency order, not a final implementation
plan or a set of fixed milestones.

### 21.1 Agree on the shared content shape

Before building the integration, define a small common representation for
songs and their sections, Bible references, screens, posters, media,
revisions and branch visibility. This lets the offline app use sample or
manually imported content without depending on the website. Exact file
formats and API contracts remain open.

### 21.2 Windows Presenter first

1. Establish the offline application, local data and media storage, V4 visual
   identity, and settings that persist after restart.
2. Build projector/display detection, output selection, aspect-ratio and
   font settings. Provide a clear operator view separate from live output.
3. Build Tamil/English Bible lookup and presentation, including one or two
   languages and Tamil/English/both reference options.
4. Build fast local song search, a schedule area, saved schedules, lyric tile
   preview, sending a tile live, and blank/clear. Use offline content or a
   manually imported test library; the exact import format is undecided.
5. Add local PNG/JPEG/MP4 media, a default Bethel background and local
   overrides. Support the named service screens and presenting posters.
6. Add the local browser service, selectable Lower Third styles and OBS
   browser output, driven by the same selected content as the projector.
7. Add a simpler phone remote with song lyric tiles, Bible control and an
   IP-accessible display-only view. Local network access must not require
   Internet; device access and permissions remain to be designed.
8. Add local backup/restore and reliable recovery. The installer, updates
   and safe Windows/network configuration also need to be designed.
9. Add the Presenter side of device registration and sync. It must remain
   usable with its last good local content when the website is unavailable.

These are areas and dependencies, not an instruction to postpone reliability,
testing, Tamil readability, display handling or security until the end.
Stage View remains part of the wider vision, with its precise behavior still
to be discussed.

### 21.3 Website V5 additions

1. Reuse the V4 song library and review history as the starting point.
   Define which published songs and review states devices may receive.
2. Add Presenter content management for start/end screens, monthly/yearly
   promises, prayer/communion screens, backgrounds, announcements, posters
   and applicable videos. Store media and metadata with suitable limits.
3. Add global and branch targeting, with optional device targeting if needed;
   decide which existing website content should be published to Presenter.
4. Register each installation to a branch; provide identification, approval,
   independent revocation and appropriate administration permissions.
5. Publish authorized, versioned content metadata and media access for
   devices, with per-category change tracking and individual asset checks.
6. Provide the sync endpoints and, if desired, a separately designed manual
   export/import package for disconnected transfer.
7. Add appropriate status and error visibility, retention, recovery and
   backups for centrally managed data and media.

These are proposed additions, not claims about existing V4 functionality.
V4's initial bulk song publication does not automatically reconcile later
EasyWorship snapshots: updates require explicit review/application today.
Whether to add authoritative source reconciliation is a separate decision
and must not silently overwrite website-created songs.

### 21.4 How sync should work

1. The Presenter is registered once to a branch through an approved device
   registration flow. The server associates its credential with that branch.
2. The operator selects **Sync** while Internet is available. Automatic
   background checks remain undecided.
3. The Presenter authenticates. The server determines the branch from the
   device identity and returns only allowed global, branch and optional
   device content, separated by category.
4. The Presenter compares versions and downloads only new or changed
   records and assets, including songs, promises, screens and posters.
5. The Presenter verifies downloads and prepares an update locally. If
   downloads fail or content is invalid, the previous usable data remains.
6. The update becomes available safely without interrupting an active
   presentation. Exact timing of applying updates needs agreement.
7. The operator receives a clear result, including errors and last
   successful sync time. Locally added media is never uploaded automatically.

Cloud-managed local song edits were described in the original prompt as
overwritten by later sync; confirm the warning and recovery experience.
Separately decide how deleted or retargeted cloud content affects local
copies, saved schedules and active presentations. Revoking a device blocks
future authorized sync; it cannot reliably erase content already downloaded
to an offline device.

## 22. Desktop Foundation Status

The development app now detects displays, lets an operator select one, and
opens a separate full-screen output in a blank state. A short practice slide
can be previewed, sent live, blanked or stopped. Escape closes the output;
the application stops output and reports an error if the selected screen
disconnects. The preview is a 16:9 approximation; output fills the selected
display. Windows still controls extended or mirrored display mode.

On 22 December 2026, the user reported that the output worked on their
laptop and external monitor. Photos show separate operator controls and
presentation output, including different preview and live text.

This is not yet a Bible, song, OBS or service-ready presentation system.
Actual projector behavior and physical unplug/reconnect still require testing
on the intended hardware; automated tests simulate the disconnection.

## 23. Windows Architecture and Bible Data

- The user wants to continue building for 64-bit Windows first. One church
  computer may be running 32-bit Windows; its Windows version, system type,
  processor, RAM and display setup still need confirmation.
- The current installer targets x64. Electron 45 provides Windows x64 and
  ARM64 builds, not a 32-bit Windows build. A future 32-bit product would
  require a separate supported runtime/approach and testing, not just
  repackaging the x64 installer. Do not silently downgrade Electron to an
  unsupported release.
- Keep presentation, content models and business rules separate from the
  desktop shell where practical, but do not promise 32-bit compatibility
  without investigating the actual hardware and software constraints.
- The provided VerseVIEW archive contains SQLite Bible files. Both the KJV
  and Tamil files passed a read-only SQLite quick check and share a
  configuration table and a verse-data table. This establishes technical
  feasibility, not rights to use or redistribute their content.
- The English file identifies itself as KJV with a public-domain notice. The
  Tamil file identifies itself as Tamil BSI and names the Bible Society of
  India in its copyright metadata. The archive's separate web-root notice is
  not a Bible-text redistribution license.
- Confirm the terms for using and distributing the Tamil edition in Bethel
  Presenter. Until confirmed, do not bundle or redistribute that Bible text.
  The source archive remains unchanged.
- The user intends private, non-commercial church use. That intent does not
  itself establish a Bible-text distribution license.
- The first Bible prototype allows an operator to select locally authorized
  VerseVIEW-format SQLite files. It stores file paths rather than Bible text,
  supports one verse with Tamil, English or both and independent reference
  language, and retains explicit preview/live and blank controls. It assumes
  compatible book numbering and verse references; matching references do not
  establish translation or semantic equivalence.
- Inspection found 31,102 nonempty verses in each supplied database, identical
  reference sets, and Tamil Unicode in the Tamil data. This is format
  evidence only, not a correctness, rights or projector-readability sign-off.
- Version 0.3.0 adds the initial workflow and an unsigned x64 installer.
  Automated source and packaged-app tests use invented fixture text and cover
  preview/live separation, language selection, persistence, invalid imports
  and missing-file recovery. The installer itself, actual Bible rendering,
  physical projector legibility and real disconnection remain to be tested.

## 24. Bible Workspace Concept

- The user confirmed that version 0.3.0 works on their setup and wants
  separate Home, Bible and eventually Songs pages.
- The user prefers selecting a verse to send it directly to the projector,
  rather than requiring a separate Go live action. Browsing a book or
  chapter alone should not change the live verse.
- The user chose sticky blanking: selecting a verse while output is blank
  keeps the projector blank until an explicit Resume action. The concept
  resumes with the latest selected verse; confirm this detail before
  implementing it in the application.
- `mockups/bible-workspace.html` is a standalone, offline interactive design
  concept, not application functionality. It uses invented sample text,
  simulates output and does not connect to a projector. It illustrates the
  proposed navigation, bilingual chapter view, quick reference selection,
  output status and language controls.
- The user requested bundling the Bible databases in future installers.
  Tamil BSI redistribution permission remains unconfirmed; private,
  non-commercial use does not itself establish that permission. The mockup
  and current installer do not include the Bible texts.
- The user prefers the navigation and projector controls in slide-out panels,
  freeing the main workspace for separate book, chapter and verse lists and
  a large chapter-text area. Book names always show both languages, with
  primary Tamil prominent and secondary English smaller.
- The chapter-text view should optionally hide its secondary-language
  column. That operator-view choice is independent of the projector's verse
  and reference choices, each of which can use primary, secondary or both.
  The updated mockup illustrates these choices; it does not implement them in
  the working application.
- A later mockup iteration puts the Bethel brand beside a compact menu,
  keeps output status and blank/start/stop actions in the header, and
  proposes a contextual Display settings panel and a two-choice chapter-view
  language control. Longer sample lists explore independent scrolling; their
  sample verse counts and text are not a Bible dataset. These are design
  proposals for review, not confirmed production behavior.
- The user wants both a primary and a secondary Bible to be required, with
  Tamil as primary and English as secondary by default, plus Malayalam,
  Hindi and Telugu as available choices. The user requests bundling all
  five; specific editions and redistribution rights must be confirmed before
  doing so.
- The supplied VerseVIEW archive contains databases for all five languages.
  Their metadata identifies Tamil and Telugu as Bible Society of India
  editions. The Hindi and KJV files say public domain; the Malayalam file
  names BSI in its title but says public domain in its copyright field.
  These metadata statements alone do not establish redistribution permission
  for the files or resolve the Malayalam notice. No Bible data has been
  bundled.
- The user chose to keep an already-live slide unchanged when primary or
  secondary Bible settings change. New selections use the new choices;
  this behavior requires implementation and an explicit live-state
  indication in the future application.
- The mockup now illustrates a compact Bible header, a top-bar appearance
  button and separate Bible settings for the required primary and secondary
  editions. Its five languages and extra English edition are fictional
  sample choices; they do not represent bundled Bibles or verified reference
  mappings. The simulated live slide keeps its original editions until a
  new verse is selected.

## 25. Bible Workspace Implementation

Historical implementation notes below describe the earlier build. The current
source now starts a new library with the supplied Tamil and KJV databases,
offers output font and shadow choices, and presents selections immediately
while output is active. Stop/start restores the last live snapshot unless it
was blank or stopped due to a failure, Escape, or disconnection. Existing
libraries are preserved. Numeric reference matching is not semantic
verification. This build is intended for private local use. The media gallery,
service shortcuts, image/video backgrounds and logo overlay are now implemented
locally; website synchronization remains a future concept.

- The working app now has Home, Bible and a clearly unavailable Songs page,
  a top-bar appearance switch and output controls, slide-out Bible and output
  settings, and independently scrollable book, chapter, verse and chapter
  text columns. Books display both selected names; the chapter view can hide
  secondary text independently of projector settings.
- Both Bible roles are required. The local library supports multiple
  user-selected VerseVIEW-format editions labelled Tamil, English, Malayalam,
  Hindi or Telugu. Previous Tamil/English file paths are retained when the
  old settings are upgraded. Files are not copied or bundled.
- The operator must confirm that paired editions use the same book order and
  corresponding meanings. The app rejects mismatched or duplicate numeric
  reference sets, but cannot prove semantic alignment. A changed or missing
  file requires review; editions with different reference sets need an
  explicit future mapping mechanism. Empty verse text is marked unavailable
  and cannot be presented in a selected output language.
- The user confirmed that an output newly opened black must remain black
  until Resume. Selecting while stopped or blank queues the latest verse;
  selecting while live presents it immediately. Blank is sticky, and Resume
  uses the latest queued content. Browsing and changing Bible or output
  settings leave the existing live/queued snapshot intact.
- The main process owns live and queued projection state and checks IPC
  permissions. Output settings show separate selected and live previews.
  Stopping or disconnecting closes output; starting it again opens black.
  Practice text remains an explicit separate action.
- Bible body and reference are laid out separately, centered and fitted to
  the output. A warning is shown when the actual output calculates unusually
  small text or an overflow. The bundled OFL-licensed Baloo Thambi 2 is related
  to the Baloo Thambi font configured in the supplied VerseVIEW archive;
  no archive fonts were copied. Actual rendering and readability require
  verification on the church's projector.

## 26. Service Shortcuts and Logo Overlay Concept

The following paragraphs record the earlier mock and proposals. In the current
private development build, local media imports, bundled defaults, assignments,
backgrounds, audio controls and logo overlays are implemented. The production
gallery does not yet generate thumbnails for locally imported videos. Website
sync and songs remain unimplemented; see the README for current behavior.

The user requested Intro, Prayer, Announcement, Communion, Outro, Monthly
Promise, Yearly Promise and Special Notice shortcuts alongside the output
controls, plus selectable red/white static and long transparent animated logo
overlays. Website-managed replacements are part of the future sync vision.

`mockups/bible-workspace.html` illustrates these ideas only; it does not
change the application, installer or projector. It references the supplied
local 36-second intro, 24-second looping outro and 25-second ending outro.
The mock uses the supplied 10-second animated SVG variants to preview the
transparent logo. Video previews are muted, and a still image may appear in
browsers that cannot decode the supplied videos. The files are not bundled.

The revised mock places individual service shortcuts and output controls in a
shared header on every concept page. Starting for the first time opens blank.
Selecting an available verse or media item while started shows it immediately,
including after Blank; there is no Resume control. Stop hides all output
layers. Starting again restores the last live snapshot, unless the screen was
blank when stopped; in that case it stays blank. Choosing a verse while stopped
does not replace the live snapshot. The mock restarts a restored video from the
beginning; actual video and audio restart behavior needs agreement.

The Media page is an interactive, temporary concept: it offers three default
sample videos and allows local MP4, PNG and JPEG files to be selected for the
browser session. It neither validates their actual content nor persists files.
The eight shortcuts are assignments to gallery items, not separate media
features. The mock uses selectable thumbnail tiles, a selected-item panel,
search, filters and a separate 50-tile layout preview. Uploaded videos use a
placeholder rather than starting many video decoders for thumbnails. Unassigned
slots remain disabled; changing an assignment does not change the current live
snapshot. Imported and eventually synced gallery files share a limit of 50;
bundled defaults do not count toward that limit. The mock clearly warns at
capacity, asks before deleting a local file, unassigns affected shortcuts or
backgrounds, blocks deletion while the file is live, and clears a deleted
stopped snapshot. These are proposed behaviors, not implemented application
features.

The shared slide-background choice supports solid colors and gallery images
or videos. Its choice applies to the next selected Bible verse, not the live
verse; songs remain a future concept. Background videos loop silently and
continue through verse changes. The mock releases the video on Blank or Stop
and starts it again when the background is shown. Background media is dimmed,
but sufficient contrast cannot be guaranteed without checking actual content
and projection.

The mock recommends 16:9 media for widescreen output. It preserves aspect ratio:
backgrounds fill the screen and may crop; directly presented media fits inside
the screen and may have black bars. The mock does not stretch media. Actual
projector aspect ratio and readability still need testing. All eight shortcut
buttons remain visible, wrapping onto additional rows at smaller widths. The
extra header height is a usability tradeoff to review.

The supplied VerseVIEW archive contains a 20-entry background XML list and
separate background thumbnail files. Its web remote sends a presentation
command when a verse is clicked; its lower-third examples use configurable
backgrounds and text fitting. The archive inspected here does not contain the
main desktop application source, so its gallery, storage and sync internals
cannot be inferred from these files. The mock follows the useful visual
thumbnail and direct-selection concepts without copying VerseVIEW assets.

The Output drawer is for quick monitoring and a simulated screen selector.
Logo choices are on the Settings page, which shows the same simulated output
preview and links to Media. Settings are not saved. The mock initially avoids
adding a second logo over media, with an opt-in control. It previews position
and contrast choices, but actual readability and collision avoidance require
design and projector testing.

A future sync should import a website file carrying a service-slot mapping and
automatically replace that slot's assignment. Local manual reassignment is
allowed afterward, but a later mapped sync may override it again. A synced item
deleted locally may return when it is still published on the website. Defaults
remain available offline. Validate and stage updates without replacing a live
snapshot; when there is insufficient gallery or disk capacity, report the
failure and preserve existing media and assignments. Make replacement,
unassignment and cleanup transactional, including recovery after interruption.

Before production, define media size, dimensions, duration, codec and audio
limits; inspect file content rather than trusting filenames, and reject unsafe
paths and unsupported files. Copy imported files to managed storage, release
preview resources, use bounded cached thumbnails rather than decoding dozens
of full-resolution assets or playing many videos, and protect active files from
deletion. Website sync needs
authenticated, verified downloads, safe path handling, versioning, bounded
downloads and clear conflict/error reporting. Test actual playback, resource
use, disconnects, rollback and projector readability. Website sync remains a
proposal; the implemented local features are described in the README.
