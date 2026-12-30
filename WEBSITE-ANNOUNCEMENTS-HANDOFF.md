# Website -> Bethel Presenter announcements handoff

Date: 28 December 2026  
Audience: website implementation agent and Presenter implementation agent  
Status: Presenter 0.7.5 client implemented against frozen v2 below; website source is now implemented and packaged, but is not deployed and Presenter interoperability is not yet verified.

### Implementation update — 29 December 2026

The website agent reports that the branch-authorized announcement snapshot,
private immutable PNG artifacts, authenticated asset route and cleanup are
implemented in the separately packaged
`D:\Personal\church_final\offline_v5\BethelWebsite-v2.zip`. Reported fictional
verification: PostgreSQL/LocalStack announcement integration, 18 announcement
unit tests, typecheck, targeted ESLint and optimized build passed. Hosted
storage, deployment, production migration and Presenter cross-side tests have
not been run. This status does not authorize deployment or production access.

Presenter already requests the matching v2 snapshot and exact asset-version
routes. Its local date-range filtering is source-side UI behavior. Presenter
focused fictional checks pass, but the application was not launched and no
website response was consumed end-to-end. Treat compatibility as unverified.

**Website agent discussion request:** see section 12 for the newly requested
announcement date-range/history APIs and the separate website-song export
format problem. Assess the alternatives and devil's-advocate cases first;
return a proposed contract and unresolved choices to the user. Section 12 is
not authorization to deploy, alter the frozen v2 endpoint, restore an archive,
change Presenter production code or claim interoperability.

## 1. Read this first

Build **Bethel Announcements**: a Presenter workspace that manually downloads
the branch's eligible website announcements, prepares readable slides locally,
previews them and sends them to the normal congregation output explicitly.

The website supplies authoritative, branch-resolved **content and eligibility**.
Presenter supplies **presentation, local preparation, Preview and frozen Live**.
Do not scrape public pages or send website-generated slide screenshots instead
of structured content.

The functional and visual reference is the
[interactive announcement design mock](mockups/presenter-announcement-designs.html).
The user explicitly retained this original large-font slide design as the
presentation baseline. The final workflow mock around it is for user review,
not authorization to replace production UI.

It now includes Overview, inclusive Date range, Design & Live, and
Decisions & edge cases. Its seven treatments and 30 selectable edge cases use
the original slide renderer and one shared simulated Live, not a second
embedded studio. Custom ranges, Sunday-to-Sunday (eight dates), ten days
including the start, and separate general/no-date groups filter posts without
trimming their slide sequences. Check/review/details-only Apply, selected
download-size planning, 500 MiB refusal, interrupted-download retention,
offline protection and expiry/retry are explicitly in-memory simulations.
The companion [workflow script](mockups/presenter-announcements-workflow.js)
and [workflow styles](mockups/presenter-announcements-workflow.css) must stay
beside the HTML. `?studio=1` opens the slide studio without the workflow shell.

Mock validation passed with exit code 0: 11 cached-Chromium browser check
groups, all 37 regular/edge-case initial views, 142 packed-week slide-fit
checks across both languages/ratios/text sizes, and no document-width overflow
across four views at 1440, 1366 and 390 pixels. Opening/week/daily/detail font
metrics, colors and logical dimensions matched the standalone renderer.
Adaptive weekly tiles retain wider busy dates, with equal-height neighbouring
cards and meeting counts consistently below their date labels. Browser checks
verify those alignments alongside readable fitting.
Check, Apply, browsing, capacity refusal, interruption and expiry left frozen
mock Live unchanged. The separate isolated checker passed 1,224 simulated
combinations and 21,405 assertions. No page errors or external requests were
observed. These are mock-only checks: fictional/historical content, no real
downloads, persistence, Presenter launch, projector or website interoperability
verification. Do not describe them as production end-to-end testing.

### Approved application visual port — 0.7.6

The user approved bringing the final mock into the application. The
[real workspace](src/Announcements.tsx) now has Overview, Date range, Design &
Live and Decisions & safeguards, using the existing real library/IPC instead
of fictional mock actions. The [shared slide renderer](src/announcementSlides.ts)
and [styles](src/announcements.css) use the original presentation compositions
and symmetrical adaptive weekly tiles. Generated split-date counts distinguish
the page subset from the complete date total. Existing website payload,
credential, timeout, retention, cache, persisted design and Live contracts
were not changed.

Filters no longer clear the selected Preview or release its image protection.
Complete Apply still removes an absent selected post. Frame fitting uses a
logical offscreen measurement host, independent of whether the studio tab is
visible, so browsing does not change slide fitting.

Application-port validation: typecheck/build and 15 focused tests passed;
seven isolated Chromium check groups passed using actual React/rendering code
and a fictional in-memory IPC bridge, including 145 weekly slide-fit checks.
This is not an Electron desktop or website integration run. No app/installer
was installed or launched, no website files or real libraries were modified,
and no hosted/projector/OBS/Stage readiness is claimed.

The unsigned
[0.7.6 installer](release-announcement-design-0.7.6/Bethel-Presenter-Setup-0.7.6-x64.exe)
was packaged with existing local tools, publishing disabled and Node network
requests blocked (exit code 0). Executable icon/metadata editing and signing
were skipped. Archive testing passed with a trailing-data warning (exit code
0); all 87 compiled files match the build byte-for-byte, and bundled Bible,
media and font-licence resources were preserved. It was not installed or run.
The [README](README.md) records its size and SHA-256.

**Scope of this handoff:** announcements only. Preserve existing songs, Bibles,
media, shortcuts, Stage View and projection behavior. Do not silently extend the
song/media v1 payloads. Do not implement unresolved policies as assumed defaults.

### Decision labels

- **Confirmed:** a user decision or approved mock behavior.
- **Proposed:** a concrete integration recommendation requiring agreement between agents.
- **Open:** ask the user before committing the consequential behavior.

**Implementation update:** sections below originated as a proposal. The final
Presenter decisions and exact frozen parser contract in **section 11** supersede
any remaining proposal/open wording about client behavior. Website-owned
expiry defaults, precedence, overlapping-post and Next-selection policies
remain website decisions requiring user agreement. Do not invent these in
the serializer. The website is not made interoperable merely by this client build.

## 2. Confirmed business and presentation behavior

### Publication, audience and dates

- Use the saved website origin and the **same read-only branch credential** used
  for songs/media. One credential is shared by the branch's Presenter installations.
  Rotation affects every installation using it.
- Return published, website-visible announcement content eligible for that
  credential's branch, including applicable all-branch and joint meetings.
  Resolve separate branch arrangements on the server.
- Exclude drafts, archived/withdrawn content, other branches' private content,
  Owner-only notes, private review reasons and administration data.
- The decision to distribute **unpublished songs** does **not** make unpublished
  announcement posts eligible.
- "Active" means **eligible to announce**, not "the meeting is happening now".
  A future meeting can be announced before its meeting date once its display
  window has started.
- Dated posts cease to be active after their final applicable date in
  **Asia/Kolkata**, not at the meeting's exact ending time and not at the
  laptop's local midnight.
- Include eligible published image/gallery posts. The website needs an expiry
  policy for all image posts; its defaults and treatment of existing albums
  still require a decision.
- Historical calendar pages are not an active-feed API. Public historical links
  may remain accessible without making those posts currently active.
- Preserve multiple meetings on one date, including distinct meetings at the
  same time. Never identify or deduplicate meetings by title/time alone.
