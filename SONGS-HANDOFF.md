# Songs: living design and implementation handoff

Last updated: 24 December 2026

This document records the song discussions, analysis and current mock behavior.
Continue updating it as decisions change. The user is still reviewing the design;
do not treat this document or either mock as approval to implement production
features. Record new decisions, unresolved questions and changes to mock
behavior here, and keep [TODO.md](TODO.md) consistent.

## Starting point and references

- [Presenter songs mock](mockups/songs-presenter.html): the current workspace
  under discussion.
- [Website songs mock](mockups/songs-website.html): an earlier concept for
  import, export, duplicate review and reset. It has not been refined to match
  every subsequent Presenter decision.
- [Website library mock](mockups/songs-library-website.html): fictional-data
  concept for search highlighting, warning review and shared-master editing.
- [Website import and recovery mock](mockups/songs-recovery-website.html):
  fictional staging, complete website song backup, reset and restore.
- [Website sync mock](mockups/presenter-sync-website.html): separate fictional
  website sync overview and Presenter check, review and proceed walkthrough.
- [Website media mock](mockups/media-website.html): fictional common pool,
  selective branch access, shortcut assignment and capacity/conflict example.
- [Bible workspace mock](mockups/bible-workspace.html): approved visual and
  workflow reference; the production Bible behavior is described in
  [README.md](README.md).
- [Current Presenter handoff](TODO.md) and [historical design](DESIGN.md).
- [Website-side Presenter handoff](../offline_v5/v4/app/SONGS-PRESENTER-HANDOFF.md)
  summarizes the agreed cross-product behavior and website mock requests.
- Website source inspected: [offline_v5/v4/app](../offline_v5/v4/app/),
  particularly its [song documentation](../offline_v5/v4/app/README.md),
  [song repository](../offline_v5/v4/app/src/songs/repositories/songs.ts) and
  [song schema migration](../offline_v5/v4/app/src/members/db/migrations/0010_songs.sql).
  Check which website source and deployment are authoritative before coding;
  another v4 copy exists under `New_version`.

**Status:** Presenter song management is implemented in the desktop app. The
website now provides an authenticated v1 snapshot; Presenter stores the branch
key using Windows secure storage, downloads a complete snapshot, and stages a
merge for explicit operator review. Local test/build validation is in
progress. Production HTTPS, key provisioning/revocation, object storage and
release behavior remain unverified. The standalone HTML mocks remain
fictional, in-memory design examples and do not prove the production workflow.

### Latest shared sync decisions

- Sync is manually initiated from Presenter. First authenticate and compare,
  then show changes for that computer; apply only when the operator proceeds.
  Cancelling or failing the check must leave the offline library unchanged.
- The operator can select categories, including Media only. Unselected
  categories remain pending. If a selected intro or promise requires a media
  file, show the dependency and obtain explicit confirmation to include that
  file without applying unrelated Media changes.
- Every branch receives the same complete non-retired song library, including
  unpublished songs. The v1 contract carries publication status separately
  from review status and includes generic warning codes, but not Owner-only
  notes. Retired songs are excluded and missing songs are never deleted.
- The requested summary also covers media changes and applicable branch intro
  and monthly-promise changes. Data sources, branch visibility, update and
  conflict rules remain to be designed. The walkthrough is illustrative, not
  evidence of an implemented connection or existing website data mapping.
- Media uses a common website pool with selective branch sharing and separate
  per-branch shortcut assignments. Website deletions never delete downloaded
  Presenter copies; updated media downloads as a separate version, retaining
  the old local version. Downloaded and locally added media share 50 gallery
  slots, excluding bundled defaults. If a local shortcut has been changed,
  show the local and website assignments and ask the operator to choose.
- The agreed website song backup covers songs/IDs, revisions, review
  information and queues, import staging/history and the website song
  schedule. A website hard reset clears that live song area; restoring a backup
  replaces it rather than silently merging and should preserve IDs. Existing
  Presenter or EasyWorship exports are not proven to be website recovery
  backups; a fresh import may create new identities and duplicates on devices.
- Website-managed song backups are planned for private R2 storage, with an
  optional user download. Retain the current successful website backup and two
  previous successful ones; prune only after a new backup is safely retained,
  never after failure, and never delete user-downloaded copies. Temporary
  EasyWorship upload objects are not recovery backups. Presenter song backups
  remain local to the Presenter computer unless the user saves another copy.

## Design direction

- A professional, minimal, reverent workspace in the Bethel design language,
  with light and dark themes. Take workflow inspiration from EasyWorship,
  ProPresenter and VerseVIEW without assuming their internal behavior.
