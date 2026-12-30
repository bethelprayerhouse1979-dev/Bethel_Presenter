# Presenter song transfer: version 1 contract

Version 1 is implemented by the website's authenticated download endpoint and
the Presenter review-before-merge flow, using either a file or a direct
authenticated website download. The Presenter accepts older v1 files
that omit `publicationStatus`; it labels their status as unknown. Website
snapshots include that field. Website song transfer is download-only and
separate from Presenter backups and website recovery archives.

## Website full snapshot, version 1

Use UTF-8 JSON and the exact fields below. All fields are required except
`publicationStatus` in older v1 snapshots; `null` is explicit. Unknown fields
and versions are rejected rather than discarded.
Presenter rejects invalid UTF-8 and files larger than 64 MiB before parsing;
it accepts a UTF-8 byte-order mark. Generated files have no byte-order mark.
String limits below count JavaScript UTF-16 code units.

```json
{
  "format": "bethel-presenter-songs",
  "version": 1,
  "intent": "website-full-snapshot",
  "libraryId": "stable-library-id",
  "snapshotId": "unique-snapshot-id",
  "exportedAt": "2026-12-24T00:00:00.000Z",
  "songCount": 1,
  "songs": [
    {
      "id": "stable-song-id",
      "version": 1,
      "revision": null,
      "title": "Example song",
      "titleTamil": null,
      "author": null,
      "copyright": null,
      "publicationStatus": "published",
      "reviewStatus": "unverified",
      "warnings": [{ "code": "unverified" }],
      "sections": [{ "kind": "verse", "label": "Verse 1", "text": "Example line\nAnother line" }]
    }
  ]
}
```

`libraryId` and song `id` together identify a song; identifiers are
non-whitespace strings of at most 200 code units and must be stable across
website exports and website backup/restore. `snapshotId` has the same bounds.
`exportedAt` is a valid UTC ISO timestamp with exactly three fractional
digits. `songCount` must equal the array length; at most 100,000 songs are
accepted. Song IDs must be unique within the snapshot. Version is a positive
safe integer, increased for every exported change, including metadata, review
status and warnings. Revision is null or a string of up to 200 code units.
Title must contain non-whitespace text and is at most 4,096 code units;
Tamil title, author and copyright are null or strings up to 4,096. New
website snapshots include `publicationStatus`, either `published` or
`unpublished`. It is optional only when reading older v1 files; an omitted
value is represented as unknown, never inferred. Review status is `reviewed`
or `unverified` and is separate from publication status; both apply to the
website version, not local overrides. Warnings have exactly a nonempty
`code` of at most 200 code units; they are song-level and have no inferred
line location. At most 1,000 warnings and 1,000 sections are accepted per song.

Section kind is `verse`, `chorus`, `pre-chorus`, `bridge`, `other`, or
`unclassified`; label is null or a string up to 512 code units, and text is a
string up to 100,000 code units. Original section order, text, line endings,
label and kind are retained exactly. A display slide is a non-whitespace
block separated by blank lines (spaces and tabs are allowed on a blank line);
single line breaks remain in the block. The draft mapper returns each block's
UTF-16 start/end offsets into the original section. Empty blocks are not
displayed, but the original section and all separators remain intact.
Repeated sections and blocks remain in order. Original section index is
meaningful only in its exact song revision; it is not a permanent section ID.

The website endpoint exports the complete set of non-retired songs in its
shared library, including unpublished songs. `publicationStatus` makes
unpublished content visible as such in Presenter. Every active branch key can
read the same shared library; there is no per-branch song assignment or
filtering. Retired songs and private reviewer notes are excluded. The server
authenticates the key before and after the repeatable-read scan; credentials
are not trusted from snapshot data. The endpoint fails the whole request if
any song is incompatible or the complete snapshot exceeds 64 MiB. It never
truncates the song set. Empty snapshots are not used to replace a library;
normal merge retains existing songs that are absent.

## Website branch media manifest, versions 1 to 3

Presenter first requests `GET /api/presenter/v1/media/manifest?slots=13`. A
website that does not know that value returns version 1, and Presenter then
requests `?slots=12`. Version 3 (`?slots=13`) is version 2 plus the
`weddingBanns` shortcut, with `version: 3`. The website must return each version
only for its own `slots` value, because older Presenters reject newer ones.
Under versions 1 and 2, Presenter treats the missing shortcuts as
`not_managed`. The website does not implement version 3 yet.

Version 1 is described below (the eight shortcuts). Version 2 (`?slots=12`) is
identical except that `version` is `2` and `shortcuts` also has exactly
`offering`, `testimonies`, `godsWord` and `dedication`, using the same entry
shape; `manifestRevision` covers the payload of the version returned.

