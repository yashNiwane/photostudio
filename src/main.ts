import { PendulumScene } from './pendulumScene';
import { initNav } from './nav';
import { sound } from './audio';

initNav();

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
    onCenterCross: (speedNorm, direction) => {
      if (!sound.isRunning()) {
        return;
      }
      sound.play('whoosh-pendulum', {
        gain: 0.065 + speedNorm * 0.095,
        pan: direction * 0.22,
        rate: 0.92 + speedNorm * 0.18,
      });
    },
    onRightTurnaround: () => {
      if (questionText) {
        phraseIndex = (phraseIndex + 1) % STUDIO_PHRASES.length;
        questionText.textContent = STUDIO_PHRASES[phraseIndex];
      }
      if (sound.isRunning()) {
        sound.play('shutter-film', { pan: 0.28, gain: 0.15 });
      }
    },
    onGrab: () => {
      sound.play('ui-click', { rate: 0.86, gain: 0.2 });
    },
    onRelease: (angleAbs) => {
      const intensity = Math.min(1, angleAbs / 0.9);
      sound.play('modal-open', {
        rate: 0.94 + intensity * 0.14,
        gain: 0.09 + intensity * 0.1,
      });
    },
  });
}

const navLinks = document.querySelectorAll<HTMLAnchorElement>('.nav-link');
navLinks.forEach((link) => {
  link.addEventListener('click', () => {
    navLinks.forEach((item) => item.classList.remove('is-active'));
    link.classList.add('is-active');
  });
});

// Scroll-triggered reveal for home sections
const reveals = document.querySelectorAll<HTMLElement>('.reveal');
if (reveals.length > 0 && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12 }
  );
  reveals.forEach((el) => observer.observe(el));
} else {
  reveals.forEach((el) => el.classList.add('is-visible'));
}

// Mouse-following spotlight effect on service cards
document.querySelectorAll<HTMLElement>('.spotlight-card').forEach((card) => {
  card.addEventListener('pointermove', (e) => {
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
    card.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
  });
});