- The website song library and Presenter should feel similar to use, with
  consistent terminology, familiar search/edit/review patterns and related
  visual language. Adapt each to its purpose: the website manages the shared
  master, while Presenter supports offline operation during services. Similar
  UX does not imply shared permissions, verification authority or automatic
  synchronization.
- The user specifically wants the **add new song** and **edit existing song**
  workflows to work the same way on website and Presenter. Carry over the
  whole-song typing/pasting and labeled slide editing approaches, with
  consistent section/slide terminology and review. Resolve metadata and
  section-to-slide mapping consistently across both; differences in where
  changes are saved and who can publish or verify them remain explicit.
- The user is accustomed to EasyWorship: make Schedule, Library, Preview and
  Live understandable and efficient during a service. The existing Bible
  workspace is the quality reference.
- Prefer useful spacing and readable selections. The user rejected a fully
  flat, line-based design and asked to restore rounded cards; the latest
  Schedule and Library rows use subtler alternating shades with a distinct
  rounded blue selection.
- Keep operational song management out of the main performance flow.
  Intro and other existing service shortcuts remain on the left of the global
  toolbar; **Manage songs** and **Go Live** sit on the right in the mock.
- The explanatory click/drag instructions currently shown in the mock are
  design guidance, not an approved requirement for permanent production text.
  Onboarding or contextual help was suggested as a cleaner alternative;
  placement and wording remain open.

## Presenter workspace and interaction

The following describes the current mock and user-requested workflow, not
production behavior:

1. **Schedule** sits above **Library**. Both show titles; the Library does not
   show first-line snippets. Unselected rows alternate very mild shades.
   The selected schedule or library row is blue. Unselected Schedule rows do
   not have the selected row's rounded outline.
2. The Library combines website-managed and local sample songs. There is no
   website/local filter in the current mock. Website songs can be edited in
   place in the demo; Preview indicates local changes. A fuller source and
   override indicator and filter remain open.
3. One click on a song in either Library or Schedule loads it into Preview;
   it does not change Live. Double-clicking either sends that song's **first
   stanza** live. The earlier four-click idea was withdrawn.
4. A single click on a Preview stanza selects it. **Go Live** sends that
   selected stanza; double-clicking a Preview stanza sends that exact stanza
   live. A Live-pane stanza can also be sent with a double-click in the mock.
   There are no Previous/Next live buttons.
5. Output must already be started to send a song. In the mock, the first Start
   opens black; sending a song clears Blank. Stop and restart restore an
   intentionally stopped live snapshot, except when stopped while blank.
   Live lyrics are a snapshot: changing, removing or resetting a library does
   not mutate the current live output.
6. Schedule accepts a song once per song ID. Drag from Library or use **+ Add**
   to add the previewed song; reorder by dragging or with the up/down controls;
   remove with the remove control. Separate IDs remain separate even if titles
   are the same. The mock's Schedule highlight tracks a Schedule selection;
   it is not an indicator of what is live.
7. Preview is blue and Live is red, with explicit **IN PREVIEW** and
   **ON PROJECTOR** labels. Preview and Live have separate stanza lists and
   fixed bottom output areas with 16:9 screens. The sample songs contain seven
   or eight sections to exercise scrolling and repeated choruses. Stanza cards
   grow to fit their lyrics, and the list scrolls instead of overlapping cards.
   The mock scales lyric text and margins with each output screen, retaining
   the same slide proportions when its panel is resized. Very long slides can
   still overflow: automatic fit and a warning need further design. This mock
   does not verify how a real projector renders the slide.
8. Desktop dividers resize Schedule/Library, the three columns, and the
   Preview and Live output areas. Handles also support keyboard resizing;
   mock sizes reset on reload. Smaller layouts use page scrolling.
9. A warning button appears next to an unverified song in both lists. It opens
   an explanation without selecting a song or changing output; Preview also
   displays the warning. Published does not mean reviewed.

**Safety:** Double-click-to-live is explicitly requested but can project
something accidentally. Test real operators and input devices before
production. Search highlights and scrolling must not be confused with stanza
selection, and no search action should change the projector. The existing
Bible/media direct-presentation workflow must not silently change.

### Lyrics warning, acknowledgement and review: discussion

The user wants an end-to-end warning, correction and review workflow. On
24 December 2026 they selected: acknowledgement remembered on this computer
until the song changes; local review for local-only songs and a separate
local check for downloaded website songs; and no Go Live block. They also
requested a way to identify suspicious lines, edit and save, and indicate
that a warning is fine. The mock now demonstrates the workflow below; details
remain proposals rather than a fully approved production specification:

- The mock warning offers **Acknowledge** and **Review lyrics**. Acknowledging
  does not verify lyrics or hide the warning. Review selects the warning's
  song in Preview, shows all slides and leaves Live unchanged. The warning
  itself does not change Preview and never blocks Go Live.
