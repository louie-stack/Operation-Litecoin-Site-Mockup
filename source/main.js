// Operation Litecoin: smooth scroll. The hero painting is a still image with a CSS shine on the carved L.
// Page logic, the testing-area tabs and the form live in js/operation-litecoin.js.
import Lenis from 'lenis';

const RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

const lenis = RM ? null : new Lenis({ lerp: 0.1, smoothWheel: true });
window.olLenis = lenis; // the download dialog stops/starts it
window.olScrollTo = (target, offset = -90) => {
  if (lenis) lenis.scrollTo(target, { offset, duration: 1.4 });
  else (typeof target === 'number' ? window.scrollTo(0, target) : target.scrollIntoView());
};
$$('a[href^="#"]:not([data-ol-dl])').forEach((a) => a.addEventListener('click', (e) => {
  const t = $(a.getAttribute('href'));
  if (!t) return;
  e.preventDefault();
  window.olScrollTo(t);
}));

if (lenis) {
  const tick = (now) => { lenis.raf(now); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
