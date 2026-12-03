# JARVIS PWA

A mobile-first, futuristic AI assistant Progressive Web App with voice interaction.

## Features

- **Dark HUD interface** with an animated orb that reacts to listening / speaking / processing states
- **Voice input** via the Web Speech API (tap the orb to talk)
- **Spoken responses** via `speechSynthesis` (toggleable in settings)
- **Text input fallback** for browsers without speech recognition
- **Settings drawer** for any OpenAI-compatible endpoint:
  - API Base URL (e.g. your FreeLLMAPI router or Cloudflare Worker: `https://your-worker.workers.dev/v1`)
  - API Key
  - Model name
- **Installable PWA** — service worker + manifest, works offline for the shell
- Settings are stored in `localStorage` on-device only

## Usage

1. Open the app (deploy to any static host, or serve locally).
2. Tap the gear icon and enter your API Base URL, key, and model. "Test connection" verifies the setup.
3. Tap the orb to speak, or type in the input box.

The app calls `POST {base}/chat/completions` with the standard OpenAI chat format, so any compatible router works.

## Files

- `index.html` — app shell & settings drawer
- `style.css` — HUD styling, orb animations, responsive layout
- `app.js` — speech I/O, state machine, LLM calls, settings persistence
- `manifest.json` / `sw.js` / `icon.svg` — PWA plumbing