- In the in-memory demo, operators can flag a chosen line with an optional
  note, mark individual issues checked, edit the song, and explicitly confirm
  a whole-song check. Open issues prevent marking the whole song checked.
  Checking one issue never checks the whole song or changes website status.
  Saving changed content clears acknowledgement and local review, and marks
  all existing issue locations stale and open for rechecking. A stale record
  shows its original text without claiming a current line location.
- The mock's simulated review and acknowledgement state disappears on reload.
  The desktop app separately persists local review and acknowledgement data;
  website snapshots carry generic warning codes and never transfer private
  issue details.
- Keep **acknowledging a warning** separate from **verifying lyrics**.
  Proposed: an operator can acknowledge that they saw the warning for the
  current song revision on this device, without claiming the lyrics are
  correct or changing website status. Keep an accessible unverified indicator
  visible; avoid an interrupting pop-up on every presentation.
- Offer an explicit **Review lyrics** path that opens the target song in
  Preview without changing Live. An actual review should compare the full
  current lyrics, all slides, labels and ordering with a trusted source;
  looking at the first slide or clicking acknowledgement alone is not proof.
  If a song is long or mismatches are found, allow review to be deferred.
- Website and local-only songs have different authority. In the inspected
  website, eligible Owners/Pastors can request review of a published song;
  the Owner compares current lyrics against a trusted reference and confirms
  before completing a queued review. Song/queue versions guard against stale
  completion, edits make current lyrics unverified again, and bulk publication
  does not itself verify lyrics. An unverified song is not necessarily already
  queued. See the [website README](../offline_v5/v4/app/README.md) and
  [review queue](../offline_v5/v4/app/src/songs/repositories/reviewQueue.ts).
- Proposed: a Presenter-only acknowledgement never upgrades the authoritative
  website status. A local-only review must be clearly called **reviewed
  locally**, not Owner-reviewed or website-verified. The user also agreed that
  a downloaded website song can be **checked locally** while showing its
  separate website status. Online review requests and propagation of review
  status need an explicit package/sync contract; the Presenter is offline-first
  and does not currently upload.
- Proposed review sequence: show the song-level warning and any known issues;
  open the target song in Preview; let the operator flag a stanza/line and
  optionally add a note, or explicitly mark an identified issue checked after
  comparison. Offer editing and saving. The user's revised direction is to
  edit the downloaded website song in place on this computer, not create a
  second visible song; the website master must not silently change. A local
  song can also be edited. Neither action changes the current Live snapshot.
- Do not imply that every unverified song has an identified bad line:
  unverified is song-level. The inspected website stores issue codes, optional
  section and detail, while bulk-published issues can have no section; its
  staging conversion has paragraph-level information, not guaranteed exact
  line/character locations. Highlight a precise place only when a reliable
  location is available or the operator selects it; otherwise show a
  song-level issue. The user wants the website improved to retain usable
  warning locations where possible. Source paragraph indices cannot safely be
  assumed to be displayed line indices; labels, empty paragraphs, subsequent
  edits and conversions require explicit mapping and revision tracking. Some
  warnings genuinely have no exact location. The Presenter package mapping is
  not defined.
- Proposed outcome choices must distinguish **acknowledged**, **issue checked
  locally**, **needs correction** and **reviewed locally**. Marking one issue
  fine is not the same as reviewing the entire song. A complete local review
  should explicitly confirm comparison of all lyrics with a trusted source;
  open issues should not be silently treated as resolved. Local review never
  claims that the website Owner verified a song.
- Tie any local acknowledgement or review to the actual song revision and
  invalidate it when relevant content changes; don't silently carry trust
  across an update, replaced local copy or restored lyrics. Preserve flagged
  notes across edits, but if their line location is no longer reliable,
  require reattachment or show them as needing review rather than pointing to
  a different line. Define precisely which changes invalidate acknowledgement
  or review and how to reconcile website status changes. Acknowledgement
  should not conceal new conversion issues or other warnings.
- Open decisions include the exact flagging interface, how issue checks and
  editing interact, acknowledgement/review invalidation boundaries, local
  review permissions/audit details and manual handoff of fixes to the website.
  No blocking modal should be introduced into the requested live workflow.

### Revised direction: local edits to website songs

- On 24 December the user reversed the earlier separate-copy approach: edit
  the downloaded song locally in place, keeping one visible library entry and
  the same schedule reference. They indicated an existing schedule entry can
  automatically use the locally edited song. Preserve the current Live
  snapshot until another explicit send. The mock now demonstrates this
  in-memory behavior and no longer offers **Make local copy**.
