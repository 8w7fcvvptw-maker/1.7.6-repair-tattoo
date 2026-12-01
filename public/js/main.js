/* ===== DOM REFERENCES ===== */
const header         = document.getElementById('header');
const burger         = document.getElementById('burger');
const nav            = document.getElementById('nav');
const navLinks       = document.querySelectorAll('.nav__link');

const lightbox       = document.getElementById('lightbox');
const lightboxImg    = document.getElementById('lightbox-img');
const lightboxClose  = document.getElementById('lightbox-close');
const lightboxPrev   = document.getElementById('lightbox-prev');
const lightboxNext   = document.getElementById('lightbox-next');
const portfolioGrid  = document.querySelector('.portfolio__grid');
const portfolioFilters = document.querySelectorAll('.portfolio__filter');

let portfolioItems   = document.querySelectorAll('.portfolio__item:not(.is-hidden)');
let currentImageIndex = 0;
let lightboxTrigger;
let portfolioImages  = [];

function refreshPortfolioItems() {
  portfolioItems = document.querySelectorAll('.portfolio__item:not(.is-hidden)');
  portfolioImages = Array.from(portfolioItems).map(
    item => item.querySelector('img').src
  );
}

refreshPortfolioItems();

/* ===== HEADER SCROLL ===== */
window.addEventListener('scroll', () => {
  header.classList.toggle('scrolled', window.scrollY > 50);
}, { passive: true });

/* ===== MOBILE MENU ===== */
function closeMobileNav() {
  burger.classList.remove('active');
  burger.setAttribute('aria-expanded', 'false');
  burger.setAttribute('aria-label', 'Открыть меню');
  nav.classList.remove('open');
  document.body.style.overflow = '';
}

burger.addEventListener('click', () => {
  const isOpen = nav.classList.toggle('open');
  burger.classList.toggle('active', isOpen);
  burger.setAttribute('aria-expanded', String(isOpen));
  burger.setAttribute('aria-label', isOpen ? 'Закрыть меню' : 'Открыть меню');
  document.body.style.overflow = isOpen ? 'hidden' : '';
});

navLinks.forEach(link => {
  link.addEventListener('click', closeMobileNav);
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && nav.classList.contains('open')) {
    closeMobileNav(); burger.focus();
  }
});
window.matchMedia('(max-width: 768px)').addEventListener('change', closeMobileNav);

/* ===== ACTIVE NAV LINK ===== */
const navSections = document.querySelectorAll('section[id]');

const navObserver = new IntersectionObserver(
  entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const id = entry.target.id;
        navLinks.forEach(link => {
          link.classList.toggle('active', link.getAttribute('href') === `#${id}`);
        });
      }
    });
  },
  { rootMargin: '-40% 0px -60% 0px' }
);

navSections.forEach(section => navObserver.observe(section));

/* ===== SCROLL ANIMATIONS ===== */
const fadeElements = document.querySelectorAll('.fade-in');

const fadeObserver = new IntersectionObserver(
  entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.remove('reveal-pending');
        entry.target.classList.add('visible');
        fadeObserver.unobserve(entry.target);
      }
    });
  },
  { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
);

fadeElements.forEach(el => {
  el.classList.add('reveal-pending');
  fadeObserver.observe(el);
});

/* ===== PORTFOLIO FILTER ===== */
portfolioFilters.forEach(filterBtn => {
  filterBtn.addEventListener('click', () => {
    const filter = filterBtn.dataset.filter;

    portfolioFilters.forEach(btn => {
      const isActive = btn === filterBtn;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });

    document.querySelectorAll('.portfolio__item').forEach(item => {
      const category = item.dataset.category;
      const show = filter === 'all' || category === filter;
      item.classList.toggle('is-hidden', !show);
    });

    refreshPortfolioItems();
    bindPortfolioClicks();
  });
});

/* ===== LIGHTBOX ===== */
function openLightbox(index) {
  if (!portfolioImages.length) return;
  lightboxTrigger = document.activeElement;
  currentImageIndex = index;
  lightboxImg.src = portfolioImages[index];
  lightboxImg.alt = portfolioItems[index].querySelector('img').alt;
  lightbox.classList.add('active');
  lightbox.removeAttribute('inert');
  lightboxClose.focus();
  document.body.style.overflow = 'hidden';
}

