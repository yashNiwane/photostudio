import { initNav } from './nav';
import { sound } from './audio';

initNav();

const filterButtons = document.querySelectorAll<HTMLButtonElement>('.filter-btn');
const galleryCards = Array.from(document.querySelectorAll<HTMLElement>('.gallery-card'));

filterButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const category = btn.dataset.filter ?? 'all';
    const wasActive = btn.classList.contains('is-active');

    filterButtons.forEach((b) => b.classList.remove('is-active'));
    btn.classList.add('is-active');

    galleryCards.forEach((card) => {
      const cardCat = card.dataset.category ?? '';
      const matches = category === 'all' || cardCat === category;
      card.classList.toggle('is-hidden', !matches);
    });

    if (!wasActive) {
      sound.play('filter-toggle', { rate: 1.04 });
    }
  });
});

// Lightbox
const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightbox-img') as HTMLImageElement | null;
const lightboxCat = document.getElementById('lightbox-cat');
const lightboxTitle = document.getElementById('lightbox-title');
const closeBtn = document.getElementById('lightbox-close');
const prevBtn = document.getElementById('lightbox-prev');
const nextBtn = document.getElementById('lightbox-next');

let currentIndex = 0;

const getVisibleCards = () =>
  galleryCards.filter((card) => !card.classList.contains('is-hidden'));

const showLightboxAt = (index: number, pan?: number) => {
  const visible = getVisibleCards();
  if (!visible.length || !lightbox || !lightboxImg || !lightboxCat || !lightboxTitle) {
    return;
  }
  const wasOpen = lightbox.classList.contains('is-open');
  currentIndex = (index + visible.length) % visible.length;
  const card = visible[currentIndex];
  const img = card.querySelector('img');
  if (!img) return;

  lightboxImg.src = img.src;
  lightboxImg.alt = img.alt;
  lightboxCat.textContent = card.dataset.categoryLabel ?? '';
  lightboxTitle.textContent = card.dataset.title ?? '';
  lightbox.classList.add('is-open');
  lightbox.setAttribute('aria-hidden', 'false');

  if (!wasOpen) {
    sound.play('shutter-dslr');
  } else {
    sound.play('frame-next', { pan: pan ?? 0 });
  }
};

const closeLightbox = () => {
  if (!lightbox || !lightbox.classList.contains('is-open')) return;
  lightbox.classList.remove('is-open');
  lightbox.setAttribute('aria-hidden', 'true');
  sound.play('modal-close');
};

galleryCards.forEach((card) => {
  card.addEventListener('click', () => {
    const visible = getVisibleCards();
    const idx = visible.indexOf(card);
    if (idx !== -1) {
      showLightboxAt(idx);
    }
  });
});

closeBtn?.addEventListener('click', closeLightbox);
prevBtn?.addEventListener('click', () => showLightboxAt(currentIndex - 1, -0.26));
nextBtn?.addEventListener('click', () => showLightboxAt(currentIndex + 1, 0.26));

lightbox?.addEventListener('click', (e) => {
  if (e.target === lightbox) {
    closeLightbox();
  }
});

window.addEventListener('keydown', (e) => {
  if (!lightbox?.classList.contains('is-open')) return;
  if (e.key === 'Escape') closeLightbox();
  if (e.key === 'ArrowLeft') showLightboxAt(currentIndex - 1, -0.26);
  if (e.key === 'ArrowRight') showLightboxAt(currentIndex + 1, 0.26);
});