- Proposed safety model: retain the last website version as a recoverable
  base and the local correction as an override associated with the same
  website identity; this is one visible song, not a second library entry.
  Clearly indicate that the local words differ from the website. Do not
  automatically upload or imply the website has been corrected.
  The mock retains an in-memory website base, but does not implement a
  restore, real sync, comparison or conflict resolution.
- The user agreed that website sync must not silently overwrite local
  corrections: if the website sends a changed song, retain both versions, show
  the conflict and allow comparison and an explicit choice. Define handling for
  website deletion,
  restored revisions, metadata-only changes, export, backup and reset before
  implementing. The package/version/sync protocol does not exist yet.
- Verification of the website's old words must not be inherited by locally
  changed words. Website review status and local acknowledgement/review are
  distinct and tied to the content actually reviewed. Website-side changes
  must not silently erase local flags, acknowledgements or corrections.
  Exact reconciliation and whether unchanged local checks survive a
  metadata-only update remain to be decided.

### Output resizing and lyric readability

- The user wants each small output screen to remain a proportional view of
  the slide: resizing the Preview or Live panel must scale the lyrics and
  margins with its 16:9 screen, rather than keep a fixed-size font that changes
  wrapping or cuts off text simply because the panel is smaller. Resizing an
  operator panel must not change the live slide's content or appearance.
- In the current mock, each screen sizes its lyrics relative to its own width.
  Preview and Live use the same proportions; their panel sizes can differ.
  The stanza cards above expand to fit multiline lyrics, including Tamil, and
  the list scrolls. Long unbroken text and labels wrap within the cards.
- Browser checks used multiline Tamil and compared Preview and Live at desktop
  and narrow sizes. Shrinking Preview from roughly 299 px to 148 px wide kept
  the screen ratio and text-to-screen ratio consistent; the Live screen and
  selected live lyrics stayed unchanged. This validates the mock only, not a
  physical projector or exact production rendering.
- A very long slide can still overflow even with proportional scaling. The
  user can split it into smaller slides in the mock; automatic fitting,
  minimum legible font size and overflow warnings remain open decisions.
  Production needs a shared, tested rendering/layout contract for Preview and
  actual output, including font loading, line breaks, margins, backgrounds,
  different display ratios and real-projector verification. Do not treat the
  mock's fixed 16:9 proportions as proof of other display configurations.

## Song backgrounds and logo: agreed direction

Agreed on 23 December 2026; this is a design decision, not an implemented
feature or functionality present in the song mock yet.

- Use the user's selected slide background and logo settings as the starting
  appearance for songs. On a fresh Presenter configuration the background is
  black and the logo is **none**; previously saved choices may be different.
  Starting output initially opens black, not a background or logo by itself.
- Changing a song's background or logo should show the proposed appearance in
  Preview first, without changing the existing Live output. The next **Go Live**
  or action that sends from Preview, including a song or Preview-stanza
  double-click, applies the previewed appearance together with the lyrics.
- Moving among the current song's stanzas from the Live pane keeps that live
  song's existing appearance. It must not accidentally apply an uncommitted
  Preview background or logo. Blank hides lyrics, background and logo.
- Treat the live song's appearance as part of its snapshot. A staged change
  must not change Live until explicitly sent; show clearly when Preview and
  Live differ. If media is missing or unreadable, surface the problem rather
  than silently substitute a different appearance.
- Existing production behavior is different: changing the background affects
  the next Bible verse, while logo settings can affect live output immediately.
  Song staging must not silently alter that Bible/media behavior. A separate
  pending appearance may be needed rather than changing the existing global
  setting as soon as the operator experiments in Preview.
- Still to design: where the background/logo controls live; whether song
  appearance is global, per song or per schedule entry; how defaults and
  changes persist; how to discard staged changes; and what happens when
  switching between songs, Bible and service media. Confirm these before
  implementation.
- Test contrast, cropping, video loading and playback continuity, logo
  visibility, blank/stop/restart and actual projector output. Background videos
  in the current production Bible workflow loop silently; avoid promising
  identical timing between separate Preview and Live video players.

## Adding a local song: paste and review

Agreed: users should be able to type or paste lyrics and choose a
section label above each resulting slide. In the Presenter mock, open
**Manage songs → New local song** and enter a title. Either type or paste the
whole song and choose **Generate slides**, or choose **Start with a blank
slide** and enter slides individually. Both paths use the same review cards.
In whole-song entry, a **blank line**, not two spaces inside a lyric line,
starts the next slide.

- Each block becomes an editable slide card. Choose Stanza, Verse, Chorus,
  Pre-chorus, Bridge, Tag, Intro, Outro or Other, and adjust the slide label
  such as `Verse 1`. Labels are for the operator and are not projected as
  lyrics. Cards can be added, duplicated, removed and reordered; local songs
  can be edited afterward. A custom label is not overwritten when changing
  the section type. Changes do not modify an existing live snapshot.