- Keep cancelled meetings visibly labelled. Exclude explicitly removed weekly
  rows everywhere; removal takes precedence if both flags are set.
- A cancelled-only date remains visible while its announcement window is
  eligible. A removed-only date creates no empty overview.

### Seven slide treatments, not seven new database post types

| Treatment | Content needed | Presenter behavior |
| --- | --- | --- |
| Single-date meeting | Every meeting on that date, individual times, venues and details | Title/date opening, meeting overview when useful, full details |
| Multiple specific dates | Explicit ordered dates and all meetings per date | Clubbed date board, individual-date overviews, full details |
| Recurring meeting | Actual supplied occurrences, real pattern and exceptions | Series overview, valid Next if known, dates, separate changes/cancellations |
| Weekly announcement | Range and every eligible schedule row | Opening -> clubbed date tiles -> per-date overviews -> full details |
| Meeting with poster | Meeting data plus optional poster attachment | Whole poster, then readable facts/details; not a separate meeting category |
| Image/gallery post | Ordered originals and public captions | One whole image per slide, long captions on separate slides |
| Text announcement | Public title and structured body | Large short text; readable continuations for long content |

Additional approved rules:

- One date tile can contain many services. Busy dates get wider/taller tiles,
  not more important-looking service typography.
- Pagination is preferable to tiny text. The mock uses a logical width of
  1280 pixels: 36px comfortable body/clubbed-board minimum, 44px for
  date overviews/openings and Larger text. These are mock design targets, not
  proven physical-display measurements.
- The user's reference week has Monday 2, Wednesday 1, Friday 2, Saturday 1
  and Sunday 5 meetings: **11 meetings across five dates**. All five Sunday
  services must survive overview, per-date and detail generation.
- "Clubbed overview" is one section, not a promise to fit any amount onto one
  slide. Crowded dates/pages continue with explicit labels.
- Opening slides contain title and date/range only; times, venues and all
  supporting facts follow. A poster can replace the optional title opening.
- Offer the approved guided flow and Direct details, without losing facts.
- Generated Tamil slides use Baloo Thambi Classic; English uses Inter.
  Supplied artwork retains its own lettering. Design choices do not edit
  website content.
- Preserve original image proportions and gallery order. Never crop, stretch,
  cover image details with long captions, or assume text in a poster can be
  enlarged by the text-fitting engine.
- Single-date, specific-date and recurring meetings can carry an optional
  poster. Test 3:4, A4, square, 16:9 and 9:16 originals on both output ratios.
- Retain paragraphs, headings, lists, intentional line breaks and full details.
  No ellipsis or silent truncation in projected content.
- No invented time, venue, recurrence rule, missing-language translation or
  meeting date.
- Selecting content, changing language/design, downloading or expiring a post
  must not change current Live. Live is a frozen content/design/asset snapshot.
  Preview arrows and section jumps are separate from explicit Live controls.
- Empty or unrenderable previews disable Send, clear stale preview cards and
  explain the problem. Never leave an old preview looking like the new result.

## 3. Service catalog and current implementation evidence

Only the two existing applications are involved; no new gateway, broker,
background sync service or public scraper is required.

| Component | Role | Existing evidence |
| --- | --- | --- |
| Website | Authenticates branch, projects public content, resolves eligibility, serves protected downloads | Existing Presenter authentication and song/media routes in the local website source |
| Presenter Electron main process | Holds credential, performs authenticated requests and validated local storage | [branchKey.cts](electron/branchKey.cts), [songSync.cts](electron/songSync.cts), [websiteMedia.cts](electron/websiteMedia.cts) |
| Presenter renderer | Operator workspace, local slide preparation, Preview and output controls | [Announcements.tsx](src/Announcements.tsx), [announcementSlides.ts](src/announcementSlides.ts), approved mock |

Existing Presenter connection behavior:

- Windows Electron `safeStorage` protects the credential. Failure to unlock it
  is an explicit error, not permission to save plaintext.
- Packaged connections require an HTTPS origin. Unpackaged development alone
  permits loopback HTTP.
- Song requests use Bearer authentication, refuse redirects, disable cache,
  impose a 60-second timeout and validate bounded UTF-8 JSON.
- Existing media code stages a manifest, checks again around downloads and
  verifies file type, size and digest.
- Announcements have Presenter-side production code in
  [announcements.cts](electron/announcements.cts) and
  [the strict shared contract](shared/announcements.ts).
  The original route inventory found no website snapshot route; the
  implementation update above supersedes that historical observation.
- These are source observations, not proof that a deployed website endpoint or
  real credential was exercised in this task.

### Existing contract references

- [Song/media interchange and branch credential contract](SONG-TRANSFER-CONTRACT.md)
- [Website post schemas](../offline_v5/v4/app/src/shared/schemas/posts.ts)
- [Website branch feed selection](../offline_v5/v4/app/src/domain/publishing/branchFeed.ts)
- [Website specific-day and branch projection](../offline_v5/v4/app/src/domain/publishing/specificDays.ts)
- [Website image/poster eligibility](../offline_v5/v4/app/src/domain/images/postEligibility.ts)
- [Website Presenter authentication probe](../offline_v5/v4/app/src/app/api/presenter/verify/route.ts)

The paths above identify the inspected local website tree. The website agent
must check its current working revision rather than overwrite newer work.

## 4. API endpoints inventory and version compatibility

| Status | Method and path | Request | Response / purpose |
| --- | --- | --- | --- |
| Existing source | `POST /api/presenter/verify` | Existing Bearer credential | Verify credential and resolve branch; not a health/readiness endpoint |
| Existing source | `GET /api/presenter/v1/songs/snapshot` | Existing song request | Unchanged song contract |
| Existing source | `GET /api/presenter/v1/media/manifest` | Existing media request | Unchanged branch media contract; website feature-gated |
| Existing source | `GET /api/presenter/v1/media/{id}/versions/{binaryVersion}` | Existing media download | Unchanged shared-media contract |
| **Client implemented; website required** | `GET /api/presenter/v2/announcements/snapshot` | Bearer credential; no branch override | Complete eligible branch snapshot described below |
| **Client implemented; website required** | `GET /api/presenter/v2/announcements/assets/{id}/versions/{binaryVersion}` | Same credential; exact asset version | Authorized original/approved presentation image bytes |

**Why v2:** the friend's separate
[announcements v1 draft](../presenter_obs/Bethel_Presenter/Bethel_Presenter/ANNOUNCEMENTS-CONTRACT.md)
uses flat title/body/event fields and a strict parser. It cannot represent the
approved structured dates, recurrence exceptions or galleries. It also proposes
destructive replacement of the local list and includes future-display posts.
Those are not automatically adopted here.

Proposed compatibility rules:

1. Use a distinct v2 path and `version: 2` payload. Do not send new fields inside
   a nominal v1 response or change existing song/media envelopes.
2. Leave any separately deployed v1 client/route compatible with its own
   contract; do not silently repoint it to v2.
3. If legacy cached v1 data is ever imported, do so through an explicit
   migration: retain its provenance and missing structure as unknown. Do not
   infer meeting IDs, recurrence, poster links or original rich-text boundaries.
4. The v2 TypeScript DTOs and strict runtime parser are frozen in
   [announcements.ts](shared/announcements.ts), with fixtures in
   [announcements.test.cjs](tests/announcements.test.cjs). Section 11 specifies
   exact shapes. No separate generated JSON Schema is supplied; the website
   agent must align its serializer/validator rather than extending this version.
