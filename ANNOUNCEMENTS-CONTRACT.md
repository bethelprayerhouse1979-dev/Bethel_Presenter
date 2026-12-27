# Presenter announcements: version 1 contract

Presenter implements the client side. The website must provide the endpoint
before a sync can return data.

## Request

```
GET /api/presenter/v1/announcements/snapshot
Accept: application/json
Authorization: Bearer <branch key>
```

The website works out the branch from the branch key, the same key used for
media and song downloads. Presenter never sends a branch name and never uploads.

| Status | Meaning |
| --- | --- |
| 200 | Complete snapshot, `Content-Type: application/json` |
| 401 or 403 | Key missing, wrong or revoked |
| 404 | Website has no announcements endpoint |
| Other | Temporary failure |

Redirects are refused. The body is UTF-8 JSON of at most 8 MiB and must arrive
within 30 seconds.

## Snapshot

```json
{
  "format": "bethel-presenter-announcements",
  "version": 1,
  "branchId": "00000000-0000-4000-8000-000000000900",
  "branchName": "Example branch",
  "announcements": [
    {
      "id": "00000000-0000-4000-8000-000000000001",
      "titleEn": "Example meeting",
      "titleTa": null,
      "bodyEn": "First line\nSecond line",
      "bodyTa": null,
      "showFrom": "2027-01-01",
      "showUntil": "2027-01-10",
      "eventStartsOn": "2027-01-09",
      "eventEndsOn": null,
      "eventStartTime": "18:00",
      "eventEndTime": "20:30",
      "venueEn": "Main hall",
      "venueTa": null,
      "allBranches": false
    }
  ]
}
```

Every field is required; use an explicit `null` where there is no value. Unknown
fields and versions are rejected. Lengths count JavaScript UTF-16 code units.

- `branchId` and `id`: lowercase UUIDs. `id` is unique and stays the same when an
  announcement is edited.
- `branchName`: 1 to 200 characters.
- `titleEn`, `titleTa`, `venueEn`, `venueTa`: one line, up to 300 characters. At
  least one title is required.
- `bodyEn`, `bodyTa`: plain text, up to 20,000 characters. `\n` is the only
  control character allowed, so convert rich text, tabs and `\r\n` first.
- Text is `null`, never empty or only spaces.
- Dates are real `YYYY-MM-DD` dates and times are 24-hour `HH:MM`, both in church
  local time.
- `allBranches`: `true` when it is not limited to chosen branches.
- At most 500 announcements.

## What the website should include

Send the published announcements that the key's branch may see, meaning those for
all branches and those for that branch. Leave out drafts, archived items, other
branches' items and private data. Items whose `showFrom` is in the future may be
included; Presenter lists them separately. An empty list is valid and removes
the local copies.

## How Presenter uses it

The whole response is checked before anything is saved. A valid snapshot replaces
the local copy in one step; any failure leaves the last good copy in place. Items
missing from a new snapshot are removed locally. Sync runs only when the operator
presses **Sync now**, and does not change the Live output.