- Pasted text is never automatically stripped as a label. If a recognized
  heading such as `Verse 1` is the first line, the mock offers **Use first line
  as label**; the user chooses whether to move it out of the lyrics. This
  avoids silently deleting a lyric line that looks like a heading. Review all
  cards before saving.
- Keep original line breaks within each block and include repeated choruses
  explicitly in the intended order. Duplicate a card to create a repeated
  chorus; duplicates are independent, not linked to the original. The mock
  does not infer a song order or automatically repeat a chorus. Returning to
  song entry warns that card edits will be discarded; choosing a blank slide
  with text already entered warns that the text will not be added.
- The mock is an in-memory simulation: new songs and edits disappear on reload
  and are not uploaded or saved to a file. Paste only lyrics the user has
  permission to use.
- **Edit song here** works for either source. **Edit entire song** opens the
  lyrics together in one text area; blank lines separate slides. **Review
  slides** returns to the cards before saving. When the slide count is
  unchanged, labels remain in position, so reordered lyrics require label
  review. A changed count requires confirmation and resets all labels to
  Stanza labels for review. Canceling preserves the existing cards.
- Website section kinds currently include verse, chorus, pre-chorus, bridge,
  other and unclassified; source labels such as Tag can map to `other`.
  Website sections can also contain blank lines within a section. A Presenter
  slide is therefore not necessarily the same thing as a website section.
  The eventual import/export mapping must preserve section type, labels,
  paragraph/slide boundaries and repeated content; the contract is not yet
  defined. Do not silently flatten or reclassify website songs.

### Reference screenshots and remaining questions

- The user supplied [screenshots](sc/) of EasyWorship and VerseVIEW. The
  EasyWorship image shows a song editor with a label area. The VerseVIEW
  Add/Edit screenshot shows numbered slides with Add, Duplicate, Delete and
  Create; its Create screenshot shows Primary and Secondary text boxes plus
  Generate Slides and Transliterate. The user explains that Create accepts
  a whole song and generates slides. The screenshots do not establish the
  exact blank-line parsing rules or the behavior of every control.
- The mock borrows the two entry approaches and editable labels, not the
  screenshots' layouts. It does not implement a secondary-language track,
  transliteration or the other metadata visible in the reference. Discuss
  bilingual alignment, transliteration, alternate titles, author and other
  metadata separately before promising or implementing them.
- A blank line can be intentional spacing within a slide or an accidental
  separator; users need to review and correct boundaries. A long verse may
  span multiple slides while remaining one semantic section; do not equate
  sections and slides in the eventual website integration. The current mock
  does not link repeated slides or model multi-slide semantic sections. These
  need product decisions and a data contract before implementation.

## Search

- Two modes, above the search field: **Title** (default) and **Title + lyrics**.
  Search is case-insensitive, uses Unicode NFC normalization and partial text
  matching. For example, `hope` finds `A song of hope`. The typed query is
  retained when switching modes.
- Matching title text is highlighted in the Library and Preview title. In
  Title + lyrics mode, matching lyric text is highlighted in Preview. Clicking
  a result scrolls its first lyric match into view when present, but does not
  select the matched stanza. The selected stanza and Go Live target remain
  explicit. Search highlights do not appear in the output screens or Live.
- The mock searches titles and lyric text, not section labels as a separate
  field. Searching `bridge` finds the sample songs because that word appears
  in their lyrics; it does not guarantee every section labeled Bridge is
  returned. Multiple matches are highlighted, but there is no next/previous
  match navigation.
- The inspected website also offers title and titles-plus-lyrics modes,
  searching `title`, `title_tamil` and, in the second mode, section text.
  It normalizes case and Unicode and uses substring matching. Its list can
  show a matching lyric line; the Presenter mock intentionally remains
  title-only. Neither behavior establishes fuzzy spelling or transliteration.
- Consider search speed on a real offline library, Tamil grapheme rendering,
  multiple matches and accessibility. Do not promise typo tolerance, Romanized
  Tamil search, ranking or section-label search without an explicit decision.

## Library ownership and data flow

The direction agreed in discussion is:

```text
EasyWorship backup ----> Website review/publish ----> Website master
Presenter local export -> Website review/publish ----> Website master
Website master --------> Presenter website package OR download-only sync
Presenter local songs --> Manual export only; never automatic upload
```

- The website is the shared master for website-managed songs. Presenter must
  work offline using its locally available copy; initial songs are expected
  from a website package rather than bundled automatically.
- Website-to-Presenter package import and download-only sync are two ways to
  receive website content. They should use consistent validation and review
  rules. Sync never automatically uploads local Presenter songs.
