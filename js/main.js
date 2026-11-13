/* =========================================================
   Glyca — site interactions
   ========================================================= */
(function () {
    'use strict';

    document.documentElement.classList.add('js');

    /* ---------- Icons ---------- */
    if (window.lucide) window.lucide.createIcons();

    /* ---------- Sticky header ---------- */
    const header = document.querySelector('.site-header');
    const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    /* ---------- Mobile menu ---------- */
    const toggle = document.getElementById('navToggle');
    const links = document.getElementById('navLinks');

    const setMenu = (open) => {
        links.classList.toggle('is-open', open);
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
        toggle.innerHTML = `<i data-lucide="${open ? 'x' : 'menu'}"></i>`;
        if (window.lucide) window.lucide.createIcons();
    };

    toggle.addEventListener('click', () => setMenu(!links.classList.contains('is-open')));
    links.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && links.classList.contains('is-open')) setMenu(false);
    });

    /* ---------- Active nav link ---------- */
    const navAnchors = [...links.querySelectorAll('a')];
    const setActive = (href) =>
        navAnchors.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === href));

    const sections = navAnchors
        .map((a) => a.getAttribute('href'))
        .filter((href) => href !== '#top')
        .map((href) => document.querySelector(href))
        .filter(Boolean);

    window.addEventListener('scroll', () => {
        if (window.scrollY < 300) setActive('#top');
    }, { passive: true });

    if ('IntersectionObserver' in window) {
        const navObserver = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting && window.scrollY >= 300) setActive(`#${entry.target.id}`);
            });
        }, { rootMargin: '-45% 0px -50% 0px' });
        sections.forEach((s) => navObserver.observe(s));

        /* ---------- Reveal on scroll ---------- */
        const revealObserver = new IntersectionObserver((entries, obs) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                entry.target.classList.add('is-visible');
                obs.unobserve(entry.target);
            });
        }, { threshold: 0.12 });

        document.querySelectorAll('.reveal').forEach((el, i) => {
            el.style.transitionDelay = `${(i % 4) * 70}ms`;
            revealObserver.observe(el);
        });
    } else {
        document.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-visible'));
    }

    /* ---------- Hero parallax (desktop, motion allowed) ---------- */
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    const hero = document.querySelector('.hero');
    const layers = [...document.querySelectorAll('[data-parallax]')];

    if (hero && layers.length && !reduceMotion && finePointer) {
        let raf = null;
        hero.addEventListener('mousemove', (e) => {
            const rect = hero.getBoundingClientRect();
            const dx = (e.clientX - rect.left) / rect.width - 0.5;
            const dy = (e.clientY - rect.top) / rect.height - 0.5;
            if (raf) cancelAnimationFrame(raf);
            raf = requestAnimationFrame(() => {
                layers.forEach((el) => {
                    const depth = Number(el.dataset.parallax) || 10;
                    el.style.translate = `${(-dx * depth).toFixed(2)}px ${(-dy * depth).toFixed(2)}px`;
                });
            });
        });
        hero.addEventListener('mouseleave', () => {
            layers.forEach((el) => { el.style.translate = '0 0'; });
        });
    }
})();
