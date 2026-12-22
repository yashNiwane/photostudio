export type SoundId =
  | 'shutter-dslr'
  | 'shutter-film'
  | 'whoosh-pendulum'
  | 'ui-tick'
  | 'ui-click'
  | 'filter-toggle'
  | 'frame-next'
  | 'modal-open'
  | 'modal-close'
  | 'form-confirm';

export interface PlayOptions {
  /** Linear gain multiplier (0..1) applied before the master bus */
  gain?: number;
  /** Stereo pan from -1 (left) to +1 (right) */
  pan?: number;
  /** Base playback rate multiplier (default 1) */
  rate?: number;
  /** Symmetric random pitch variation range, e.g. 0.04 => ±4% */
  jitter?: number;
}

interface SoundSpec {
  url: string;
  defaultGain: number;
  cooldownMs: number;
  jitter: number;
}

const STORAGE_KEY = 'photostudio:sound-enabled';

const SOUND_LIBRARY: Record<SoundId, SoundSpec> = {
  'shutter-dslr': {
    url: '/audio/shutter-dslr.mp3',
    defaultGain: 0.36,
    cooldownMs: 120,
    jitter: 0.03,
  },
  'shutter-film': {
    url: '/audio/shutter-film.mp3',
    defaultGain: 0.15,
    cooldownMs: 700,
    jitter: 0.035,
  },
  'whoosh-pendulum': {
    url: '/audio/whoosh-pendulum.mp3',
    defaultGain: 0.12,
    cooldownMs: 500,
    jitter: 0.06,
  },
  'ui-tick': {
    url: '/audio/ui-tick.mp3',
    defaultGain: 0.06,
    cooldownMs: 85,
    jitter: 0.04,
  },
  'ui-click': {
    url: '/audio/ui-click.mp3',
    defaultGain: 0.16,
    cooldownMs: 55,
    jitter: 0.03,
  },
  'filter-toggle': {
    url: '/audio/filter-toggle.mp3',
    defaultGain: 0.18,
    cooldownMs: 70,
    jitter: 0.025,
  },
  'frame-next': {
    url: '/audio/frame-next.mp3',
    defaultGain: 0.22,
    cooldownMs: 50,
    jitter: 0.035,
  },
  'modal-open': {
    url: '/audio/modal-open.mp3',
    defaultGain: 0.18,
    cooldownMs: 100,
    jitter: 0.02,
  },
  'modal-close': {
    url: '/audio/modal-close.mp3',
    defaultGain: 0.18,
    cooldownMs: 100,
    jitter: 0.02,
  },
  'form-confirm': {
    url: '/audio/form-confirm.mp3',
    defaultGain: 0.28,
    cooldownMs: 250,
    jitter: 0.01,
  },
};