- Presenter also has local-only songs. Local edits to a downloaded website
  song remain on that same visible entry in the mock, not a separate song.
  Website updates must not overwrite local-only songs or silently discard
  local overrides. Hiding a website song locally is not deletion from the
  website.
- Presenter can explicitly export local songs for the website Owner to review.
  That manual transfer is distinct from download-only sync and from a complete
  device backup.
- The website concept offers EasyWorship backup import and Presenter-package
  import, both staged for review. Actual Presenter package formats, APIs,
  authentication, offline storage, sync scheduling and recovery are not yet
  specified or implemented.
- EasyWorship is an important fallback. Exporting songs back into EasyWorship
  has **not** been verified; investigate supported formats and test real
  interoperability before making any promise.

### Import, export and sync: proposal for discussion

On 24 December the user proposed a hard-reset-and-import path to replace the
entire Presenter library, and a normal update path that adds and changes songs
without deleting missing songs. They asked whether automated sync could reuse
the import workflow. These are design directions, not an implemented contract.
The user clarified that website song exports should contain the full library,
the website is the master, and reset/replacement is the deliberate clean-start
path when in doubt. They expect these operations outside a service and do not
want extra service-time workflow restrictions.

- The user delegated the format choice to an architecturally sound,
  industry-standard approach. Choose versioned UTF-8 JSON as the
  machine-readable song interchange, with explicit package intents for
  website-to-Presenter and Presenter-to-website submissions. Backup/restore
  is a distinct purpose and must preserve its full agreed scope; its storage
  container is not yet fixed. JSON is a standard data format, not a claim of
  an existing universal song interchange standard. The exact schema,
  validation rules, file extension and implementation remain to be defined.
  Website Word/PDF exports are designed for sharing, not lossless interchange.
- The planned website song export is a complete library snapshot, not a
  selected-song export. Identify the originating library, schema version,
  snapshot and export time, and carry song identities, versions and current data. Include
  supported metadata, website review status and available warnings with honest
  location/revision context. Counts and validation help detect errors but do
  not by themselves prove a file is complete or trusted. Preserve website
  semantic sections, ordering and text without assuming a section is a single
  Presenter slide. The exact reversible slide mapping remains open.
- An update/merge should match by trusted library identity and stable song ID,
  add new songs and update unchanged local website copies. Missing records are
  not deletions. A complete snapshot can be merged this way too; a true
  incremental delta needs a known base/cursor, ordering and recovery if a
  delta is missed. Reimports should be idempotent. The user considers the
  website the master and can intentionally reset/replace from a chosen
  package even if older; show the source and export date so that choice is
  informed. Exact handling of older packages during normal merge remains to
  be agreed. Same-title matching is only a suggestion.
- Where local edits and website changes overlap, preserve both and require an
  explicit conflict decision; never silently discard the local override.
  Separate website status from Presenter acknowledgement and local checks.
  Local-only songs, hidden state and schedule references must not be silently
  removed by ordinary updates.
- A hard reset explicitly empties all songs on that Presenter, including local
  songs and overrides, and does not change the website. A subsequent import
  populates the empty library with only the package's contents. The user chose
  to also offer a safer staged **replace entire library from file** operation:
  validate the package first, confirm scope and a recoverable backup, then
  replace atomically so validation or application failure leaves the old
  library intact. Standalone reset remains separate. Website exports are full
  library packages, but invalid, incomplete or intentionally empty files still
  need explicit handling; never treat an accidental empty file as a full wipe.
- The user also wants occasional website hard reset, relying on EasyWorship
  or Bethel Presenter backups. The user chose a full website-library restore
  goal: preserve song IDs and review information, not merely restore lyrics as
  a fresh library. Neither existing backup type has been proven to do this or
  restore issues, history and schedule. Specify the full restore scope and
  test a real round trip before relying on any backup. If reset/reimport
  generates new IDs, existing Presenter links and overrides can no longer be
  assumed to match; define a reconciliation path.
- The user expects reset/import outside service time and does not want extra
  operational gates for Schedule or Live. This does not establish their exact
  data behavior on replacement, which still needs specification; the mock's
  existing Live snapshot behavior remains as previously discussed.
- The user confirmed the Presenter management page should include normal
  import/merge, staged replacement from a file, standalone reset and backup.
  Keep the current successful version plus two previous successful versions
  of app-managed imported JSON history and app-managed backup history. Prune
  older app-managed history only after the new operation succeeds and the
  retained history is safely in place. Never delete user-selected source files,
  manually exported backups or unrelated data. Failed or incomplete operations
  must not prune recovery history. Define validation, atomicity and recovery
  semantics before implementation; a structurally valid backup is not proof
  that a full restore has been tested.
