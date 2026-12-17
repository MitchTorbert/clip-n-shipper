# Clip-n-Shipper: notes for Claude

## Who you're working with
Mitch is a video editor at space150, not a programmer. Give click-by-click steps, one at a time. He gives
feedback with screenshots. Keep a visible build stamp in the panel header ("build bNN") so he can confirm a
reload. "Closest guess is fine, we fine-tune by hand." After every change on the PC, end with the full
PowerShell line to reinstall (he doesn't want to scroll back for it), and don't send him file downloads
unless he asks: changes go straight into his project folder. Don't publish, push releases, or install anything
persistent without asking first (the repo and releases are public: github.com/MitchTorbert/clip-n-shipper).

## What this is
A Premiere Pro panel (UXP, plain JS, `uxp-panel/`) plus a local Node helper (`server/`, port 8934).
Editors paste Twitch / YouTube / X links; the helper downloads them (yt-dlp), finds the facecam
(BlazeFace + edge snapping + person outline), detects Twitch captions, makes name pills via the hosted Pill
Generator service, and the panel builds sequences in the open project (folders, crops, linked audio, blurred
background for clips with no facecam, pills on V3+). It can also queue sequences to Media Encoder.

## Layout
- `uxp-panel/` panel (manifest.json, index.html, index.js, icons/). Premiere's UXP quirks are real:
  big CSS border-radius draws hexagons (pills are built from PNG caps), native inputs ignore padding
  (3 non-breaking spaces fake the inset), plain text/div overlays didn't take clicks, `<img>` does.
- `server/` helper. `platform.js` holds all Mac/Windows differences. `tools.js` finds yt-dlp/ffmpeg.
  `node installer/test-platform.js` runs the platform checks (works on any OS).
- `assets/` sounds, caption style, layout templates, Ambassador list (auto-refreshed from Twitch).
- `installer/` `install.sh` / `uninstall.sh` (Mac), `install.ps1` / `uninstall.ps1` (Windows), `build-release.sh` (builds `dist/`).
- `WINDOWS_PORT.md` the Windows work: READ THIS FIRST if you're on a PC.

## Release process
**Before every release, run `bash installer/add-new-sfx.sh`**: it copies any new sounds from the `New SFX` folder on
Mitch's Desktop into `assets/` (existing files are never overwritten). Every audio file in `assets/` is copied into
each project's `03 SFX` folder by the helper, so no list needs editing. Mention any added sounds in the release notes.

Bump `VERSION` and push to main: the GitHub Action `.github/workflows/release.yml` runs
`installer/build-release.sh` and publishes release `v<VERSION>` (marked latest) by itself. Editors run a
one-line installer; updating = running it again. (Claude sessions can push but can't create releases directly.)

## Things that bit us
- The panel says "helper out of date" when more than one helper is running or the files changed after
  it started: stop all (`pkill -f "node server/index.js"` on Mac) and start one fresh.
- The log box is hidden; user-facing feedback goes in the report under Set Up Project (`log(msg, cls, true)`).
- Face detection regression clips are in Mitch's Desktop test folders; real webcams are 5-11% tall and off
  to a side, a big centered face means a full-screen camera (blurred background, not two facecams).
- Adobe's UnifiedPluginInstallerAgent supports --install / --remove / --list. On the Mac, installing the
  .ccx this way is UNVERIFIED (a first pilot editor is testing); a .ccx on the Desktop is the fallback.
- Never bypass bot checks (streamscharts.com is behind Cloudflare; the Ambassador list now comes from
  Twitch's own GQL instead).

## Testing like an editor (learned the hard way)
An installed helper runs with a bare PATH and its own tools (yt-dlp in the bin folder, ffmpeg/ffprobe from
node_modules). Anything that works only because Homebrew's tools are on the developer's PATH will fail for
editors (YouTube failed this way: yt-dlp couldn't see ffmpeg). To test faithfully on a Mac that has the
installer's copy: run the repo's `server/index.js` with
`env -i HOME=$HOME PATH="$I/bin:$I/node/bin:/usr/bin:/bin" CNS_BIN="$I/bin" CNS_PORT=8935 NODE_PATH="$I/app/server/node_modules" "$I/node/bin/node" server/index.js`
(I = ~/Library/Application Support/Clip-n-Shipper). With CNS_BIN set, tools.js prefers the bundled tools.
YouTube section downloads occasionally return 403; downloadClip retries (3 tries, web-only client on retries).


## Things learned about Premiere's panel API (verified against the installed app, 2026-12)
- `SequenceSettings.setVideoDisplayFormat` only accepts the named constants (23.976, 25, 29.97 drop / non-drop, feet+frames, frames). Any other number, such as 60 fps's 108, fails with "Illegal Parameter type". So the timecode display of a 30/50/60 fps sequence can't be set directly.
- Fix used since 1.2.0: `Project.createSequenceWithPresetPath(name, path)` with a preset the helper writes (`server/sequencePreset.js`, same XML as Premiere's own `.sqpreset` files). The preset carries the matching timecode display (codes: 100=24, 101=25, 102=29.97 DF, 103=29.97 NDF, 104=30, 105=50, 106=59.94 DF, 107=59.94 NDF, 108=60, 110=23.976). The panel reads the display code back (`Sequence.getSequenceVideoTimeDisplayFormat`) and shows it in the run details.
- Color labels exist only on project items (`ProjectItem.createSetColorLabelAction(0-15)`, `getColorLabelIndex`), not on timeline clips. The panel labels the footage and pill project items; timeline clips made from them are expected to follow (not yet confirmed by a real run).
- Premiere itself crashes (not a catchable error) now and then inside the plugin engine; the `step:` lines in `~/Library/Logs/Adobe/Adobe Premiere Pro <year>/UXPLogs_*.log` show the last call before it.

## Testing the panel without Premiere
`tests/panel` runs the real `uxp-panel/index.js` in jsdom against a fake Premiere and a fake helper (`cd tests/panel && npm install && npm test`). It checks the panel's own logic, not what Premiere does with it. Add a check there when changing the panel's flow.