The authenticated `GET /api/presenter/v1/media/manifest` response has exactly
`format: "bethel-presenter-media-manifest"`, `version: 1`, `branchId`,
`media`, `shortcuts`, and `manifestRevision`. IDs are lowercase UUID strings;
the server derives the branch from the credential. `manifestRevision` is a
lowercase SHA-256 equality token, not rollback protection. Presenter limits the
complete JSON response to 16 MiB and rejects unsupported or invalid data.

Each media item has exactly `id`, `binaryVersion`, `metadataRevision`, `name`,
`contentType`, `sizeBytes`, and `sha256`. Revisions are positive decimal
strings; the digest is lowercase SHA-256. PNG, JPEG and MP4 are accepted up to
500 MiB per file, with matching filename extensions. Each of `intro`, `prayer`,
`announcement`, `communion`, `monthlyPromise`, `yearlyPromise`,
`specialNotice`, and `outro` is present in `shortcuts` and has exactly
`state`, `revision`, `mediaId`, and `binaryVersion`. `not_managed` has three
null fields; `unassigned` has a revision and null media fields; `assigned` has
a revision and identifies an exact item and binary version in `media`.

The operator reviews and selects media and assignments. A selected assignment
automatically selects its required media for explicit confirmation; unselected
assignments remain local. A revisioned clear does not delete a local file.
Downloads use `GET /api/presenter/v1/media/{id}/versions/{binaryVersion}` and
are checked for type, size and digest before use. Presenter rechecks the
manifest before and after downloads. Individual failures leave verified
successful downloads available and skip dependent assignments; retry requires
a fresh website check. Website deletions never delete local copies, and new
binary versions occupy additional slots in the shared 50-file gallery.
Metadata-only changes do not use another slot. Live output is not changed.
This operation needs a filesystem supporting hard links.

## Merge and conflict direction

Normal merge never deletes missing entries. Match by library and song IDs,
never by title. A newer website version updates an unedited entry. For an
entry with a local override, retain its original base and local override and
store the incoming version separately for explicit comparison and resolution.
Newer incoming versions may replace an earlier incoming candidate while
retaining the original base and local override. A lower version is skipped and
reported; the same version with different content is skipped and reported as
inconsistent. Repeated identical versions are no-ops. Hidden state remains
local. A deliberate replacement from an older validated snapshot is distinct
from normal merge.

Presenter stores the base, local override and incoming version separately on
the same visible entry. A conflict can be resolved by using the incoming
website version or retaining local content against the new base. Content
changes invalidate acknowledgement and whole-song local review and make
existing issue locations stale and open. Structural edits in a local
override are not a reversible website submission; the original website
section data remains the base until conflict resolution.

## Presenter song backup, version 1

Backups have these exact top-level fields:

```json
{
  "format": "bethel-presenter-song-backup",
  "version": 1,
  "intent": "presenter-song-backup",
  "createdAt": "2026-12-24T00:00:00.000Z",
  "library": {
    "version": 1,
    "generation": 1,
    "songs": [],
    "schedule": []
  }
}
```

### Presenter saved schedules, version 3

The production library and backup envelope use version `3` once a named
schedule is saved. Version `2` is reserved for the separate experimental
format and is not accepted by this production parser. A version 3 backup has
the same envelope fields as version 1, but both the envelope and `library`
have `version: 3` and the library additionally requires `savedSchedules`:

```json
"savedSchedules": [
  { "name": "Sunday", "songs": [{ "id": "presenter-song-id", "title": "Example song" }] }
]
```

Names are nonempty, at most 80 UTF-16 code units, trimmed with consecutive
whitespace collapsed, and unique after NFC normalization and lowercase.
Each ordered entry has exactly an ID and last-known title. IDs are unique
within a saved schedule; they may reference deleted or hidden songs so that
the operator can see and resolve them instead of silently losing entries.
Titles are display hints, not identity or lyric snapshots. Up to 10,000 saved
schedules and 100,000 entries per schedule are accepted, subject to the 64 MiB
library limit. Current `schedule` still requires existing, visible, unique IDs.
Version 1 remains readable. A restored version 1 backup contains no named
schedules and replaces the current library; older Presenter versions cannot
read version 3. Song imports preserve named schedules, including unresolved
references; reset clears them after creating a backup.

`createdAt` uses the timestamp format above. `generation` is a non-negative
safe integer used to reject stale local updates. Each song has exactly:

```json
{
  "id": "presenter-song-id",
  "origin": "local",
  "local": {
    "title": "Example song",
    "titleTamil": null,
    "author": null,
    "copyright": null,
    "slides": [{ "kind": "Verse", "label": "Verse 1", "text": "Example line" }]
  },
  "website": null,
  "hidden": false,
  "acknowledged": false,
  "reviewed": false,
  "issues": []
}
```