- A Presenter submission is a manually selected set of local songs or proposed
  corrections, not a device backup or a website verification. Website import
  should stage and show differences to an authorized reviewer; do not silently
  overwrite the website. Proposed corrections for a website song should carry
  its identity and base revision so a changed website master raises a conflict.
  The website's current staging/update workflow does not yet support this
  proposed Presenter format.
- A full Presenter **song** backup is separate from song interchange. The
  user chose to include songs, local edits and overrides, review notes and
  flags, hidden songs, and the song schedule so that they can be restored.
  Include the associated identity/base and revision context needed to restore
  these correctly; exact format and restore mechanics remain open. This scope
  does not include unrelated Bible or media data. No package should include
  unnecessary credentials.
- Automated download-only sync can reuse the same normalized song schema,
  validation, conflict detection and apply rules as file import. It still needs
  identity/authentication, permission checks, cursors or snapshots, retries,
  interrupted-download recovery, version compatibility and deliberate deletion
  policy. A downloaded package must be trusted and validated, not merely
  accepted because it claims a website identity. No automatic Presenter upload
  is implied.

### Branch and device authentication: discussion

- The user chose one shared credential per branch, configured in that
  branch's Presenter installations to authorize song and media sync. Access
  scope for each content type remains to be decided; song sync is still
  download-only.
- Trade-off: all computers using the same branch credential are affected by
  its revocation or rotation, and a shared credential alone cannot identify
  which computer made a request. Have a clear reconfiguration and rotation
  procedure; a per-device credential was discussed but not selected.
- Grant only explicitly needed capabilities, such as song download or media
  download. Server derives branch and permissions from the credential rather
  than trusting a client-supplied branch. Define what songs/media are shared
  versus branch-specific before implementing.
- Use standard, well-reviewed security libraries and strong random credentials
  (for example 32 random bytes, not 32 bits). Never put long-lived secrets in
  source code, installed binaries, logs, ordinary exports or backups. Verify
  platform-protected credential storage is available and appropriate in the
  actual Presenter environment. Restrict key provisioning and revocation to
  authorized administrators; design rotation, request limits and secret-free
  audit records. Do not claim a shared key authenticates a specific device.
- Sync failures or revoked credentials should report the problem without
  destroying the offline library or stopping local presentation. Authorization
  never substitutes for package validation, conflict handling or explicit
  delete/replace semantics. No device enrollment, credentials or sync have
  been implemented.

## Identity, duplicates, imports and deletion safety

These are design principles and proposed rules; the package contract and
precise review UX still need agreement:

- **Copy entire song** in the mock copies the current lyrics, including repeated
  slides in order, with blank lines between slides; title and labels are omitted.
  If clipboard access fails, it displays selectable text for manual copying.
  This does not create another library entry. Final formatting remains open.
- The same trusted website song identity should update its existing
  website-managed copy, rather than create another copy. Website song UUID and
  version are candidates; verify identity, version and conflict rules in the
  eventual contract. EasyWorship source IDs may not be stable across backups.
- Similar titles or lyrics should produce **possible duplicate** suggestions
  for human review, never silent merging. Same title may mean different lyrics
  or arrangements. Users need enough information to compare complete songs,
  preserve both, choose a version or defer a decision. Exact matching and
  thresholds are not decided; the mock uses a fixed example.
- Planned website song exports contain the full library. Normal merge does not
  delete songs absent from the package. Any future selected-song website
  package would need an explicitly distinct scope; it is not the current
  export direction. Deliberate full replacement is a separate action.
- Failed, stale, incomplete or accidentally empty updates must not silently
  destroy the last good library. Validate and stage changes, explain proposed
  removals and retain a recoverable backup. Define explicit behavior for an
  intentional empty replacement; do not assume it is safe to auto-apply.
- The user wants a protected master delete/flush option on both website and
  Presenter so a clean library can be restored or synced. Scope differs:
  website reset affects the shared website library; Presenter reset affects
  that computer's website and local-only songs, not the website. Both need
  clear consequences, verified recoverable backup, explicit confirmation and
  a tested restore path. Existing live output should remain unchanged.
- The user clarified that a Presenter song-library reset means an empty song
  library on that computer: downloaded website songs, local-only songs and
  local edits to website songs are all removed from the active library. It
  does not reset the website or other Presenter computers. The Presenter mock
  also clears its demo schedule; production schedule handling and whether a
  later sync repopulates songs still need an explicit design. This is not a
  request to reset unrelated Bible or media data.
- Website schedules, revision history, foreign keys, backup retention and
  already-synced devices complicate deletion. Decide exact retention, schedule
  handling, permissions and device propagation before implementing reset.
  Prefer staging a clean replacement before switching the active library.

