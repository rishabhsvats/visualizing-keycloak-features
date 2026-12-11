// Hash-based chapter nav (no router library) + per-chapter wizard panels.
// Each chapter's own module wires its panels into its section; this file
// just owns navigation and bootstraps whichever chapters are built so far.
import { initCh02 } from './ch02.js';
import { initCh04 } from './ch04.js';
import { initCh05 } from './ch05.js';
import { initCh06 } from './ch06.js';
import { initCh07 } from './ch07.js';
import { initCh08 } from './ch08.js';
import { initCh09 } from './ch09.js';
import { initCh10 } from './ch10.js';
import { initCh11 } from './ch11.js';

const sections = Array.from(document.querySelectorAll('.chapter-section'));
const navLinks = Array.from(document.querySelectorAll('.chapter-nav a'));
const DEFAULT_CHAPTER = 'ch02';

function showChapter(id) {
  const target = sections.some((s) => s.id === id) ? id : DEFAULT_CHAPTER;
  sections.forEach((s) => s.classList.toggle('active', s.id === target));
  navLinks.forEach((a) => a.classList.toggle('active', a.dataset.chapter === target));
}

window.addEventListener('hashchange', () => showChapter(window.location.hash.slice(1)));
showChapter(window.location.hash.slice(1) || DEFAULT_CHAPTER);

initCh02();
initCh04();
initCh05();
initCh06();
initCh07();
initCh08();
initCh09();
initCh10();
initCh11();