IDs are non-whitespace strings up to 200 code units and are unique within the
library. Local songs require `local`, have `website: null`, and cannot be
hidden. Website songs have `origin: "website"` and a `website` object with
exactly `libraryId`, `base` and `incoming`; `base` and non-null `incoming` use
the website-song shape above. Their song IDs must match, and the incoming
version must exceed the base version. `local` is null for an unedited
website song, or a full `local` content object for an override. Website
identity pairs must be unique.

Content has the same title/metadata limits as the website song, plus 1–1,000
slides. Each slide has exactly `kind`, `label` and `text`, all non-whitespace
strings, limited respectively to 100, 500 and 100,000 code units. Slide
order is significant. Local `kind` is an operator label rather than a
website semantic-section mapping.

Each issue has exactly `id`, `label`, `slide`, `line`, `text`, `note`,
`stale` and `checked`. `slide` and `line` are zero-based non-negative safe
integers (at most 1,000 and 100,000 respectively); `id` is nonempty and
unique within the song. Label, text and optional note are strings limited to
500, 100,000 and 1,000 code units respectively; note may be empty. A
non-stale issue must still match its exact current slide label and line text.
Stale issues preserve their original text without asserting a current
location. A `reviewed` song cannot contain an unchecked issue.

`schedule` is an ordered array of unique, visible Presenter song IDs; it
cannot refer to hidden or missing songs. Backups include the entire song
library, including hidden songs, website data, overrides, conflicts, flags,
notes, review state and schedule, but exclude Bible, media and credentials.
Unknown fields, invalid references, unsupported versions and malformed
content are rejected instead of partially restored.

Import, replacement, restore and reset validate their input and create a
structurally verified pre-operation song backup. The active library and
history index are written by same-directory temporary-file rename; an
operation journal is intended to roll back an interrupted uncommitted
operation or finish a committed one at next open. A failure during rollback
is reported explicitly. After successful completion, app-managed history
retains the newest three import snapshots and newest three song backups;
only files recorded in the app-managed history index are candidates for
pruning. A failed operation does not intentionally prune history. The
app-managed files live under `userData\songs\history`; the user can review
and restore indexed backups in the maintenance page.

Manual backups and submissions must be saved outside Presenter user data and
are created exclusively: an existing file is never overwritten. User-chosen
import files are not moved or deleted. If a manual write fails, an incomplete
file may remain at the selected path. Replacement and reset clear the song
schedule, while backup restore restores its saved schedule. None of these
operations intentionally changes the current Live snapshot. This design has
not yet been verified by real restore, power-loss or projector tests.
Song storage is serialized within one Presenter process only; simultaneous
Presenter instances can race and must not be used against the same user data.

## Presenter submission, version 1

Manual export produces `format: "bethel-presenter-songs"`, `version: 1`,
`intent: "presenter-submission"`, `createdAt`, `songCount`, and `songs`.
Each song has exactly `presenterId`, `websiteBase` and `content`. `content`
uses the local content shape above. For a local-only song, `websiteBase` is
null; for a proposed website correction it is an object containing exactly
`libraryId`, `songId`, `version` and `revision` from the last accepted
website base. Unresolved conflicts cannot be exported. The submission
contains no local review notes, flags, credentials or automatic upload.
Presenter's local-slide structure is not an authoritative website-section
mapping. A future website importer must stage each submission for an
authorized reviewer and detect a changed base before any update. The website
does not currently implement this format.

## Branch connector

The connector is manual and download-only. The Presenter stores the branch key encrypted
with Electron `safeStorage` and fails closed if Windows secure storage is
unavailable. The endpoint is an HTTPS origin; HTTP is accepted only for an
unpackaged local development server. The key is sent only in the HTTPS
`Authorization: Bearer` header, never in URLs or logs. The Presenter limits
the complete response to 64 MiB, rejects redirects, authentication failures,
invalid UTF-8, unsupported schemas and invalid songs, and stages the parsed
merge without writing the library. An operator must review and confirm the
merge. Missing website songs, Presenter-only songs, local overrides, review
notes, hidden state and schedule are retained; updates with local edits remain
conflicts. No local content is uploaded and no remote deletion is propagated.

One branch key is shared across its installations and does not identify a
device. Provision, rotate and revoke keys through the website Owner's existing
branch-key workflow; one rotation affects every installation using that key.
The endpoint currently authorizes active branch credentials for the common
library, not branch-specific song subsets. The separate branch-scoped media
connector is manual and review-before-apply. Website media endpoints are
default-off and require `PRESENTER_MEDIA_SYNC_ENABLED=true` on a suitably
prepared website; do not enable them in production without staging. Real
production HTTPS, key provisioning and revocation, object storage, deployment
and cross-device rollback behavior remain release checks; local code tests
are not evidence of those production conditions.