type ChangeListener = (enabled: boolean) => void;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private readonly buffers = new Map<SoundId, AudioBuffer>();
  private readonly rawBytes = new Map<SoundId, ArrayBuffer>();
  private readonly loadingRaw = new Map<SoundId, Promise<ArrayBuffer | null>>();
  private readonly loading = new Map<SoundId, Promise<AudioBuffer | null>>();
  private readonly lastPlayed = new Map<SoundId, number>();
  private readonly listeners = new Set<ChangeListener>();
  private enabled: boolean;
  private prefetchStarted = false;
  private preloadStarted = false;
  private unlockBound = false;
  private uiSoundsBound = false;
  private readonly canHoverFine =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  constructor() {
    this.enabled = this.readPreference();
    this.bindVisibility();
  }

  private readPreference(): boolean {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored === 'false') return false;
      if (stored === 'true') return true;
    } catch {
      // Ignore storage access errors (private browsing / sandboxed iframes)
    }
    return true;
  }

  private writePreference(value: boolean): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(value));
    } catch {
      // Ignore storage write errors
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();

    // Master warmth shelf -> compressor limiter -> master gain
    const warmthShelf = ctx.createBiquadFilter();
    warmthShelf.type = 'highshelf';
    warmthShelf.frequency.value = 8500;
    warmthShelf.gain.value = -2.0;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -8;
    compressor.knee.value = 6;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.12;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.enabled ? 0.88 : 0.0;

    warmthShelf.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.ctx = ctx;
    this.masterGain = masterGain;
    return ctx;
  }

  private bindVisibility(): void {
    if (typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) {
        if (this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
      } else if (this.enabled && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    });
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isRunning(): boolean {
    return this.enabled && this.ctx !== null && this.ctx.state === 'running';
  }

  public onChange(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    listener(this.enabled);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public setEnabled(next: boolean, playFeedback = false): void {
    this.enabled = next;
    this.writePreference(next);

    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(next ? 0.88 : 0.0, now, 0.015);
    }

    if (next) {
      this.unlock();
      if (playFeedback) {
        this.play('filter-toggle', { rate: 1.08, gain: 0.2 });
      }
    }

    this.listeners.forEach((fn) => fn(this.enabled));
  }

  public toggle(): void {
    this.setEnabled(!this.enabled, true);
  }

  /** Warms HTTP cache without creating an AudioContext before user gesture */
  public prefetchAll(): void {
    if (this.prefetchStarted || typeof window === 'undefined') return;
    this.prefetchStarted = true;
    const ids = Object.keys(SOUND_LIBRARY) as SoundId[];
    ids.forEach((id) => {
      void this.fetchRaw(id);
    });
  }

  private async fetchRaw(id: SoundId): Promise<ArrayBuffer | null> {
    const cached = this.rawBytes.get(id);
    if (cached) return cached;

    const pending = this.loadingRaw.get(id);
    if (pending) return pending;

    const promise = fetch(SOUND_LIBRARY[id].url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((data) => {
        if (data) {
          this.rawBytes.set(id, data);
        }
        return data;
      })
      .catch(() => null)
      .finally(() => {
        this.loadingRaw.delete(id);
      });

    this.loadingRaw.set(id, promise);
    return promise;
  }

  public preloadAll(): void {
    this.prefetchAll();
    if (this.preloadStarted) return;
    this.preloadStarted = true;
    const ids = Object.keys(SOUND_LIBRARY) as SoundId[];
    ids.forEach((id) => {
      void this.loadBuffer(id);
    });
  }

  private async loadBuffer(id: SoundId): Promise<AudioBuffer | null> {
    const existing = this.buffers.get(id);
    if (existing) return existing;

    const pending = this.loading.get(id);
    if (pending) return pending;

    const ctx = this.ensureContext();
    if (!ctx) return null;

    const promise = this.fetchRaw(id)
      // Slice creates an independent copy because decodeAudioData detaches the buffer
      .then((data) => (data ? ctx.decodeAudioData(data.slice(0)) : null))
      .then((buffer) => {
        if (buffer) {
          this.buffers.set(id, buffer);
        }
        return buffer;
      })
      .catch(() => null)
      .finally(() => {
        this.loading.delete(id);
      });

    this.loading.set(id, promise);
    return promise;
  }

  public unlock(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.preloadAll();

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  public bindAutoUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;

    const events = ['pointerdown', 'touchstart', 'mousedown', 'click', 'keydown'] as const;
    const cleanup = () => {
      events.forEach((evt) => window.removeEventListener(evt, onGesture));
    };

    const onGesture = () => {
      if (!this.enabled) return;
      this.unlock();
      if (this.ctx?.state === 'running') {
        cleanup();
      }
    };

    events.forEach((evt) => window.addEventListener(evt, onGesture, { passive: true }));
  }

  public play(id: SoundId, options: PlayOptions = {}): void {
    if (!this.enabled) return;

    const spec = SOUND_LIBRARY[id];
    const nowMs = performance.now();
    const prevMs = this.lastPlayed.get(id) ?? -Infinity;
    if (nowMs - prevMs < spec.cooldownMs) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const buffer = this.buffers.get(id);
    if (!buffer) {
      this.lastPlayed.set(id, nowMs);
      void this.loadBuffer(id).then((decoded) => {
        if (decoded && this.enabled && performance.now() - nowMs < 300) {
          this.dispatchBuffer(decoded, spec, options);
        }
      });
      return;
    }

    this.lastPlayed.set(id, nowMs);
    this.dispatchBuffer(buffer, spec, options);
  }

  private dispatchBuffer(buffer: AudioBuffer, spec: SoundSpec, options: PlayOptions): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const jitter = options.jitter ?? spec.jitter;
    const rate = (options.rate ?? 1) * (1 + (Math.random() * 2 - 1) * jitter);
    source.playbackRate.value = Math.max(0.5, Math.min(2.0, rate));

    const gainNode = ctx.createGain();
    gainNode.gain.value = options.gain ?? spec.defaultGain;

    source.connect(gainNode);

    if (typeof ctx.createStereoPanner === 'function' && options.pan) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, options.pan));
      gainNode.connect(panner);
      panner.connect(this.masterGain);
    } else {
      gainNode.connect(this.masterGain);
    }

    source.start();
  }

  public initGlobalUiSounds(): void {
    this.prefetchAll();
    this.bindAutoUnlock();
    // Sound is ON by default: attempt immediate unlock & decode so browsers
    // that allow autoplay (or same-origin navigations) play without delay.
    if (this.enabled) {
      this.unlock();
    }
    if (this.uiSoundsBound || typeof document === 'undefined') return;
    this.uiSoundsBound = true;

    const selector =
      '.nav-link, .nav-brand, .hero-cta-btn, .hero-cta-secondary, .social-link, .service-card-link, .form-submit-btn';

    if (this.canHoverFine) {
      document.addEventListener(
        'pointerover',
        (event) => {
          const target = event.target as Element | null;
          const interactive = target?.closest(selector);
          if (!interactive) return;
          const related = event.relatedTarget as Node | null;
          if (related && interactive.contains(related)) return;
          this.play('ui-tick');
        },
        { passive: true }
      );
    }

    document.addEventListener(
      'click',
      (event) => {
        const target = event.target as Element | null;
        if (target?.closest(selector)) {
          this.play('ui-click');
        }
      },
      { passive: true }
    );
  }
}

export const sound = new SoundEngine();
