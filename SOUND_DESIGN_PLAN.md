# Sound Engineering Plan — Photography Studio Website

## 1. Sonic Identity & Aesthetic
- **Theme**: *Precision Shutter & Darkroom Glass*
- **Mood**: Minimal, tactile, editorial — evocative of a quiet studio and a precision mechanical camera shutter (never loud, game-y, or distracting).
- **Target Audience**: Clients browsing pre-wedding, wedding, portrait, kids, product, and real estate photography on desktop and mobile.

## 2. Signal Chain & Mastering Architecture
All sound effects pass through a single Web Audio API mastering bus in [`src/audio.ts`](src/audio.ts):

```text
AudioBufferSourceNode
  ├─ playbackRate (subtle ±3–5% organic pitch variation)
  ├─ GainNode (per-event gain + velocity scaling)
  ├─ StereoPannerNode (subtle L/R spatial cues)
  └─ Master Bus
       ├─ BiquadFilterNode (highshelf @ 8.5 kHz, -2.0 dB warmth roll-off)
       ├─ DynamicsCompressorNode (threshold -8 dB, knee 6, ratio 8:1, attack 3 ms, release 120 ms)
       └─ Master GainNode (0.88) → AudioContext.destination
```

### Technical Specifications
- **Format**: Mono MP3, 44.1 kHz, 64–96 kbps (CBR), peak-headroom safe (`-0.9 dBFS` to `-4.3 dBFS`).
- **Total Audio Payload**: **23.9 KB** across all 10 assets (fast preload, zero noticeable LCP impact).
- **Licensing**: 100% **CC0 1.0** or **Public Domain** — documented in [`public/audio/ATTRIBUTION.md`](public/audio/ATTRIBUTION.md).

## 3. Asset Inventory & Gain Hierarchy

| Asset ID | File | Size | Duration | Peak | Source License | Mix Target (Linear Gain) |
| --- | --- | --- | --- | --- | --- | --- |
| `shutter-dslr` | `/audio/shutter-dslr.mp3` | 3.1 KB | 0.197 s | -2.2 dBFS | CC0 (Wikimedia SLR) | `0.36` (Signature Moment) |
| `shutter-film` | `/audio/shutter-film.mp3` | 2.8 KB | 0.180 s | -3.0 dBFS | PD (Wikimedia Holga) | `0.15` (Pendulum Swap) |
| `whoosh-pendulum` | `/audio/whoosh-pendulum.mp3` | 4.4 KB | 0.380 s | -4.3 dBFS | CC0 (Wikimedia) | `0.07–0.16` (Velocity-scaled) |
| `form-confirm` | `/audio/form-confirm.mp3` | 4.3 KB | 0.295 s | -1.9 dBFS | CC0 (Kenney) | `0.28` (Booking Confirmation) |
| `modal-open` | `/audio/modal-open.mp3` | 2.1 KB | 0.148 s | -1.8 dBFS | CC0 (Kenney) | `0.18` (Drawer Open / Release) |
| `modal-close` | `/audio/modal-close.mp3` | 2.1 KB | 0.148 s | -2.4 dBFS | CC0 (Kenney) | `0.18` (Lightbox / Drawer Close) |
| `filter-toggle` | `/audio/filter-toggle.mp3` | 2.3 KB | 0.158 s | -2.2 dBFS | CC0 (Kenney) | `0.18` (Filter / Mute Toggle) |
| `frame-next` | `/audio/frame-next.mp3` | 0.9 KB | 0.045 s | -0.9 dBFS | CC0 (Kenney) | `0.22` (Prev/Next Frame) |
| `ui-click` | `/audio/ui-click.mp3` | 0.9 KB | 0.038 s | -2.4 dBFS | CC0 (Kenney) | `0.16` (Nav / CTA Tap) |
| `ui-tick` | `/audio/ui-tick.mp3` | 1.1 KB | 0.062 s | -0.9 dBFS | CC0 (Kenney) | `0.06` (Hover Micro-tick) |

## 4. Interaction-to-Sound Mapping

### Global Navigation & Shared Controls (`src/nav.ts`)
- **Header Sound Toggle (`.sound-toggle`)**: Persists `photostudio:sound-enabled` in `localStorage`. Plays `filter-toggle` on enable (subtle upward pitch `1.08`).
- **Nav Links, Hero CTAs, Socials, Service Links**: Subtle hover `ui-tick` (desktop fine pointers only, ≥85 ms cooldown) and tactile `ui-click` on press.
- **Mobile Nav Drawer**: `modal-open` when expanding, `modal-close` when collapsing.

### Home Hero Pendulum (`src/main.ts`, `src/pendulumScene.ts`)
- *Autoplay-safe*: ambient swing SFX only trigger **after** the user interacts and `AudioContext.state === 'running'`.
- **Center Cross**: Velocity-scaled `whoosh-pendulum` panned along swing direction (`-0.22` / `+0.22`), cooldown ≥500 ms.
- **Right Turnaround (Phrase Change)**: Quiet vintage `shutter-film` snap panned slightly right (`+0.28`), cooldown ≥700 ms.
- **Grab / Release**: Tactile `ui-click` (pitch `0.86`) on grab; soft `modal-open` air puff on release scaled by swing angle.

### Gallery (`src/gallery.ts`)
- **Filter Pills (`All`, `Pre-Wedding`, `Wedding`, `Kids`, `Model Portfolio`, `Product`, `Real Estate`)**: `filter-toggle` with slight pitch lift (`1.04`).
- **Open Photo Card (Lightbox)**: Signature `shutter-dslr` mechanical snap (`0.36` gain, ±3% organic pitch jitter).
- **Previous / Next Frame (Buttons or Arrow Keys)**: `frame-next` panned left (`-0.26`) for Previous and right (`+0.26`) for Next.
- **Close Lightbox (Close Button, Backdrop, or `Escape`)**: Soft `modal-close`.

### Contact (`src/contact.ts`)
- **Shoot Type Select Change**: Subtle `ui-click` (pitch `1.08`).
- **Form Submission Success**: Warm `form-confirm` chime.

## 5. UX, Accessibility & Fatigue Prevention
- **Default state & autoplay compliance**: Sound is **ON by default** (`photostudio:sound-enabled` defaults to `true`). On load, `AudioContext` initializes and attempts to resume + decode all 10 buffers immediately so browsers permitting autoplay or same-origin navigation play right away. Where strict browser autoplay policies hold the context suspended, the first `pointerdown`, `touchstart`, `mousedown`, `click`, or `keydown` unlocks it immediately.
- **One-click Mute**: Always visible in the persistent header bar across all 6 pages with `aria-pressed` and descriptive `aria-label`. Users who explicitly mute keep their choice persisted in `localStorage`.
- **Hover discipline**: Hover ticks run only on fine pointers (`(hover: hover) and (pointer: fine)`), preventing accidental audio spam on mobile touch.
- **Tab visibility**: Automatically suspends `AudioContext` when the browser tab becomes hidden and resumes gracefully when visible again.
- **Cooldown throttling**: Every sound has a per-ID cooldown so rapid interactions never clip or machine-gun.
- **Graceful degradation**: Audio fetch/decode failures are silently caught and never block visual rendering or UI interactivity.