function closeLightbox() {
  lightbox.classList.remove('active');
  lightbox.setAttribute('inert', '');
  lightboxTrigger?.focus();
  document.body.style.overflow = '';
}

function showPrevImage() {
  if (!portfolioImages.length) return;
  currentImageIndex = (currentImageIndex - 1 + portfolioImages.length) % portfolioImages.length;
  lightboxImg.src = portfolioImages[currentImageIndex];
  lightboxImg.alt = portfolioItems[currentImageIndex].querySelector('img').alt;
}

function showNextImage() {
  if (!portfolioImages.length) return;
  currentImageIndex = (currentImageIndex + 1) % portfolioImages.length;
  lightboxImg.src = portfolioImages[currentImageIndex];
  lightboxImg.alt = portfolioItems[currentImageIndex].querySelector('img').alt;
}

function bindPortfolioClicks() {
  portfolioItems.forEach((item, index) => {
    item.tabIndex = 0;
    item.setAttribute('role', 'button');
    item.setAttribute('aria-label', `Открыть: ${item.querySelector('img').alt}`);
    item.onclick = () => openLightbox(index);
    item.onkeydown = event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openLightbox(index); }
    };
  });
}

bindPortfolioClicks();

lightboxClose.addEventListener('click', closeLightbox);
lightboxPrev.addEventListener('click', showPrevImage);
lightboxNext.addEventListener('click', showNextImage);

lightbox.addEventListener('click', e => {
  if (e.target === lightbox) closeLightbox();
});

document.addEventListener('keydown', e => {
  if (!lightbox.classList.contains('active')) return;
  if (e.key === 'Tab') {
    const buttons = [lightboxClose, lightboxPrev, lightboxNext];
    const index = buttons.indexOf(document.activeElement);
    e.preventDefault(); buttons[(index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
  }
  if (e.key === 'Escape')     closeLightbox();
  if (e.key === 'ArrowLeft')  showPrevImage();
  if (e.key === 'ArrowRight') showNextImage();
});

/* ===== FAQ ACCORDION (single open) ===== */
const faqItems = document.querySelectorAll('.faq__item');

faqItems.forEach(item => {
  item.addEventListener('toggle', () => {
    if (item.open) {
      faqItems.forEach(other => {
        if (other !== item) other.open = false;
      });
    }
  });
});

/* ===== FLOATING MOBILE CTA ===== */
const floatingCta = document.getElementById('floating-cta');
const MOBILE_MQ = window.matchMedia('(max-width: 768px)');

function updateFloatingCta() {
  if (!floatingCta) return;
  const isMobile = MOBILE_MQ.matches;
  document.body.classList.toggle('has-floating-cta', isMobile);
  floatingCta.setAttribute('aria-hidden', String(!isMobile));
}

updateFloatingCta();
MOBILE_MQ.addEventListener('change', updateFloatingCta);

/* ===== ATMOSPHERE VIDEO (lazy load + play) ===== */
const atmosphereVideo = document.getElementById('atmosphere-video');
const atmosphereFrame = document.querySelector('.atmosphere__frame');

if (atmosphereVideo && atmosphereFrame) {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function playAtmosphereVideo() {
    if (prefersReducedMotion) return;
    atmosphereVideo.preload = 'auto';
    const playPromise = atmosphereVideo.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => {});
    }
  }

  function pauseAtmosphereVideo() {
    if (!atmosphereVideo.paused) atmosphereVideo.pause();
  }

  const videoObserver = new IntersectionObserver(
    entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          playAtmosphereVideo();
        } else {
          pauseAtmosphereVideo();
        }
      });
    },
    { threshold: 0.2, rootMargin: '80px 0px' }
  );

  videoObserver.observe(atmosphereFrame);

  const frameObserver = new IntersectionObserver(
    entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          atmosphereFrame.classList.add('visible');
          frameObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.15 }
  );

  frameObserver.observe(atmosphereFrame);
}
