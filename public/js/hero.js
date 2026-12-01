// Native motion only. No booking/API code and no permanent hidden-content state.
export function createHeroVideo({ video, source, button, hero, reducedMotion, saveData = false }) {
  let userPaused = reducedMotion.matches || saveData;
  let visible = true;
  let loaded = false;
  let started = false;
  let failed = false;
  let disposed = false;
  let generation = 0;
  let reveal;
  button.hidden = false;
  const label = text => { button.textContent = text; button.setAttribute('aria-label', text); };
  label('Включить видео');

  function pause() { generation++; video.pause(); label('Включить видео'); }
  function play() {
    if (!visible || failed || disposed) return;
    if (!loaded) {
      source.src = source.dataset.src;
      loaded = true;
      video.muted = true;
      video.load();
    }
    const request = ++generation;
    // Autoplay rejection leaves the poster visible and permits a manual retry.
    Promise.resolve(video.play()).then(() => {
      if (disposed || request !== generation || !visible || userPaused) { video.pause(); return; }
      label('Пауза видео');
    }).catch(() => { if (!disposed && request === generation) label('Включить видео'); });
  }
  function fallback() {
    // A deferred source has no src until start; its initial error is not a media failure.
    if (!loaded || disposed) return;
    failed = true;
    pause();
    reveal?.cancel();
    hero.classList.remove('is-playing');
    button.disabled = true;
    label('Видео недоступно');
  }
  function playing() {
    if (!visible || userPaused || disposed) { video.pause(); return; }
    const firstFrame = !hero.classList.contains('is-playing');
    hero.classList.add('is-playing');
    label('Пауза видео');
    if (firstFrame && !reducedMotion.matches && video.animate) {
      reveal = video.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 1100, easing: 'cubic-bezier(.22,1,.36,1)' });
    }
  }
  video.addEventListener('playing', playing);
  video.addEventListener('error', fallback);
  source.addEventListener('error', fallback);
  button.addEventListener('click', () => {
    if (failed) return;
    started = true;
    userPaused = !video.paused;
    if (userPaused) pause(); else play();
  });
  return {
    start() { started = true; if (!userPaused && !reducedMotion.matches) play(); },
    visibility(value) { visible = value; if (!value) pause(); else if (started && !userPaused && !reducedMotion.matches) play(); },
    reduce() { if (reducedMotion.matches) { userPaused = true; pause(); reveal?.cancel(); } },
    dispose() { disposed = true; pause(); },
  };
}

export function initHero({ document, window }) {
  const hero = document.querySelector('.hero--lux');
  if (!hero) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  const video = document.getElementById('hero-video');
  const controller = createHeroVideo({ video, source: video.querySelector('source'), button: document.getElementById('hero-video-toggle'), hero, reducedMotion: reduced, saveData: Boolean(window.navigator.connection?.saveData) });
  const animations = [];
  function revealTypography() {
    if (reduced.matches || !hero.animate) return;
    const letters = hero.querySelectorAll('.lux-title__main > span');
    letters.forEach((letter, index) => {
      animations.push(letter.animate([{ clipPath: 'inset(0 0 100% 0)', transform: 'translateY(18px)' }, { clipPath: 'inset(0)', transform: 'translateY(0)' }], { duration: 850 + index * 90, easing: 'cubic-bezier(.22,1,.36,1)' }));
    });
    for (const selector of ['.lux-title__script', '.lux-description', '.lux-actions']) {
      animations.push(hero.querySelector(selector).animate([{ opacity: .4, transform: 'translateY(14px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 1100, easing: 'cubic-bezier(.22,1,.36,1)' }));
    }
  }
  revealTypography();

  let inView = true;
  const observer = new window.IntersectionObserver(entries => {
    inView = entries[0].isIntersecting;
    controller.visibility(inView && !document.hidden);
  }, { threshold: .12 });
  observer.observe(hero);
  const startVideo = () => {
    if (window.requestIdleCallback) window.requestIdleCallback(() => controller.start(), { timeout: 1500 });
    else window.setTimeout(() => controller.start(), 200);
  };
  if (document.readyState === 'complete') startVideo();
  else window.addEventListener('load', startVideo, { once: true });
  document.addEventListener('visibilitychange', () => controller.visibility(inView && !document.hidden));

  let scrollFrame;
  function scroll() {
    if (reduced.matches || scrollFrame) return;
    scrollFrame = window.requestAnimationFrame(() => {
      scrollFrame = undefined;
      const progress = Math.max(0, Math.min(1, -hero.getBoundingClientRect().top / hero.offsetHeight));
      hero.style.setProperty('--hero-progress', progress.toFixed(3));
    });
  }
  window.addEventListener('scroll', scroll, { passive: true });
  const magnets = hero.querySelectorAll('[data-magnetic]');
  magnets.forEach(button => {
    button.addEventListener('pointermove', event => {
      if (reduced.matches || !finePointer.matches || event.pointerType === 'touch') return;
      const rect = button.getBoundingClientRect();
      const x = Math.max(-5, Math.min(5, (event.clientX - rect.left - rect.width / 2) * .05));
      const y = Math.max(-4, Math.min(4, (event.clientY - rect.top - rect.height / 2) * .08));
      button.style.transform = `translate(${x}px, ${y}px)`;
    });
    const reset = () => { button.style.transform = ''; };
    button.addEventListener('pointerleave', reset);
    button.addEventListener('blur', reset);
  });
  reduced.addEventListener('change', () => {
    controller.reduce();
    if (reduced.matches) {
      animations.forEach(animation => animation.cancel());
      hero.style.setProperty('--hero-progress', '0');
      magnets.forEach(button => { button.style.transform = ''; });
    }
  });

  // Retain the existing mobile menu handler; add keyboard/focus state to this header.
  const burger = document.getElementById('burger');
  const nav = document.getElementById('nav');
  const mobile = window.matchMedia('(max-width: 768px)');
  function syncMenu() {
    const open = burger.getAttribute('aria-expanded') === 'true';
    nav.inert = mobile.matches && !open;
    if (mobile.matches) nav.setAttribute('aria-hidden', String(!open));
    else { nav.removeAttribute('aria-hidden'); document.body.style.overflow = ''; }
    burger.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
  }
  new window.MutationObserver(syncMenu).observe(burger, { attributes: true, attributeFilter: ['aria-expanded'] });
  mobile.addEventListener('change', syncMenu);
  syncMenu();
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !mobile.matches || burger.getAttribute('aria-expanded') !== 'true') return;
    burger.classList.remove('active'); burger.setAttribute('aria-expanded', 'false'); nav.classList.remove('open');
    document.body.style.overflow = ''; burger.focus();
  });
  window.addEventListener('pagehide', () => { controller.dispose(); observer.disconnect(); });
}

if (typeof document !== 'undefined') initHero({ document, window });