5. After freezing a strict schema, unnegotiated fields, unsupported versions,
   unknown discriminants and incomplete responses must fail explicitly.
   Future incompatible additions need another version or an agreed capability
   negotiation mechanism, never silent dropping of content.

## 5. Proposed DTOs and wire contract

This section defines an API projection, **not** a database schema. Existing
website entities remain website-owned. All values in the example are fictional.

### Snapshot envelope

UTF-8 JSON, `Content-Type: application/json; charset=utf-8`,
`Cache-Control: no-store, private`, and `X-Content-Type-Options: nosniff`.
Use an authenticated complete snapshot first; do not introduce pagination or
deltas without defining their completion and consistency semantics.

| Field | Proposed meaning |
| --- | --- |
| `format`, `version` | `bethel-presenter-announcements`, integer `2` |
| `sourceId` | Stable website/library identity; preserved across website restores |
| `snapshotId` | Unique snapshot identity, not proof of authenticity or monotonic freshness |
| `generatedAt` | UTC ISO timestamp |
| `branchId`, `branchName` | Credential-resolved branch; never trusted from a caller's branch parameter |
| `timezone`, `asOfDate` | `Asia/Kolkata` and the server's real local date |
| `complete` | Literal `true`; errors or partial scans must not become a complete empty feed |
| `itemCount` | Exact announcement array length |
| `announcements` | Complete eligible, server-ordered public projections |
| `assets` | Metadata for referenced attachment versions, without tokens or private storage paths |

**Identity:** scope cached data by website source, authorized branch and post ID.
Use stable canonical post IDs, per-post occurrence IDs, canonical meeting IDs
where available, and stable asset IDs. Never use array indices, titles, dates or
times as a replacement for durable identity. A date/time edit must not create
a duplicate meeting merely because its mutable fields changed.

**Revision:** propose an opaque nonempty equality token per exported post and a
positive decimal-string binary version per asset, matching the established
media direction. Any exported content/eligibility/attachment change updates the
post revision. Equality tokens and snapshot IDs do not solve website rollback
detection; do not claim they do.

### Announcement projections

Common fields: `id`, `revision`, `kind`, `category`, localized `title`, localized
`body`, and computed `visibility`.

- `kind: "meetings"`: ordered `occurrences`, `series` descriptors and nullable
  `poster` asset reference. Covers single-date, multiple-date and recurring posts.
- `kind: "weekly"`: `week` containing `from`/`to`, plus ordered `occurrences`.
  Removed rows have already been excluded.
- `kind: "gallery"`: ordered `images`, each identifying an exact asset version
  and its public localized caption/alternative text.
- `kind: "text"`: common public title/body and visibility.

`category` is the closed wire classification in section 11; it is not permission
to export every website category. Include announcements, weekly schedules,
specific-days/series and eligible IMAGE posts. Prayer requests, devotions,
verses and uncategorized legacy text are outside this client version.
Monthly/yearly promise shortcuts remain manually assigned media, not slides
generated from website verse posts.

An occurrence carries:

- Stable `id`; nullable canonical `meetingId` and `seriesId`.
- Real local `date`, nullable 24-hour `time` and nullable `durationMinutes`.
- Localized title, details and venue.
- `cancelled` and an explicit public `changed` indication.
- Actual resolved values after branch projection and public exception handling.
  Internal pastor requests, approval reasons and private meeting metadata are
  not part of this DTO.

Series descriptors should carry their stable ID, public title, known actual
pattern, declared range and occurrence relationships. Pattern labels must not
invent a recurrence from a loose set of specific dates. Presenter does not
expand recurrence rules independently. Section 11 defines the exact descriptor
and `nextOccurrenceId` shape for the website serializer.
No Next invitation is allowed for cancelled-only or past-only occurrences.

`visibility` contains:

- `showFrom`: inclusive local announcement-availability date.
- `showThrough`: inclusive final eligible local date, or `null` only for an
  explicitly approved non-expiring policy, never "expiry unknown".
- `expiresAt`: equivalent exclusive UTC instant, or the corresponding approved
  non-expiring `null`.

For example, a post visible through 5 January 2027 expires at local midnight
starting 6 January: `2027-01-05T18:30:00.000Z`. It remains eligible after an
11 AM meeting has finished on 5 January. The server, not the laptop timezone,
owns this conversion.

### Body and language handling

- Preserve the website's public versioned rich-text document, including the
  supported paragraph, heading, unordered/ordered list, image reference, link,
  quote and table shapes. Share those public DTO definitions or a lossless,
  explicitly versioned projection.
- Preserve block and span ordering, actual text, line breaks and image
  relationships. Do not flatten tables, lists or exceptions into ambiguous prose.
- Do not send HTML, scripts or private editor state. Unsupported public blocks
  must be reported, not silently stripped from a successful announcement.
- Localized pairs use explicit `en`/`ta` values and explicit `null` when absent.
  At least one real title is required. Missing-language fallback needs an
  explicit Presenter UX decision; no automatic translation.
- The schema freeze must enumerate required fields for each discriminated
  variant, nullability, bounds and control-character rules. Do not simply reuse
  the friend's v1 newline-normalization rule and lose source structure.

### Illustrative complete response

This example shows two distinct meetings at the same time and a poster.
The illustrative digest, byte count and IDs do not identify a real downloadable
asset. The example is not a substitute for the final JSON Schema.

```json
{
  "format": "bethel-presenter-announcements",
  "version": 2,
  "sourceId": "example-website",
  "snapshotId": "example-snapshot-2026-12-28",
  "generatedAt": "2026-12-28T08:30:00.000Z",
  "branchId": "example-perungudi",
  "branchName": "Perungudi",
  "timezone": "Asia/Kolkata",
  "asOfDate": "2026-12-28",
  "complete": true,
  "itemCount": 1,
  "announcements": [
    {
      "id": "example-family-gatherings",
      "revision": "example-revision-3",
      "kind": "meetings",
      "category": "SPECIFIC_DAYS",
      "title": { "en": "Family gatherings", "ta": null },
      "body": {
        "en": {
          "v": 1,
          "blocks": [
            { "t": "p", "spans": [{ "text": "Everyone is welcome. Full meeting details follow." }] }
          ]
        },
        "ta": null
      },
      "visibility": {
        "showFrom": "2026-12-28",
        "showThrough": "2027-01-05",
        "expiresAt": "2027-01-05T18:30:00.000Z"
      },
      "occurrences": [
        {
          "id": "example-occurrence-prayer",
          "meetingId": "example-meeting-prayer",
          "seriesId": null,
          "date": "2027-01-05",
          "time": "11:00",
          "durationMinutes": null,
          "title": { "en": "Prayer meeting", "ta": null },
          "details": { "en": "Please arrive a little early.", "ta": null },
          "venue": { "en": "Main hall", "ta": null },
          "cancelled": false,
          "changed": false,
          "onlineUrl": null,
          "venueMapUrl": null
        },
        {
          "id": "example-occurrence-children",
          "meetingId": "example-meeting-children",
          "seriesId": null,
          "date": "2027-01-05",
          "time": "11:00",
          "durationMinutes": null,
          "title": { "en": "Children's gathering", "ta": null },
          "details": { "en": "A separate activity at the same time.", "ta": null },
          "venue": { "en": "Community room", "ta": null },
          "cancelled": false,
          "changed": false,
          "onlineUrl": null,
          "venueMapUrl": null
        }
      ],
      "series": [],
      "poster": { "assetId": "example-poster", "binaryVersion": "1" }
    }
  ],
  "assets": [
    {
      "id": "example-poster",
      "binaryVersion": "1",
      "contentType": "image/png",
      "sizeBytes": 123456,
      "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "width": 900,
      "height": 1200
    }
  ]
}
```

