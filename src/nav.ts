export function initNav(): void {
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

  if (navToggle && navMenu) {
    navToggle.addEventListener('click', () => {
      const isOpen = navToggle.getAttribute('aria-expanded') === 'true';
      setNavOpen(!isOpen);
    });

    navLinks.forEach((link) => {
      link.addEventListener('click', () => {
        setNavOpen(false);
      });
    });

    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        setNavOpen(false);
      }
    });
  }
}