## What exists on the website today

The inspected [website README](../offline_v5/v4/app/README.md) describes an
Owner-only EasyWorship backup import that is **in development and off by
default**. It stages converted songs, and publishing/review is deliberate.
Bulk publication does not make unreviewed lyrics reviewed; a clean conversion
does not prove lyric correctness. Source and revision history are important.
The original ZIP stays with the Owner and should be retained.

The website's existing Word/PDF exports are for reading and sharing, not
Presenter song packages. Its private current schedule is a single shared
Owner/Pastor list, with no saved schedule history; its present view does not
control the projector or provide the offline Presenter. A Presenter schedule
and this website schedule must not be assumed to synchronize.

## Before implementation: decisions and verification still needed

### Parallel implementation boundary

The user wants a separate chat to work on Presenter while website design
continues. Presenter-only work can be developed against the approved mock and
local interfaces and persistence; no website API, package schema or sync
integration should be presented as complete until the shared contract is
agreed. For this parallel task the user requests no third-party calls,
dependency installs, app installation or application tests/launch; build the
application/installer with existing tools only when coding is finished.
Report any validation not performed. Avoid both chats simultaneously editing
the same files; coordinate changes to this handoff. The website mock remains
separate from real website changes. Preserve existing Bible/media behavior.

The following are **recommendations for discussion**, not approved contracts:

- Use versioned UTF-8 JSON for song interchange with explicit package purpose.
  Website song export, Presenter submissions and full backup/restore have
  different scopes even if they share a song structure. Backup container,
  schema details and filename extension remain open. A filename extension
  does not itself validate a file.
- Website-to-Presenter song records should preserve the website's stable
  library/song identity and version, title/Tamil title, available metadata,
  ordered semantic sections with labels and exact text, review status and
  honestly located warnings. How to represent individual Presenter slides and
  future bilingual content is still open. Full website backup is distinct
  from a full Presenter song export.
- **Agreed:** for a website section containing blank-line-separated lyric
  blocks, display each block as a Presenter slide while retaining its
  original section identity, label, order and original text. Single line breaks
  remain inside a slide. Unchanged website content should round-trip without
  losing information. Explicit repeated sections remain repeated; no automatic
  chorus insertion. How edited, inserted, reordered or merged slides are
  submitted back to a semantic website section requires an explicit mapping
  and review.
- For a website update: if the local website song is unchanged, apply the
  incoming update; if the same website song also has local edits, preserve the
  old website base, local version and incoming version for comparison. An
  explicit replacement can discard local data after confirmation and backup.
  Exact handling of metadata-only updates and older merge packages is open.
- Backup should be a verified, restorable snapshot, not merely a song export.
  The agreed Presenter song backup scope includes songs, local edits,
  review/flags, hidden songs and the song schedule. Website restore must
  preserve song IDs and review information; revision history, queues, users,
  schedule and other relations need explicit scope. Test restoration without
  affecting other data. Presenter cannot restore website history it never had.
- For real sync, initially consider reusing full snapshots and the same merge
  rules as manual import, before adding incremental deltas. Authentication,
  incomplete downloads, retries, older snapshots and deletion behavior still
  need a contract. No automatic upload is implied.

1. Approve the final Presenter and website screens, including warning details,
   similar-title/source identification, onboarding and optional source filter.
2. Confirm search scope, matching, highlighting, accessibility and performance
   against real Tamil/English songs; clarify whether section labels should be
   searchable and how multiple matches are navigated.
3. Define persistent song/section models, IDs, schedule persistence and
   duplicate-review decisions; confirm which website statuses and review
   metadata travel in packages.
4. Specify and test package formats, trust/authentication, compatibility,
   one-way sync, full-library export, conflicts, failed updates and safe
   reset/restore across multiple devices.
5. Validate live-output safety, double-click timing, repeated choruses, resizing,
   keyboard access, long titles, offline behavior and actual projector
   readability on church hardware. Avoid conflating mock/browser tests with a
   real projection or interoperability test.
6. Check and respect rights for actual songs, lyrics, backups and any assets.
   Never assume that the mock's fictional content grants production rights.

## Handoff to a new implementation chat

When the user says the design is ready, start the next chat with:

> Read `Bethel_Presenter/SONGS-HANDOFF.md`, `Bethel_Presenter/TODO.md`, the
> current Presenter and website song mocks, and the relevant production code.
> This is a living design, not proof that songs or sync exist. Confirm open
> decisions with me before implementing; preserve existing Bible/media output
> behavior and my data. Implement only the approved scope, add focused tests,
> and distinguish simulated, automated and real-device validation.

Do not begin implementation merely because this handoff exists.