### Assets

- Every reference identifies an exact binary version present in `assets`.
  Metadata needs content type, size, digest and dimensions. Never send the branch
  credential in a URL, response body, filename, export, backup or log.
- Prefer same-origin, authenticated versioned downloads using the proposed
  asset route. Do not forward the Bearer token to redirects, arbitrary URLs or
  third-party image hosts.
- The server checks branch/post/asset authorization, not merely possession of
  an asset ID. Private object-storage credentials/paths are never exported.
- Use PNG/JPEG, at most 20 MiB and 40 megapixels per image (section 11).
  Do not inherit a video allowance for announcement images.
- Presenter validates streamed limits, declared/actual size, supported type,
  digest and image decoding before marking a file ready.
- Keep verified successful downloads if another fails. Keep temporary or invalid
  files out of the usable library. Retry must fetch current website metadata
  again, not blindly trust an old cached asset URL/version.
- Required assets depend on the operator's selected presentation mode. A gallery
  cannot quietly skip a failed image; Poster + details cannot claim readiness
  without the poster. An intentional details-only mode for a structured meeting
  must be explicit, not a success-shaped fallback.
- Website keeps current live media only. Do not create a website-side previous
  binary archive or separate media backup for this feature.
- If an exact old version has gone, return an explicit unavailable/version
  conflict response; never return a newer file under the old version.
  Presenter keeps its own verified downloaded copies and frozen Live assets.
- The approved separate announcement cache is capped at 500 MiB, displayed to
  the operator, and does not consume slots in the normal 50-item media library.

## 6. Communication patterns and operator flow

Communication is manual, synchronous HTTPS from Electron main to the website.
The renderer receives validated DTOs/progress through the existing application
boundary, not the credential. No push, uploads, polling, automatic Go Live,
service discovery or new message broker is required.

1. Operator configures the existing website origin/branch key.
2. Operator chooses the Announcements download/check operation.
3. Server authenticates the key and computes the complete eligible branch
   projection using one consistent server-time reference and source view.
4. Presenter validates the whole metadata snapshot before offering it as a new
   candidate. Show resolved branch, last successful check, changes and problems.
5. On Apply, download manifest images with explicit progress and failure status.
   Recheck that selected post revisions and asset versions are still current
   before activating prepared content. Reauthentication must catch revocation.
6. Operator prepares language, template, flow and attachment choices locally.
   Content updates must not overwrite those local choices blindly.
7. Operator inspects Preview, starts output if needed, then explicitly sends
   the prepared slide set to Live.
8. A later sync, cancellation, midnight expiry or redesign updates candidates/
   eligibility, never the existing frozen Live set.

Proposed sync treatment:

- Current active membership and retained downloaded history/files are different.
  A post absent from a successful complete feed is not currently offered by the
  server; it is not permission to delete downloaded files or alter Live.
- Replace active membership as confirmed by the user; do not delete retained
  cached files, local designs or current Live as a side effect.
- A complete empty response is meaningful, unlike a timeout, invalid response or
  disabled endpoint. Require confirmation and retain three successful metadata
  snapshots; history does not restore withdrawn posts to the selectable list.
- Show old downloads as last-known/stale when offline or authentication fails.
  Never report a failed check as "up to date".
- Bind state to source and branch. Credential/origin changes must not silently
  merge one branch's active list with another's. Section 11 freezes the approved
  branch-scoped design and selection behavior.
- Sync category selection must not erase unselected songs/media/announcements.
  If future server-side type filters or pagination are added, include explicit
  scope/completeness metadata before using absence to update membership.

### Failure and resilience contract

| Outcome | Required behavior |
| --- | --- |
| `200`, valid complete snapshot | Stage candidate; valid empty list is distinguishable and reviewable |
| `401` / `403` | Explain credential rejection/revocation/authorization failure; no cache destruction |
| `404` snapshot route | Feature not available, not an empty feed |
| `404` asset / `409` version conflict | Report unavailable/stale attachment; recheck current snapshot on retry |
| `413` or incompatible content | Explain inability to return the complete compatible set; never truncate into success |
| `429` | Surface throttling; manual retry, no automatic retry loop |
| Timeout, network error, `5xx` | Preserve last good data and Live; show failed/stale status |
| Invalid UTF-8/JSON/schema/branch/references | Reject the candidate as a whole; no partly trusted metadata commit |
| Some asset downloads fail | Retain verified successes and show per-item readiness; no false all-ready result |

The client uses a 60-second metadata timeout, redirect refusal and no-store
behavior, with an 8 MiB complete metadata limit. Section 11 freezes the full
JSON/asset/count bounds. Fail explicitly rather than silently cap.
No automatic retry loop is required; manual retry starts with fresh metadata.
No circuit breaker, empty-feed fallback or successful placeholder is introduced.

## 7. Service communication sequence

<!-- mermaid-checked: every participant uses `participant Id as "Label"`, no \n in aliases/messages/notes, every alt/opt/loop closed by end, no `:` inside any alias -->
```mermaid
sequenceDiagram
    participant Operator as "Operator"
    participant Presenter as "Presenter main process"
    participant Website as "Website API"
    participant Content as "Website public projection"
    participant Live as "Frozen Live output"
    Operator->>Presenter: Check announcements manually
    Presenter->>Website: GET proposed v2 snapshot with saved Bearer key
    Website->>Content: Resolve branch and eligible published content
    Content-->>Website: Consistent structured posts and asset metadata
    alt Authorized and complete
        Website-->>Presenter: Versioned complete snapshot
        Presenter->>Presenter: Validate branch schema and references
        loop Required selected asset versions
            Presenter->>Website: GET exact authorized asset version
            Website-->>Presenter: Bytes or explicit unavailable error
            Presenter->>Presenter: Verify and retain successful downloads
        end
        Presenter->>Website: Recheck selected revisions and authorization
        Website-->>Presenter: Current snapshot or explicit failure
        Presenter-->>Operator: Candidate readiness and Preview
        Note over Presenter,Live: Download and preparation do not change Live
        opt Operator explicitly sends a ready slide set
            Operator->>Presenter: Go Live
            Presenter->>Live: Freeze content design and local assets
        end
    else Unauthorized unavailable or invalid
        Website-->>Presenter: Explicit error
        Presenter-->>Operator: Failed check with last good data retained
        Note over Presenter,Live: Existing Live remains unchanged
    end
```

## 8. Website changes and known implementation conflicts

The website agent owns:

1. Reusing the existing read-only branch authentication and safe response/rate
   limit helpers; no separate announcements key or write permission.
2. A dedicated eligible-announcement projection, with branch arrangements,
   publication/display windows, images and one consistent IST reference.
3. Resolving linked calendar meetings, actual occurrences and public exceptions
   before serialization. Reuse domain rules, not public-page scraping.
4. Stable occurrence/attachment identities and public revision tokens. Some
   existing weekly/specific-day rows do not expose a durable per-row ID in the
   current schemas; plan migration/identity storage rather than index-based IDs.
