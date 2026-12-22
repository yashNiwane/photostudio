import { sound } from './audio';

const ICON_SOUND_ON = `
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
  <path class="sound-wave sound-wave-inner" d="M15.54 8.46a5 5 0 0 1 0 7.07" />
  <path class="sound-wave sound-wave-outer" d="M19.07 4.93a10 10 0 0 1 0 14.14" />
</svg>`;

const ICON_SOUND_OFF = `
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
  <line x1="23" y1="9" x2="17" y2="15" />
  <line x1="17" y1="9" x2="23" y2="15" />
</svg>`;

function mountSoundToggle(siteNav: Element, navToggle: HTMLButtonElement | null): void {
  if (siteNav.querySelector('.sound-toggle')) {
    return;
  }

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sound-toggle';

  const sync = (enabled: boolean) => {
    btn.setAttribute('aria-pressed', String(enabled));
    btn.setAttribute('aria-label', enabled ? 'Mute website sound effects' : 'Enable website sound effects');
    btn.title = enabled ? 'Sound On (Click to Mute)' : 'Sound Off (Click to Unmute)';
    btn.classList.toggle('is-muted', !enabled);
    btn.innerHTML = enabled ? ICON_SOUND_ON : ICON_SOUND_OFF;
  };

  sound.onChange(sync);

  btn.addEventListener('click', () => {
    sound.toggle();
  });

  if (navToggle) {
    siteNav.insertBefore(btn, navToggle);
  } else {
    siteNav.appendChild(btn);
  }
}

export function initNav(): void {
  sound.initGlobalUiSounds();

  const siteNav = document.querySelector('.site-nav');
  const navToggle = document.querySelector<HTMLButtonElement>('.nav-toggle');
  const navMenu = document.getElementById('nav-menu');
  const navLinks = document.querySelectorAll<HTMLAnchorElement>('.nav-link');

  if (siteNav) {
    mountSoundToggle(siteNav, navToggle);
  }

  const setNavOpen = (open: boolean, playSound = false) => {
    if (!navToggle || !navMenu) {
      return;
    }
    const wasOpen = navMenu.classList.contains('is-open');
    navToggle.setAttribute('aria-expanded', String(open));
    navMenu.classList.toggle('is-open', open);
    if (playSound && wasOpen !== open) {
      sound.play(open ? 'modal-open' : 'modal-close');
    }
  };

  if (navToggle && navMenu) {
    navToggle.addEventListener('click', () => {
      const isOpen = navToggle.getAttribute('aria-expanded') === 'true';
      setNavOpen(!isOpen, true);
    });

    navLinks.forEach((link) => {
      link.addEventListener('click', () => {
        setNavOpen(false, false);
      });
    });

    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && navMenu.classList.contains('is-open')) {
        setNavOpen(false, true);
      }
    });

    document.addEventListener('click', (event) => {
      const target = event.target as Element | null;
      if (target && !target.closest('.site-nav') && navMenu.classList.contains('is-open')) {
        setNavOpen(false, true);
      }
    });
  }
}
