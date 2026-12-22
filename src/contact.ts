import { initNav } from './nav';
import { sound } from './audio';

initNav();

const form = document.getElementById('contact-form') as HTMLFormElement | null;
const statusEl = document.getElementById('form-status');
const shootSelect = form?.querySelector<HTMLSelectElement>('#shoot-type');

shootSelect?.addEventListener('change', () => {
  sound.play('ui-click', { rate: 1.08 });
});

form?.addEventListener('submit', (event) => {
  event.preventDefault();

  const nameInput = form.querySelector<HTMLInputElement>('#name');
  const name = nameInput?.value.trim() || 'there';
  const shoot = shootSelect?.value || 'your shoot';

  if (statusEl) {
    statusEl.textContent = `Thanks, ${name}! Your inquiry for ${shoot} has been received. We'll get back to you shortly.`;
    statusEl.classList.add('is-visible');
  }

  sound.play('form-confirm');
  form.reset();
});
