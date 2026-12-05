/**
 * Reveal on scroll: elements with [data-reveal] fade/slide in the first time
 * they enter the screen. [data-reveal-group] staggers its direct children.
 * Styles live in src/styles/global.css. Nothing is hidden unless this script
 * runs (html.reveal-ready) and the visitor allows motion.
 */
export function initReveal(): void {
  const root = document.documentElement;
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  document.querySelectorAll<HTMLElement>('[data-reveal-group]').forEach((group) => {
    Array.from(group.children).forEach((child, i) => {
      if (!(child instanceof HTMLElement)) return;
      if (!child.hasAttribute('data-reveal')) child.setAttribute('data-reveal', group.dataset.revealGroup || '');
      child.style.setProperty('--reveal-i', String(Math.min(i, 8)));
    });
  });

  const items = document.querySelectorAll<HTMLElement>('[data-reveal]');
  if (items.length === 0) return;
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          e.target.classList.add('is-visible');
          io.unobserve(e.target);
        }
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
  );
  // Already on screen at load (the module runs after the first paint): keep
  // it shown, so nothing blinks. Only content further down is animated.
  const fold = innerHeight * 0.92;
  items.forEach((el) => {
    if (el.getBoundingClientRect().top < fold) el.classList.add('is-visible');
    else io.observe(el);
  });
  root.classList.add('reveal-ready');

  // A fast jump (anchor link, End key, quick fling) can carry a block from
  // below the screen to above it between two frames, so the observer never
  // sees it on screen. Anything at or above the screen is shown as well.
  let pending = false;
  const sweep = () => {
    pending = false;
    let left = 0;
    items.forEach((el) => {
      if (el.classList.contains('is-visible')) return;
      if (el.getBoundingClientRect().top < innerHeight) {
        el.classList.add('is-visible');
        io.unobserve(el);
      } else left++;
    });
    if (left === 0) removeEventListener('scroll', onScroll);
  };
  const onScroll = () => {
    if (!pending) {
      pending = true;
      requestAnimationFrame(sweep);
    }
  };
  addEventListener('scroll', onScroll, { passive: true });
  // Safety net: never leave content hidden (e.g. printing, odd browsers).
  addEventListener('beforeprint', () => items.forEach((el) => el.classList.add('is-visible')));
}