5. Versioned serializers/schema, protected image downloads, complete snapshot
   validation and explicit error responses.
6. Image-post expiry fields, administration UX and legacy-data migration only
   after the user chooses the pending policy.
7. Source fixtures and website tests, then a later coordinated staging exchange
   with Presenter. Do not claim real interoperability from unit tests alone.

Important conflicts to handle explicitly:

- `arrangePostsTab` chooses the latest unexpired weekly item for a public page;
  that page selection must not accidentally decide the API's overlapping-week
  policy.
- `nextSpecificDate` excludes cancelled occurrences. Using it alone to decide
  feed membership would hide cancelled-only posts, contrary to the approved
  cancellation-visible design.
- `publicSpecificDays` deliberately strips internal fields, including some
  exception markers. Export public changed/exception information through a safe
  projection; do not solve this by exposing the raw private row.
- `weeklyRemoved` must be filtered before date grouping. A row with both removed
  and cancelled flags must not reappear as a cancellation.
- Public calendar history and public post pagination/top-N limits must not
  silently truncate this complete eligible feed.
- Image-post eligibility currently has no universal post-expiry rule.
  A poster's separate 60-day storage-retention calculation is **not** 60 extra
  days of announcement visibility.
- A canonical meeting can be referenced by a weekly post, specific-days post and
  calendar. Preserve relationships; do not collapse independent source posts by
  text similarity. Cross-post combined-presentation deduplication needs a policy.

The Presenter agent separately owns the real workspace, strict parser,
credential-backed connector, persistent branch-scoped cache, download progress,
local design settings, asset readiness, slide generator, Preview/Live integration
and explicit recovery/error UX. The mock itself is not that implementation.

## 9. Website open decisions and resolved client decisions

The website agent may investigate and propose options, but must not silently
choose unresolved website policies on the user's behalf. Resolved client
policies below are summarized exactly in section 11:

1. **Image and undated-post expiry:** mandatory end dates or an explicit
   non-expiring option; defaults; treatment of all already-published albums;
   who may edit these dates. The request to include image posts is confirmed.
2. **Display-window precedence:** how a manual display end interacts with
   later meeting dates, and how far ahead future meetings become announceable
   where existing content has no explicit display start.
3. **Overlapping weekly posts:** only the latest eligible weekly schedule, or
   every eligible published schedule; deterministic supersession and tie rules.
4. **Resolved - past rows:** retain full supplied weekly/series context.
5. **Next today:** exact-time versus date-only selection when today's meeting
   time has passed or is unknown. Active-until-end-of-day and Next are not the
   same question.
6. **Resolved - offline:** warned cached sends and explicit known-expiry
   confirmation; current Live stays frozen. Withdrawn membership cannot be overridden.
7. **Resolved - empty feed/withdrawals:** Review/Apply, empty-list confirmation,
   three successful metadata snapshots, retained designs and unavailable absent posts.
8. **Resolved - assets:** separate visible 500 MiB cache, explicit cleanup,
   protected Live assets and no user-file deletion. Announcement backup/export
   is not part of this release or existing song backups.
9. **Resolved - poster disagreement:** explicit operator review warning;
   never alter artwork.
10. **Resolved - language/scope/deduplication:** explicit language selection,
    no prayer/legacy expansion and no cross-post merging.
11. **Connection changes and rollback:** branch/source isolation is implemented.
    Equality tokens do not provide rollback detection; website-restore detection
    and any extra rollback UX remain a separate future contract decision.
12. **Resolved - contract freeze:** exact shapes, public online/map URLs and
    bounds are specified in section 11 and the strict shared parser.

No separate new website backup/version-history system is requested here.
Announcement attachment persistence/recovery in Presenter needs the explicit
policy above; existing song backups do not automatically include this feature.

## 10. Acceptance scenarios and agent deliverables

Before calling the feature complete, both agents should exchange fixtures and
verify:

- Real credential -> correct branch; shared/all-branch and separate/joint
  arrangements; other-branch access denied; rotation/revocation handled.
- Published/active versus draft, future-display, withdrawn and expired posts;
  midnight IST with a laptop in a different timezone.
- Exact 2/1/2/1/5 week with all 11 meetings, an 18-meeting date, long titles,
  simultaneous meetings, sparse optional fields and year boundaries.
- Cancelled-only dates/posts retained during eligibility; removed and
  removed-only weekly dates omitted; both flags together remain omitted.
- Twenty supplied recurring occurrences, changed time/venue, all cancelled,
  past-only and no invented Next meeting or fabricated recurrence.
- Structured paragraphs/lists/tables, long text and deliberate line breaks;
  no missing source details or unsafe HTML rendering.
- All five poster shapes and mixed-ratio galleries, source order, long captions,
  missing/corrupt assets, version changes during download and partial failures.
- Empty complete snapshot versus malformed/truncated/oversize JSON, endpoint
  missing/disabled, timeout, throttle and authentication failure.
- Repeated identical downloads do not duplicate posts/assets; edits retain
  stable identity; local designs are not mistaken for website content.
- Sync, asset failures, design changes and expiry do not mutate current Live;
  no unready or clipped slide set is labelled successfully sent.
- Restart persistence, branch switching, approved retention/capacity behavior
  and absence of credentials from logs/exports/backups.
- Existing song/media/Bible/Stage View/shortcut/output behavior remains intact.

**Website agent return package:**

1. Confirmed/proposed/open decision response and any conflicts with current code.
2. Frozen API schema and representative UTF-8 fixtures for every variant/error.
3. Endpoint/auth/expiry/asset implementation summary and migration instructions.
4. Exact validation evidence, including what was not tested.
5. Staging connection instructions through the existing credential process;
   no real credentials pasted into source, chat handoffs or sample payloads.

Do not deploy, migrate real user data, enable production endpoints, install
dependencies or run network/application/browser checks merely because this
handoff exists. Each agent must follow the user's current environment and
execution permissions. The initial handoff was documentation-only; the current
Presenter client implementation still does not authorize website deployment.

## 11. Frozen Presenter 0.7.5 contract and approved policies

> **Later approved client change (not in the 0.7.5 installer; wire contract
> unchanged):** Apply saves details only. The operator selects posts or meeting
> dates, sees the size, then downloads. Selected, offline, previewed and Live
> images are never evicted; other unused images may be removed, with the count
> shown first. This replaces the Apply-time downloads and "no automatic
> deletion" statements below. After asset expiry, Check and Apply again.

### Authority, review and storage

The user explicitly requires website membership to control availability.
Check stages a complete candidate; Apply rechecks the full projection before
downloads and again afterwards, then atomically commits the new active list.
Changes during download require a fresh Check; successful files remain cached.
No staged/failed/partial metadata response replaces the last successful list.
Ordinary image failures may commit valid metadata with explicit unavailable
images; authentication failure aborts Apply. No image failure is reported as
all-ready.

After Apply, any absent post is unavailable across the selectable library and
cannot be restored from retained history. Already Live content/design/images
remain frozen, including its Live navigation. After Stop, removed, revised,
expired or image-incomplete announcements are not automatically restored.
The user must select and confirm a current eligible cached post.

Approved client choices:

- Review -> Apply; confirm an empty list and removals; keep the latest three
  successful metadata snapshots and separately retained local designs.
