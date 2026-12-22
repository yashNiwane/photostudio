import { initNav } from './nav';

initNav();

const form = document.getElementById('contact-form') as HTMLFormElement | null;
const statusEl = document.getElementById('form-status');

form?.addEventListener('submit', (event) => {
  event.preventDefault();

  const nameInput = form.querySelector<HTMLInputElement>('#name');
  const shootType = form.querySelector<HTMLSelectElement>('#shoot-type');
  const name = nameInput?.value.trim() || 'there';
  const shoot = shootType?.value || 'your shoot';

  if (statusEl) {
    statusEl.textContent = `Thanks, ${name}! Your inquiry for ${shoot} has been received. We'll get back to you shortly.`;
    statusEl.classList.add('is-visible');
  }

  form.reset();
});
