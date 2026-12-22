import { PendulumScene } from './pendulumScene';

const STUDIO_PHRASES = [
  'Pre-Wedding\nShoot?',
  'Wedding Shoot?',
  'Kids Photoshoot?',
  'Model Portfolio\nShoot?',
  'Birthday Shoot?',
  'Product Shoot?',
  'Real Estate\nShoot?',
  'Advertisement\nShoot?',
];

const canvas = document.getElementById('pendulum-canvas') as HTMLCanvasElement | null;
const questionText = document.getElementById('backdrop-text-question');
const answerText = document.getElementById('backdrop-text-answer');

let phraseIndex = 0;

if (canvas) {
  new PendulumScene(canvas, {
    onStringSweep: (points) => {
      if (!questionText || !answerText || points.length < 2) {
        return;
      }

      const forward = points
        .map((p) => `${p.x.toFixed(3)}% ${p.y.toFixed(3)}%`)
        .join(', ');
      const backward = [...points]
        .reverse()
        .map((p) => `${p.x.toFixed(3)}% ${p.y.toFixed(3)}%`)
        .join(', ');

      // Left of the string reveals "WE GOT YOU."; right of the string shows the question
      answerText.style.clipPath = `polygon(0% 0%, ${forward}, 0% 100%)`;
      questionText.style.clipPath = `polygon(100% 0%, 100% 100%, ${backward})`;
    },
    onRightTurnaround: () => {
      if (!questionText) {
        return;
      }
      phraseIndex = (phraseIndex + 1) % STUDIO_PHRASES.length;
      questionText.textContent = STUDIO_PHRASES[phraseIndex];
    },
  });
}

const navToggle = document.querySelector<HTMLButtonElement>('.nav-toggle');
const navMenu = document.getElementById('nav-menu');
const navLinks = document.querySelectorAll<HTMLAnchorElement>('.nav-link');

const setNavOpen = (open: boolean) => {
  if (!navToggle || !navMenu) {
    return;
  }
  navToggle.setAttribute('aria-expanded', String(open));
  navMenu.classList.toggle('is-open', open);
};

navToggle?.addEventListener('click', () => {
  const isOpen = navToggle.getAttribute('aria-expanded') === 'true';
  setNavOpen(!isOpen);
});

navLinks.forEach((link) => {
  link.addEventListener('click', () => {
    navLinks.forEach((item) => item.classList.remove('is-active'));
    link.classList.add('is-active');
    setNavOpen(false);
  });
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    setNavOpen(false);
  }
});

document.addEventListener('click', (e) => {
  const target = e.target as Node | null;
  if (target && !target.parentElement?.closest('.site-nav')) {
    setNavOpen(false);
  }
});