- Website/branch/post compound identity; no cross-branch merging. Switching
  branches clears selection; returning posts recover their saved designs.
  Origin/key changes require a successful download with the current connection
  before cached content can be newly sent.
- Stale cached sending is allowed with an explicit last-downloaded warning.
  Expired-but-still-last-listed posts have a separate view and extra send
  confirmation. A successfully removed post is not an expired-post override.
- Separate 500 MiB digest-addressed announcement cache, with no automatic
  deletion. Explicit cleanup protects current/staged/Live/restoration assets.
  User-managed files and the normal 50-item media library are untouched.
- Keep full supplied eligible-post context, including past rows in a still
  listed post. Do not merge posts or deduplicate services by title/time.
- Explicit en/ta selection, no silent translation/fallback of public facts.
  Missing selected-language details cause an explanatory readiness error.
- Compare poster artwork with structured facts before sending; never rewrite
  artwork. Meeting details-only is an explicit choice, not a failed-image fallback.

The website still owns which published posts are eligible, display-window
precedence, image/undated-post expiry defaults and migration, overlapping weekly
selection and the exact definition of Next today. Return those decisions to
the user before implementing them. Presenter does not resolve them locally.

### Exact JSON shapes

All keys below are **required** unless marked `?`. Unknown keys and unsupported
discriminants are rejected at every object level. Use explicit `null`, not
omitted keys or empty substitutes. Preserve array ordering and original text.

```typescript
type Localized = { en: string | null; ta: string | null };
type Ref = { assetId: string; binaryVersion: string };
type Span = { text: string; b?: boolean; i?: boolean };
type Block =
  | { t: "p" | "quote"; spans: Span[] }
  | { t: "h"; level: 2 | 3; text: string }
  | { t: "ul" | "ol"; items: { spans: Span[] }[] }
  | { t: "img"; imageId: string; alt?: string }
  | { t: "a"; href: string; text: string }
  | { t: "table"; columns: 2 | 3; rows: { cells: string[] }[] };
type Doc = { v: 1; blocks: Block[] };
type Occurrence = {
  id: string; meetingId: string | null; seriesId: string | null;
  date: string; time: string | null; durationMinutes: number | null;
  title: Localized; details: Localized; venue: Localized;
  cancelled: boolean; changed: boolean;
  onlineUrl: string | null; venueMapUrl: string | null;
};
type Series = {
  id: string; title: Localized; pattern: Localized | null;
  from: string; to: string; nextOccurrenceId: string | null;
};
type Common = {
  id: string; revision: string; title: Localized;
  body: { en: Doc | null; ta: Doc | null };
  visibility: { showFrom: string; showThrough: string | null; expiresAt: string | null };
};
type Post = Common & (
  | { kind: "meetings"; category: "SPECIFIC_DAYS";
      occurrences: Occurrence[]; series: Series[]; poster: Ref | null }
  | { kind: "weekly"; category: "WEEKLY_SCHEDULE";
      week: { from: string; to: string }; occurrences: Occurrence[] }
  | { kind: "gallery"; category: "IMAGE";
      images: (Ref & { caption: Localized; alt: Localized })[] }
  | { kind: "text"; category: "ANNOUNCEMENT" }
);
type Asset = {
  id: string; binaryVersion: string;
  contentType: "image/png" | "image/jpeg"; sizeBytes: number;
  sha256: string; width: number; height: number;
};
type Snapshot = {
  format: "bethel-presenter-announcements"; version: 2;
  sourceId: string; snapshotId: string; generatedAt: string;
  branchId: string; branchName: string;
  timezone: "Asia/Kolkata"; asOfDate: string; complete: true;
  itemCount: number; announcements: Post[]; assets: Asset[];
};
```

`category` is a closed wire classification, not an unrestricted raw database
value: only the four kind/category pairs above are accepted. Normalize eligible
image posts to `IMAGE`. Prayer, devotion, verse and uncategorized legacy text
are not included. Poster meetings remain `meetings`, never a gallery fallback.

### Bounds and invariants

- Metadata: at most 8 MiB UTF-8; at most 500 posts and 1,000 asset entries.
  No pagination, unsupported additions or success-shaped truncation.
- Identifiers/revisions: 1..200 UTF-16 code units, not whitespace-only, `.` or
  `..`, and no ASCII control characters. Binary versions are 1..200-character
  positive decimal strings matching `[1-9][0-9]*`, not JSON numbers.
- Ordinary localized values: each string at most 40,000 UTF-16 code units.
  At least one nonblank post title. `branchName`: 1..200 code units.
  Text disallows U+0000..0008, 000B, 000C, 000E..001F and 007F; tabs and
  intentional CR/LF remain source text. Unrenderable headings fail preparation
  explicitly rather than being clipped or silently abbreviated.
- Dates: real `YYYY-MM-DD` dates (not year 0000). Timestamps: exact
  `YYYY-MM-DDTHH:mm:ss.sssZ`. `asOfDate` must equal the IST date of
  `generatedAt`. All post ranges are ordered.
- `showThrough` and `expiresAt` are both null or both supplied. Non-null
  `expiresAt` is the exclusive next midnight IST after `showThrough`.
- Occurrences: at most 10,000 per post; distinct per-post occurrence IDs.
  `time`: null or valid `HH:MM`; duration: null or integer 1..1440 minutes.
  Removed rows must be excluded by the website, not sent as blank/cancelled
  placeholders. Empty meeting sets cannot produce a ready presentation.
- Weekly occurrences must lie within the inclusive ordered week range.
  Preserve the desired website order; Presenter preserves supplied date-group
  order and meeting order within each date.
- Series: at most 10,000; distinct IDs; ordered `from`/`to`.
  Each non-null occurrence `seriesId` resolves and its date lies in that range.
  Non-null Next identifies a supplied, associated, noncancelled occurrence
  whose date is not before `asOfDate`. No independent recurrence expansion.
  Presenter labels Next with the downloaded as-of date, not as a live promise.
- Gallery: 1..1000 ordered references with explicit localized caption/alt.
  Asset IDs are unique in the snapshot; posts are unique by ID. Every exact
  binary reference and every body image ID must resolve. Equal digests cannot
  disagree on type, byte count or dimensions.
- Images: PNG/JPEG only, 1..20 MiB, positive integer dimensions with at most
  40,000,000 pixels, lowercase 64-hex SHA-256. Downloaded MIME, size, hash,
  encoded dimensions and native decoded dimensions must agree.
- Rich docs: 1..200 blocks. Spans: 1..10,000; each nonempty text <=2000 code
  units. Lists: 1..10,000 items with spans. Headings/link text/body-image alt:
  <=200 code units (heading/link text nonempty). Tables: 1..20 rows, each
  with exactly 2 or 3 cells matching `columns`; each cell <=200 code units.
  Presentation renders tables as explicit numbered Row/Column facts and list
  markers rather than ambiguous concatenation; styling does not change text.
- Public meeting/map URLs: null or HTTPS, <=4000 code units, no credentials.
  Body links additionally permit a leading single-slash relative URL (no
  protocol-relative `//` or backslash path). URLs are displayed, not executed.

### HTTP and compatibility obligations

Use the existing saved origin and Bearer credential, never branch overrides,
token query parameters or arbitrary media hosts. Both new GET routes refuse
redirects. Metadata timeout is 60 seconds; images 120 seconds. Client requests
are no-store. Images return their declared original PNG/JPEG MIME and exact
version bytes. Errors must not return HTML or a complete empty snapshot.
Throttling is surfaced for manual retry; the client does not automatically
sleep/retry based on Retry-After.

