# Bethel Presenter: features for later

Ideas that are not implemented yet, kept here so they can be picked up one at
a time. Service Order, Bible quick jump and search, the fuller phone remote
and crash recovery are done; see [README.md](README.md).

Size is a rough guide: **S** small, **M** medium, **L** large. Nothing here is
promised or designed in detail.

**Before any of these:** finish the real-hardware checks in
[TODO.md](TODO.md). A projector, phones, Wi-Fi and OBS tested together will
help a service more than another feature.

## Suggested next

- [ ] Pre-service check: one page that says whether the projector, songs,
  Bibles, media, OBS and phones are ready, and what to fix (M)
- [ ] Full backup and restore of songs, media, service order and settings in
  one file (M)
- [ ] Save and open service orders, with templates such as "Sunday" and
  "Prayer meeting" (S-M)
- [ ] Fades between slides (S-M)
- [ ] Countdown to the start of the service (S)

## Bible

- [ ] Several verses on one slide, for example John 3:16-18 (M)
- [ ] Keyboard keys for next and previous verse on the Bible page (S). The
  Service Order page and the phone already have Next and Previous.
- [ ] Favourite verses, or a prepared list of sermon verses (S)
- [ ] Three languages at once (M)

## Songs

- [ ] Keys that jump to a verse, chorus or bridge (S)
- [ ] Split long slides automatically (M)
- [ ] Tamil with transliteration or English side by side (M)
- [ ] Song usage history, with reports for CCLI (M)
- [ ] Chords on Stage View only, with transpose (L)
- [ ] Import from PowerPoint, OpenLyrics and EasyWorship (M-L)

## Projector and media

- [ ] Video pause, seek, volume and time remaining (M)
- [ ] PowerPoint or PDF sermon slides (L)
- [ ] Background audio playlist (M)
- [ ] Timed image slideshow (S)
- [ ] Themes for a song or a whole service (M)
- [ ] Scrolling alert message, for example for parents or parking (S)

## Stage, OBS and the team

- [ ] Change the OBS scene automatically with the content (M)
- [ ] Timer for each service item, and a record of what ran over (S-M)
- [ ] Quick "needs attention" messages between operators (S)
- [ ] Speaker mode: the preacher moves their own verses or slides (M)

## Reliability and administration

- [ ] Signed installer and updates from inside the app (M; needs a paid
  code-signing certificate)
- [ ] HTTPS for Remote and Chat, so codes and content are encrypted (L)

## Optional AI help

These need the internet and must never put anything on screen by themselves.

- [ ] Suggest the verse being quoted from the sermon audio, for the operator
  to approve (L)
- [ ] Draft Tamil and English announcement translations for a person to
  review (M)

## Known problem to look at

- [ ] The bundled Tamil Bible contains some HTML codes, such as `&quot;` and
  `&#39;`, in its verse text. They probably appear on the projector exactly
  like that. Check a few affected verses, then clean them when they are read.
