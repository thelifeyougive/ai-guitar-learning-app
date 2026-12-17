# Crystal Guitar Lab

A complete, responsive AI Guitar Learning App in vanilla HTML, CSS and JavaScript.
No build step and no external audio files.

**Current version: 1.0.1** — Stable APK signing: every build is signed
with the same key (`signing/debug.p12`), so updates install over previous
versions. (The first v1.0.0/v1.0.1 builds were each signed with a throwaway
CI key, so uninstall the old app once before installing the fixed v1.0.1.)
Includes the Gemini free-tier fix. GitHub Actions builds the Android APK
and publishes it to the matching GitHub Release.

## Project structure

```text
www/
  index.html   App structure: Learn, Tuner & Lab, Notes-to-TAB, Song Studio, Progress
  style.css    Crystal-clear animated glass UI
  app.js       Tuner, lessons, TAB engine, fretboard, metronome, Gemini AI, progress
capacitor.config.json
README.md
```

## Run it in a browser

Serve the `www/` folder over `http://localhost` or HTTPS (microphone access
requires a secure context in most browsers):

```bash
cd www
python3 -m http.server 8080
# open http://localhost:8080
```

## Wrap it as an Android APK with Capacitor

From this project folder (the one containing `www/`):

```bash
npm init -y
npm install @capacitor/core @capacitor/android
npm install -D @capacitor/cli
npx cap add android
npx cap sync android
npx cap open android
```

`capacitor.config.json` is already set to use `www/` as the web directory.
Build/run the APK or AAB from Android Studio.

### Android microphone permission

The tuner and lesson checks use `getUserMedia`. In the generated Android
project, add this to `android/app/src/main/AndroidManifest.xml` inside
`<manifest>`:

```xml
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
```

Then rebuild and grant microphone permission when Android asks.

## AI features

1. Open the gear icon (or Song Studio → AI settings).
2. Paste your free Gemini API key.
3. Pick `gemini-4-hydrogen` or `gemini-3.8-flash` (or enter a custom model
   override if Google renames a model).
4. Ask the tutor or simplify a song.

The key, progress, saved riffs and cached AI lessons are stored only in the
app's `localStorage` on the device. AI calls use Google Search grounding
(`tools: [{ google_search: {} }]`). Repeated requests are served from the
on-device cache, and HTTP 429 responses show a friendly countdown before an
automatic retry.

## What's inside

- **Learn** — 16-lesson locked/unlocked skill tree across 5 stages, live mic
  checkpoints, 1-Minute Chord Switch Game, chord & scale library.
- **Tuner & Lab** — autocorrelation chromatic tuner with glowing needle,
  Standard / Drop D / Half-Step Down / Open G presets, Karplus–Strong
  reference tones, buzz & mute detector, smart metronome (40–220 BPM,
  4/4, 3/4, 6/8, tap tempo) and mic strum-timing check.
- **Notes-to-TAB** — dynamic-programming position optimiser (open vs
  mid-neck), tap-to-add note pad, wait-for-me scrolling practice, 12-fret
  interactive neck heatmap and chord identifier.
- **Song Studio** — Gemini tutor + AI song simplifier limited to your
  unlocked chords, plus a local TAB notepad.
- **Progress** — daily streak, XP/levels, practice timer, data controls.