Snapshot comparison during Apply ignores only `snapshotId` and `generatedAt`;
the remaining projection, including `asOfDate`, order and asset metadata,
must match the reviewed candidate. Supply deterministic content/revisions.
Crossing IST midnight may therefore require another review.

Do not silently migrate the friend's strict v1 format or change song/media
v1. Future incompatible fields require a new version/path or a separately
agreed negotiated capability. The strict parser and focused fixtures linked
above are the executable reference, not a claim that tests or website
interoperability have passed.

### Current validation and remaining delivery work

Presenter production typecheck/build and new-test syntax checks passed.
Focused backend/slide scenarios were authored, **not executed**, under the
current office-laptop restrictions. No app, server, browser, real credential,
real import/reset, physical monitor or OBS was exercised for this feature.
The older mock checks are separate evidence and do not validate production.

The website agent must implement both authenticated routes, resolve the
remaining server policies with the user, serialize all four variants exactly,
add public fixtures/error responses, and arrange a later authorized fixture
exchange and staging run. No production endpoint or deployment is assumed.

## 12. New discussion: announcement ranges, older posts and song exports

### Request and current boundary

Church operators often read announcements from Sunday through the following
Sunday, and sometimes for 10 days. Presenter should let them choose a date
range and find **currently active website posts with at least one meeting in
that range**, with active text/image notices that have no meeting dates in a
separate **General announcements** section. Both ends are inclusive:
Sunday through the next Sunday is eight calendar dates; a 10-day shortcut
includes the start date.

The user wants an **older posts** option too, but specifically asked to
discuss its behavior before deciding whether older posts may be sent Live.
The [date-range discussion mock](mockups/presenter-announcement-date-range.html)
uses fictional posts, an illustrative history view and simulated actions. It
does not implement a website API, historical lookup, file transfer or output.

**Important:** this range is an event-date filter, not an instruction to
include everything that was or will be active during the range. Eligibility
means eligible **at the last successful website check**, not eligible when
the chosen event occurs. Offline/stale results cannot prove the website still
considers a post active. A future event may be missing because its post has
not become active yet; the operator needs to check again closer to the service.
Already Live remains a frozen snapshot.

### API inventory and compatibility

| API / capability | Status | Expected role |
| --- | --- | --- |
| `GET /api/presenter/v2/announcements/snapshot` | Presenter client exists; website route still required | Unfiltered, complete authoritative list of currently eligible posts for the branch. Existing strict v2 envelope and behavior remain unchanged. |
| `GET /api/presenter/v2/announcements/assets/{id}/versions/{binaryVersion}` | Presenter client exists; website route still required | Authenticated exact-version images for eligible posts, with the security rules in section 11. |
| **Date-range projection** | **Proposed; contract and even need for a new endpoint are open** | Identify active posts with event occurrences in the inclusive range, while preserving general notices and full post context. See alternatives below. |
| **Older-post discovery and authorized assets** | **Proposed; no existing implementation established** | Separately retrieve branch-authorized, expired but still-published posts for discussion/review, without treating them as current active membership. |
| `GET /api/presenter/v1/songs/snapshot` | Implemented in inspected website source; deployment/interoperability unverified | Authenticated download of one complete Presenter-compatible JSON song snapshot. Not an NDJSON recovery archive. |

These are **two separate product areas**: announcement date-range/history
discovery and website-to-Presenter **song** export. The NDJSON evidence below
is for the website's song recovery archive; if the user's actual failing file
is a different export, first identify its origin and format. Do not copy real
archives, credentials, private notes or raw production data into a chat or test
fixture.

### A. Date-range data: website agent to evaluate

The preferred simplest path is to have the website return a **complete active
v2 snapshot** with the actual, authorized meeting occurrences needed for the
requested range, then let Presenter filter locally. The current v2 DTO has
ordered `occurrences` but **no declared coverage/horizon field**. The website
agent must establish whether that complete response really includes all
relevant occurrence dates, including recurring series and weekly schedules
across the user's selected range. A complete list of *posts* is not proof of
complete recurrence expansion for arbitrary dates.

Compare these approaches; do not silently choose one as approved:

1. **Unfiltered v2 plus local filter:** simplest and compatible with the
   installed v2 client if all relevant supplied occurrences are already
   available. State the real limits, response size and supported horizon. Do
   not infer or expand recurrence rules on Presenter or claim a range is
   complete outside website-provided coverage.
2. **Separate versioned, range-scoped read-only projection:** for example,
   `GET /api/presenter/v3/announcements/range-preview?from=YYYY-MM-DD&to=YYYY-MM-DD`.
   This **path is illustrative, not frozen or implemented**. Authenticate
   using the existing branch key; derive branch on the server. Return enough
   explicit scope, inclusive date bounds, IST as-of time, completeness,
   stable identities, post revisions, full post context and image references
   to prevent a partial result being mistaken for a full active snapshot.
   Define bounded range length, pagination/completeness and stable ordering
   only after evaluating real data and agreeing a contract. General notices
   need an explicit separate result group; do not fabricate event dates.
3. If the true requirement needs a revised authoritative snapshot or coverage
   declaration, propose a **new version** with a migration plan. Do not add
   query parameters that change the meaning of the existing v2 snapshot or
   add fields to its strict envelope.

**Critical safety boundary:** a filtered range response is never the complete
active branch list. It must not be sent to the 0.7.5 v2 Apply flow or used to
infer withdrawals for posts outside the range. A successful empty range
means only “no matches in this scope,” not “the branch has no active posts.”
Likewise, history is not the active feed. Keep authoritative membership,
range matches and historical search distinct by format, intent, route and UI.
If range results and the active list change while reviewing, specify how to
recheck authorization/revisions and avoid presenting a withdrawn post.

The website supplies actual branch-resolved occurrences: preserve simultaneous
services, same-day multiplicity, original order, public change/cancellation
labels and date boundaries in `Asia/Kolkata`. Filter removed weekly rows before
grouping; a removed-only date is not a match. Keep cancelled meetings visibly
cancelled, including cancelled-only dates when their post is eligible. A post
is listed once even if multiple of its dates match; different website posts
must not be merged merely because their text, time or meeting appears similar.

The **range filters which posts appear**, not the contents of a selected post.
Keep all supplied eligible-post context, including dates outside the range,
clearly distinguish what matched, and avoid silently truncating the series,
poster or details. The current Presenter slide generator displays the full
supplied context; any future “range-only slides” mode would be a separate
behavior decision and needs explicit operator review. General notices remain
separate; do not silently infer that their visibility window is a meeting date.

### B. Older posts: proposal for discussion, not an approved send policy

Explore a distinct, branch-authorized, read-only history capability, for
example:

```text
GET /api/presenter/v3/announcements/history?from=YYYY-MM-DD&to=YYYY-MM-DD
GET /api/presenter/v3/announcements/history/assets/{id}/versions/{binaryVersion}
```

These names are **illustrative only**. Specify whether the dates search event
dates, past visibility dates or both; do not conflate them. A candidate result
must explicitly distinguish expired, still-published content from active
content, and state source, authorized branch, as-of time, completeness,
historical availability and pagination. Never expose drafts, deleted,
withdrawn, private or other-branch posts, including through stale cache,
history metadata, search results or image retrieval. Preserve the user's
earlier rule: absence after an applied complete active feed makes a post
unavailable as a current selectable announcement; retained snapshots/files
are not permission to resurrect withdrawn material.

