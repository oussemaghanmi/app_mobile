/* Site vitrine CrohnCare : langue, menu mobile, taille de l'APK, plateforme du visiteur. Sans dépendance. */
(function () {
  'use strict';
  var dict = window.CRONCARE_I18N || {};
  var root = document.documentElement;
  var LANGS = ['fr', 'ar', 'en'];
  var STORE = 'croncare-site-lang';

  // Le français est le texte d'origine de la page : on le mémorise avant toute traduction.
  var fr = Object.assign({}, dict.fr || {});
  document.querySelectorAll('[data-i18n]').forEach(function (el) {
    fr[el.getAttribute('data-i18n')] = el.textContent.trim().replace(/\s+/g, ' ');
  });
  document.querySelectorAll('[data-i18n-attr]').forEach(function (el) {
    pairs(el).forEach(function (p) {
      if (!(p[1] in fr)) fr[p[1]] = el.getAttribute(p[0]);
    });
  });
  dict.fr = fr;

  function pairs(el) {
    return el
      .getAttribute('data-i18n-attr')
      .split(';')
      .map(function (s) {
        return s.split(':');
      });
  }

  function t(lang, key) {
    var d = dict[lang] || fr;
    return key in d ? d[key] : fr[key];
  }

  var current = 'fr';

  function apply(lang) {
    if (LANGS.indexOf(lang) < 0) lang = 'fr';
    current = lang;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = t(lang, 'meta.title');
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(lang, el.getAttribute('data-i18n'));
    });
    document.querySelectorAll('[data-i18n-attr]').forEach(function (el) {
      pairs(el).forEach(function (p) {
        el.setAttribute(p[0], t(lang, p[1]));
      });
    });
    document.querySelectorAll('.lang').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-lang') === lang));
    });
    document.querySelectorAll('[data-src-ar]').forEach(function (img) {
      if (!img.hasAttribute('data-src-fr')) img.setAttribute('data-src-fr', img.getAttribute('src'));
      img.src = img.getAttribute(lang === 'ar' ? 'data-src-ar' : 'data-src-fr');
    });
    renderSize();
    setMenu(false);
    try {
      localStorage.setItem(STORE, lang);
    } catch (e) {
      /* stockage indisponible : la langue n'est simplement pas retenue */
    }
  }

  function initialLang() {
    var q = new URLSearchParams(location.search).get('lang');
    if (q && LANGS.indexOf(q) >= 0) return q;
    try {
      var s = localStorage.getItem(STORE);
      if (s && LANGS.indexOf(s) >= 0) return s;
    } catch (e) {
      /* ignoré */
    }
    var nav = (navigator.language || 'fr').slice(0, 2).toLowerCase();
    return LANGS.indexOf(nav) >= 0 ? nav : 'fr';
  }

  // Taille du fichier APK, formatée dans la langue choisie (renseignée au build).
  function renderSize() {
    document.querySelectorAll('.apk-size').forEach(function (el) {
      var bytes = Number(el.getAttribute('data-bytes'));
      if (!bytes) {
        el.textContent = '';
        return;
      }
      var mb = new Intl.NumberFormat(current === 'ar' ? 'ar-TN' : current, {
        maximumFractionDigits: 1,
      }).format(bytes / 1e6);
      el.textContent = ' · ' + mb + ' ' + t(current, 'unit.mb');
    });
  }

  // Menu mobile
  var menu = document.querySelector('.menu');
  var nav = document.getElementById('nav');
  function setMenu(open) {
    if (!menu) return;
    menu.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-label', t(current, open ? 'nav.close' : 'nav.menu'));
    nav.classList.toggle('nav--open', open);
  }
  if (menu) {
    menu.addEventListener('click', function () {
      setMenu(menu.getAttribute('aria-expanded') !== 'true');
    });
    nav.addEventListener('click', function (e) {
      if (e.target.closest('a')) setMenu(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') setMenu(false);
    });
  }

  document.querySelectorAll('.lang').forEach(function (b) {
    b.addEventListener('click', function () {
      apply(b.getAttribute('data-lang'));
    });
  });

  // Plateforme du visiteur : sur iPhone, la version web passe en premier ; sur Android, l'APK.
  var ua = navigator.userAgent || '';
  var ios =
    /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) root.classList.add('is-ios');
  if (/Android/.test(ua)) root.classList.add('is-android');

  // Version web absente du déploiement (variables Supabase non fournies) : on masque ses liens.
  if (root.getAttribute('data-webapp') === 'off') {
    document.querySelectorAll('[data-webapp], [data-qr="web"]').forEach(function (el) {
      el.hidden = true;
    });
  }

  apply(initialLang());
})();