This history would require the website to have an authorized source of
past-but-still-published records and any permitted image bytes. Verify actual
website retention and branch/publication rules; do not assume past poster
versions or a website backup exist. The existing active asset route may deny
expired content, and current assets may have changed or disappeared. Propose
an explicit history-scoped authorization/version strategy, missing-asset UX,
and what to do if a post is withdrawn between search and image download. Never
return newer image bytes under an old binary version or use a cached asset as
evidence of current permission.

Ask the user to decide at least:

1. Are older posts **view/preview only**, or can an operator deliberately
   present a still-published expired post after a separate warning and
   confirmation? Do not decide this based on the mock. The existing 0.7.5
   expired-but-still-listed override is **not** a historical retrieval API.
2. How far back may history go, what range and result limits apply, and should
   search use meeting dates, visibility dates or an explicit choice?
3. Does history need an online recheck immediately before preview/send, and
   what happens offline or after a post/asset is deleted, unpublished, reassigned
   or modified? Explain how this interacts with an already frozen Live slide.
4. What branch permissions apply to historically shared/all-branch/joint
   posts if branch assignment changes later? Confirm with the user; do not infer
   permission from an old cached branch assignment.
5. How are historical data retention, website policy, search pagination,
   stale labels and missing images communicated without promising an archive
   or recovery system the website does not have?

### C. Song export: why the NDJSON file is not accepted

Observed in the inspected source, not a claim that the user's exact file was
examined:

- The website's [song recovery download route](../offline_v5/v4/app/src/app/api/songs/recovery/download/route.ts)
  returns an `application/x-ndjson` **website song recovery archive**. Website
  restore is a separate, destructive replacement of website song data, not a
  Presenter merge. It can contain recovery-oriented information that must not
  simply be distributed to branch operators.
- Presenter [song file staging](electron/songs.cts) offers a `.json` picker,
  reads a nonempty UTF-8 file up to 64 MiB, calls `JSON.parse` on the **whole
  file**, then validates the strict v1 website snapshot for merge/replace.
  A multi-record NDJSON archive is not that single JSON envelope. Changing
  `.ndjson` to `.json` does not convert it. A Presenter backup is yet another
  JSON format with a different `format`, `intent` and purpose.
- The inspected website already has
  [the authenticated v1 Presenter song route](../offline_v5/v4/app/src/app/api/presenter/v1/songs/snapshot/route.ts)
  and [its snapshot serializer](../offline_v5/v4/app/src/songs/repositories/presenterSnapshot.ts).
  They generate a single UTF-8 JSON attachment named
  `bethel-presenter-songs.json`, using the frozen
  [Presenter song transfer contract](SONG-TRANSFER-CONTRACT.md). The route
  source authenticates the branch and rechecks authorization; the serializer
  enforces the 64 MiB limit and fails rather than silently truncating.
  This is source evidence, **not** proof that a deployed endpoint, UI export
  button or real downloaded file has been tested.

**Recommended discussion direction:** make an unmistakable website action
such as **Download songs for Presenter (.json)**, or document a safe way to
save the existing authenticated v1 response as a file. Prefer using the same
validated snapshot serializer and exact v1 envelope as direct Presenter sync,
so offline import can use the existing Presenter picker and reviewed **normal
merge**, with no Presenter parser change. The website agent should inspect
whether an appropriate Owner-facing action already exists before proposing a
new one; distinguish an Owner session from the read-only branch credential
and preserve existing authorization. No endpoint, UI or workflow should expose
a branch key in a URL, downloaded file, logs, backups or screenshots.

The v1 transfer must contain the complete shared **non-retired song library,
including unpublished songs**, with publication status separate from review
status and no Owner-only notes/private review details. Preserve stable
`libraryId` plus song ID, per-song version/revision, warnings and ordered
section kinds, labels and exact text/line breaks; blank lines within a section
map to slides without losing the source section. Do not silently drop records
to fit 64 MiB, use Word/PDF as a lossless interchange or mislabel the recovery
archive as a Presenter export. The source song contract remains authoritative;
do not change strict v1 or invent fields.

File transfer must preserve existing Presenter behavior: review the snapshot
before normal merge; add/update by stable `(libraryId, song id)`, never delete
songs absent from an import, retain local edits/base and flag conflicts, keep
local songs, hidden state and schedules, and leave current Live frozen.
Replacement and Presenter-backup restore are separate explicitly confirmed
operations, not normal import. Reimport of the same snapshot should not
duplicate entries. Clearly label an older saved export by its source/date; it
cannot prove the website's present state.

If the user only has an old NDJSON archive and not a live website library,
ask before deciding whether a separate, offline, **read-only converter** is
needed. The website agent must inspect its actual versioned archive schema and
determine whether all required stable identities, versions and public fields
can be recovered without including private history. An archive may predate an
identity or status: do not generate plausible but false identities/statuses,
silently omit songs, restore/reset the live website as a conversion shortcut,
or promise a lossless conversion without proof. An unsupported or ambiguous
archive must fail visibly with an actionable report and keep the original
file untouched. Any converter/changed Presenter importer needs its own
explicit version, authorization, privacy, size and test plan; it is not
implemented by this handoff.

### D. Devil's-advocate review requested from the website agent

Return a concise recommendation **and counterarguments** with evidence from
the current website revision. Cover at least:

- Sunday boundaries, IST midnight/year changes, 10-day inclusive counting,
  simultaneous meetings, sparse dates, a post crossing both ends of a range,
  recurring meetings beyond the supplied horizon and weekly posts whose
  display window has not yet started or has just expired.
- Active-at-check versus event-in-range versus old/withdrawn; valid empty
  scoped results versus failed/partial feeds; changed eligibility while
  reviewing; rechecking before apply/send; stale offline warnings and current
  Live preservation.
- 2/1/2/1/5 services, removed-only dates, cancelled-only dates, changed
  meetings, the same meeting in two independent posts, posters with changed
  facts, general text/image posts and long captions. Keep full post context.
- Malformed dates/ranges, maximum range and payload size, pagination and
  completeness, deterministic ordering, branch isolation, credential rotation,
  cross-branch assets, asset deletion/version changes and partial downloads.
- Older-post privacy, publication and branch-assignment changes, historic
  images that no longer exist, search retention, cached access after withdrawal,
  and whether old content may ever be sent or only inspected.
- Song JSON versus recovery NDJSON, actual downloadable UI and authorization,
  stable identity through backup/restore, private notes, unpublished/retired
  songs, UTF-8/Tamil, version conflicts, duplicate titles, large files,
  interrupted/invalid downloads and offline reviewed merge.
- Whether a separate range API is actually needed or a bounded complete v2
  source is sufficient. Show the cost, compatibility and consistency risks of
  each option; propose limits based on evidence rather than arbitrary guesses.

Return: (1) verified current website capabilities and gaps with source
references; (2) proposed endpoints and versioned payload/asset contracts,
clearly marked **proposed**; (3) the recommended song export workflow and
whether an NDJSON converter is needed; (4) concrete unresolved user decisions;
and (5) fictional fixtures and a test/interoperability plan, with tests
actually run distinguished from proposed tests. Do not modify the website or
Presenter, deploy endpoints, run destructive operations or process real
archives merely because this discussion request exists.
