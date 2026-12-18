/* =====================================================================
   RON — front-end app
   Public site: loads skills + library, search/filter/sort, downloads.
   Studio: passcode sign-in, add/edit/delete skills, upload/edit/delete
   files, edit profile and photo. All user content is escaped before it
   touches the DOM.
   ===================================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Helpers                                                             */
  /* ------------------------------------------------------------------ */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ESC_MAP[ch]);
  const icon = (name, cls = '') => `<svg class="icon${cls ? ` ${cls}` : ''}" aria-hidden="true"><use href="#i-${esc(name)}"></use></svg>`;
  const pad2 = (n) => String(n).padStart(2, '0');
  const uid = (prefix) => `${prefix}_${Math.random().toString(36).slice(2, 10)}`;

  const FALLBACK_PORTRAIT = '/assets/ron-portrait-1080.webp';
  const COLOR_OPTIONS = [
    { id: 'sky', label: 'Sky' },
    { id: 'clay', label: 'Clay' },
    { id: 'moss', label: 'Moss' },
    { id: 'sand', label: 'Sand' },
    { id: 'pine', label: 'Pine' },
    { id: 'oat', label: 'Oat' },
  ];
  const ICON_OPTIONS = [
    { id: 'code', label: 'Code' },
    { id: 'pen', label: 'Design' },
    { id: 'video', label: 'Video' },
    { id: 'sparkles', label: 'Ideas & AI' },
    { id: 'camera', label: 'Camera' },
    { id: 'target', label: 'Goals' },
    { id: 'book', label: 'Learning' },
    { id: 'chart', label: 'Charts' },
    { id: 'palette', label: 'Palette' },
    { id: 'tool', label: 'Tools' },
  ];
  const LEVELS = { Exploring: 1, Practicing: 2, Confident: 3 };
  const FILE_TONES = {
    pdf: 'clay',
    doc: 'sky', docx: 'sky', odt: 'sky', rtf: 'sky', txt: 'sky', md: 'sky', json: 'sky', epub: 'sky',
    xls: 'moss', xlsx: 'moss', csv: 'moss',
    ppt: 'sand', pptx: 'sand',
    zip: 'oat', rar: 'oat', '7z': 'oat', tar: 'oat', gz: 'oat',
    png: 'pine', jpg: 'pine', jpeg: 'pine', webp: 'pine', gif: 'pine', svg: 'pine',
    psd: 'pine', ai: 'pine', fig: 'pine', sketch: 'pine', xd: 'pine',
    mp3: 'clay', wav: 'clay', mp4: 'clay', mov: 'clay', webm: 'clay',
  };
  const DEFAULT_CATEGORIES = ['Guide', 'Template', 'Checklist', 'Toolkit', 'Notes'];

  const state = {
    settings: {
      name: 'Ron', role: '', intro: '', about: '', currentlyLearning: '', email: '', location: '',
      portrait: FALLBACK_PORTRAIT,
    },
    skills: [],
    resources: [],
    meta: { categories: DEFAULT_CATEGORIES.slice(), maxUploadMb: 50, allowedExtensions: [] },
    admin: false,
    query: '',
    category: 'All',
    sort: 'newest',
    loading: true,
    loadError: null,
  };

  class ApiError extends Error {
    constructor(message, status = 0) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
    }
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '—';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
    const mb = n / (1024 * 1024);
    return `${mb.toFixed(mb >= 10 ? 0 : 1).replace(/\.0$/, '')} MB`;
  }

  function formatDate(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
  }

  function fileTheme(ext) {
    const key = String(ext || '').toLowerCase();
    return { tone: FILE_TONES[key] || 'oat', label: (key || 'file').toUpperCase() };
  }

  function downloadLabel(n) {
    const count = Number(n) || 0;
    return `${count} download${count === 1 ? '' : 's'}`;
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext && typeof navigator.clipboard.writeText === 'function') {
      try {
        // Some browsers leave writeText pending without a user gesture; don't hang forever.
        await Promise.race([
          navigator.clipboard.writeText(text),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Clipboard timed out')), 1200)),
        ]);
        return true;
      } catch {
        /* fall through to the legacy approach */
      }
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none;';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Toasts                                                              */
  /* ------------------------------------------------------------------ */
  function toast(message, type = 'success') {
    const region = $('#toastRegion');
    if (!region) return;
    while (region.children.length >= 3) region.firstElementChild.remove();
    const iconName = type === 'error' ? 'alert' : type === 'info' ? 'info' : 'check';
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.innerHTML = `${icon(iconName)}<span>${esc(message)}</span>`;
    region.appendChild(el);
    const remove = () => {
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), reduceMotion.matches ? 20 : 320);
    };
    setTimeout(remove, type === 'error' ? 4600 : 3600);
    el.addEventListener('click', remove);
  }

  /* ------------------------------------------------------------------ */
  /* API                                                                 */
  /* ------------------------------------------------------------------ */
  async function api(path, options = {}) {
    const opts = { credentials: 'same-origin', ...options };
    if (opts.body && !(opts.body instanceof FormData) && typeof opts.body !== 'string') {
      opts.headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
      opts.body = JSON.stringify(opts.body);
    }
    let res;
    try {
      res = await fetch(path, opts);
    } catch {
      throw new ApiError('Could not reach the server. Make sure it is running and try again.', 0);
    }
    let data = null;
    try {
      data = await res.json();
    } catch {
      /* empty or non-JSON response */
    }
    if (!res.ok) {
      if (res.status === 401 && state.admin) handleSessionLost();
      throw new ApiError((data && data.error) || `Something went wrong (${res.status}).`, res.status);
    }
    return data || {};
  }

  /* ------------------------------------------------------------------ */
  /* Modal manager                                                       */
  /* ------------------------------------------------------------------ */
  const modalRoot = $('#modalRoot');
  let activeModal = null;
  let modalCloseTimer = null;

  function focusableIn(container) {
    return $$(
      'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      container
    ).filter((el) => el.offsetParent !== null || el === document.activeElement);
  }

  function openModal({ html, wide = false, narrow = false, initialFocus = null, onMount = null, onClose = null }) {
    if (modalCloseTimer) {
      clearTimeout(modalCloseTimer);
      modalCloseTimer = null;
    }
    if (activeModal) closeModal({ immediate: true, silent: true });

    const lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const wrapper = document.createElement('div');
    wrapper.className = 'modal-view';
    wrapper.innerHTML =
      `<div class="modal-backdrop" data-modal-close></div>` +
      `<div class="modal-dialog${wide ? ' modal-wide' : ''}${narrow ? ' modal-narrow' : ''}" role="dialog" aria-modal="true" aria-labelledby="modalTitle" tabindex="-1">` +
      `<button class="modal-close" type="button" data-modal-close aria-label="Close dialog">${icon('x')}</button>` +
      `${html}</div>`;

    modalRoot.replaceChildren(wrapper);
    modalRoot.hidden = false;
    document.body.classList.add('modal-open');

    const dialog = $('.modal-dialog', wrapper);
    activeModal = { dialog, wrapper, lastFocus, onClose };

    wrapper.addEventListener('click', (e) => {
      const closer = e.target.closest('[data-modal-close]');
      if (closer && wrapper.contains(closer)) closeModal();
    });

    if (typeof onMount === 'function') onMount(dialog, wrapper);

    const target = (initialFocus && $(initialFocus, dialog)) || dialog;
    target.focus({ preventScroll: true });

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (activeModal && activeModal.wrapper === wrapper) modalRoot.classList.add('is-open');
      });
    });
  }

  function closeModal({ immediate = false, silent = false } = {}) {
    const modal = activeModal;
    if (!modal) return;
    activeModal = null;
    modalRoot.classList.remove('is-open');

    const finish = () => {
      modalCloseTimer = null;
      if (activeModal) return; // a newer modal has already replaced this one
      modalRoot.hidden = true;
      modalRoot.replaceChildren();
      document.body.classList.remove('modal-open');
      if (!silent && modal.lastFocus && document.contains(modal.lastFocus)) {
        modal.lastFocus.focus({ preventScroll: true });
      }
      if (typeof modal.onClose === 'function') modal.onClose();
    };

    if (immediate || reduceMotion.matches) finish();
    else modalCloseTimer = setTimeout(finish, 280);
  }

  document.addEventListener('keydown', (e) => {
    if (!activeModal) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeModal();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = focusableIn(activeModal.dialog);
    if (!items.length) {
      e.preventDefault();
      activeModal.dialog.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === activeModal.dialog)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    } else if (!activeModal.dialog.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    }
  });

  function modalHead(iconName, tone, titleHtml, subHtml) {
    return (
      `<span class="modal-icon tone-${tone}">${icon(iconName)}</span>` +
      `<h2 class="modal-title" id="modalTitle">${titleHtml}</h2>` +
      `<p class="modal-sub">${subHtml}</p>`
    );
  }

  function showFormError(el, message) {
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    el.scrollIntoView({ block: 'nearest', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
  }

  function clearFormError(el) {
    if (el) el.classList.remove('show');
  }

  function setBusy(btn, busy, label = 'Working…') {
    if (!btn) return;
    if (busy) {
      if (!btn.dataset.idleHtml) btn.dataset.idleHtml = btn.innerHTML;
      btn.disabled = true;
      btn.classList.add('is-busy');
      btn.innerHTML = `${icon('refresh')} ${esc(label)}`;
    } else {
      btn.disabled = false;
      btn.classList.remove('is-busy');
      if (btn.dataset.idleHtml) {
        btn.innerHTML = btn.dataset.idleHtml;
        delete btn.dataset.idleHtml;
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Settings + admin state                                              */
  /* ------------------------------------------------------------------ */
  function applySettings() {
    const s = state.settings;
    const name = s.name || 'Ron';
    $$('[data-bind]').forEach((el) => {
      const key = el.dataset.bind;
      if (Object.prototype.hasOwnProperty.call(s, key)) el.textContent = s[key] ?? '';
    });
    document.title = `${name} — I learn. I make. I share.`;

    const roleWrap = $('#heroRole');
    if (roleWrap) roleWrap.hidden = !s.role;
    const sep = $('.hero-eyebrow .eyebrow-sep');
    if (sep) sep.hidden = !s.role;

    const aboutParas = String(s.about || s.intro || '')
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);
    const aboutBody = $('#aboutBody');
    if (aboutBody) {
      aboutBody.replaceChildren();
      aboutBody.hidden = aboutParas.length === 0;
      if (aboutParas.length) {
        aboutParas.forEach((text) => {
          const p = document.createElement('p');
          p.textContent = text;
          aboutBody.appendChild(p);
        });
      } else {
        aboutBody.hidden = true;
      }
    }

    const hasNow = Boolean(String(s.currentlyLearning || '').trim());
    const nowCard = $('#nowCard');
    const nowMini = $('#nowMini');
    if (nowCard) nowCard.style.display = hasNow ? '' : 'none';
    if (nowMini) nowMini.hidden = !hasNow;
    const loc = $('#aboutLocation');
    if (loc) loc.hidden = !String(s.location || '').trim();

    // Contact links
    const email = String(s.email || '').trim();
    const emailLink = $('#contactEmailLink');
    const copyBtn = $('#copyEmailBtn');
    const note = $('#contactNote');
    const footerEmail = $('#footerEmail');
    if (email) {
      if (emailLink) {
        emailLink.hidden = false;
        emailLink.href = `mailto:${email}`;
        const span = $('[data-bind="email"]', emailLink);
        if (span) span.textContent = email;
      }
      if (copyBtn) copyBtn.hidden = false;
      if (note) note.textContent = 'No forms, no spam — just email.';
      if (footerEmail) {
        footerEmail.hidden = false;
        footerEmail.href = `mailto:${email}`;
        footerEmail.textContent = 'Email me';
      }
    } else {
      if (emailLink) emailLink.hidden = true;
      if (copyBtn) copyBtn.hidden = true;
      if (note) note.textContent = 'Add an email address in Studio → Edit profile.';
      if (footerEmail) footerEmail.hidden = true;
    }

    // Portrait
    const img = $('#portraitImg');
    if (img) {
      const portrait = s.portrait || FALLBACK_PORTRAIT;
      if (portrait.startsWith('/assets/ron-portrait')) {
        img.setAttribute(
          'srcset',
          '/assets/ron-portrait-540.webp 540w, /assets/ron-portrait-810.webp 810w, /assets/ron-portrait-1080.webp 1080w'
        );
        img.setAttribute('sizes', '(max-width: 960px) 86vw, 38vw');
        img.src = '/assets/ron-portrait-1080.webp';
      } else {
        img.removeAttribute('srcset');
        img.removeAttribute('sizes');
        img.src = portrait;
      }
    }
  }

  function setAdmin(value) {
    state.admin = Boolean(value);
    document.body.classList.toggle('admin-mode', state.admin);
    const bar = $('#adminBar');
    if (bar) bar.hidden = !state.admin;
    const label = $('#studioTriggerLabel');
    if (label) label.textContent = state.admin ? 'Studio on' : 'Studio';
    const trigger = $('#openStudioBtn');
    if (trigger) trigger.setAttribute('aria-label', state.admin ? 'Studio mode is active' : 'Open Studio');
  }

  function handleSessionLost() {
    if (!state.admin) return;
    setAdmin(false);
    toast('Your Studio session ended. Please sign in again.', 'info');
  }

  async function checkSession() {
    try {
      const res = await api('/api/admin/session');
      if (res.authenticated) setAdmin(true);
    } catch {
      /* offline or server not ready — the public site handles its own error */
    }
  }

  /* ------------------------------------------------------------------ */
  /* Stats / marquee / loading                                           */
  /* ------------------------------------------------------------------ */
  const statRafs = { skills: 0, files: 0 };

  function setStat(el, target, animate, key) {
    if (!el) return;
    cancelAnimationFrame(statRafs[key]);
    if (!animate || reduceMotion.matches) {
      el.textContent = pad2(target);
      return;
    }
    const from = Number.parseInt(el.textContent, 10) || 0;
    const start = performance.now();
    const duration = 750;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = pad2(Math.round(from + (target - from) * eased));
      if (t < 1) statRafs[key] = requestAnimationFrame(tick);
    };
    statRafs[key] = requestAnimationFrame(tick);
  }

  function updateStats(animate = false) {
    setStat($('#statSkills'), state.skills.length, animate, 'skills');
    setStat($('#statFiles'), state.resources.length, animate, 'files');
  }

  function renderMarquee() {
    const track = $('#marqueeTrack');
    if (!track) return;
    const labels = ['Learn', ...state.skills.map((s) => s.title), 'Make', 'Share'];
    const group =
      '<div class="marquee-group">' +
      labels.map((label, i) => `<span class="marquee-item${i % 2 ? ' is-alt' : ''}">${esc(label)} ${icon('star')}</span>`).join('') +
      '</div>';
    track.innerHTML = group + group;
  }

  async function loadSite() {
    state.loading = true;
    state.loadError = null;
    try {
      const data = await api('/api/site');
      state.settings = {
        name: 'Ron', role: '', intro: '', about: '', currentlyLearning: '', email: '', location: '',
        portrait: FALLBACK_PORTRAIT, ...(data.settings || {}),
      };
      state.skills = Array.isArray(data.skills) ? data.skills : [];
      state.resources = Array.isArray(data.resources) ? data.resources : [];
      state.meta = {
        categories: Array.isArray(data.meta && data.meta.categories) && data.meta.categories.length ? data.meta.categories : DEFAULT_CATEGORIES.slice(),
        maxUploadMb: Number(data.meta && data.meta.maxUploadMb) || 50,
        allowedExtensions: Array.isArray(data.meta && data.meta.allowedExtensions) ? data.meta.allowedExtensions : [],
      };
      state.loading = false;
      applySettings();
      renderMarquee();
      renderSkills();
      renderLibrary();
      updateStats(true);
    } catch (err) {
      state.loading = false;
      state.loadError = err.message || 'Could not load the site.';
      renderLoadError();
    }
  }

  function renderLoadError() {
    const msg = esc(state.loadError || 'Could not load the site. Please try again.');
    const retry = `<button class="btn btn-primary" type="button" data-retry-load>${icon('refresh')} Try again</button>`;
    const skillsGrid = $('#skillsGrid');
    if (skillsGrid) {
      skillsGrid.innerHTML =
        `<div class="empty-panel"><span class="empty-icon">${icon('alert')}</span>` +
        `<h3>Could not load the skills.</h3><p>${msg}</p>${retry}</div>`;
    }
    const filesGrid = $('#filesGrid');
    if (filesGrid) {
      filesGrid.hidden = true;
      filesGrid.innerHTML = '';
    }
    const count = $('#libraryCount');
    if (count) count.textContent = 'The library could not be loaded.';
    const empty = $('#libraryEmpty');
    if (empty) {
      empty.hidden = false;
      empty.innerHTML = `<span class="empty-icon">${icon('alert')}</span><h3>Could not load the library.</h3><p>${msg}</p>${retry}`;
    }
  }

  async function retryLoad() {
    const skillsGrid = $('#skillsGrid');
    const filesGrid = $('#filesGrid');
    const empty = $('#libraryEmpty');
    const count = $('#libraryCount');
    if (skillsGrid) {
      skillsGrid.innerHTML = [1, 2, 3].map(() => '<div class="skeleton skeleton-skill" aria-hidden="true"></div>').join('');
    }
    if (filesGrid) {
      filesGrid.hidden = false;
      filesGrid.innerHTML = [1, 2, 3].map(() => '<div class="skeleton skeleton-file" aria-hidden="true"></div>').join('');
    }
    if (empty) empty.hidden = true;
    if (count) count.textContent = 'Loading the library…';
    await loadSite();
  }

  /* ------------------------------------------------------------------ */
  /* Skills rendering                                                    */
  /* ------------------------------------------------------------------ */
  function renderSkills() {
    const grid = $('#skillsGrid');
    if (!grid) return;
    const skills = state.skills;

    if (!skills.length) {
      grid.innerHTML =
        `<div class="empty-panel"><span class="empty-icon">${icon('sparkles')}</span>` +
        `<h3>No skills here yet.</h3>` +
        `<p>${state.admin
          ? 'Add the first skill you have been learning — it only takes a minute.'
          : 'Ron is still writing this list. Check back soon.'}</p>` +
        (state.admin
          ? `<button class="btn btn-small" type="button" data-action="add-skill">${icon('plus')} Add a skill</button>`
          : '') +
        `</div>`;
      return;
    }

    grid.innerHTML = skills.map((skill, i) => {
      const tags = (Array.isArray(skill.tags) ? skill.tags : []).slice(0, 8);
      const levelNum = LEVELS[skill.level] || 1;
      const dots = [1, 2, 3]
        .map((n) => `<span class="level-dot${n <= levelNum ? ' on' : ''}"></span>`)
        .join('');
      return (
        `<article class="skill-card tone-${esc(skill.color || 'sky')}" data-skill-id="${esc(skill.id)}" style="--i:${i}">` +
          `<div class="card-admin">` +
            `<button class="card-admin-btn" type="button" data-action="edit-skill" data-id="${esc(skill.id)}">${icon('edit')} Edit</button>` +
            `<button class="card-admin-btn danger" type="button" data-action="delete-skill" data-id="${esc(skill.id)}">${icon('trash')} Delete</button>` +
          `</div>` +
          `<div class="skill-top">` +
            `<span class="skill-icon">${icon(skill.icon || 'sparkles')}</span>` +
            `<div class="skill-meta">` +
              `<span class="skill-num">${pad2(i + 1)}</span>` +
              `<span class="skill-level" aria-label="Level: ${esc(skill.level || 'Exploring')}">` +
                `<span class="level-dots" aria-hidden="true">${dots}</span>` +
                `<span class="level-text">${esc(skill.level || 'Exploring')}</span>` +
              `</span>` +
            `</div>` +
          `</div>` +
          `<h3 class="skill-title">${esc(skill.title)}</h3>` +
          `<p class="skill-desc">${esc(skill.description)}</p>` +
          (tags.length
            ? `<div class="skill-tags">${tags.map((t) => `<span class="skill-tag">${esc(t)}</span>`).join('')}</div>`
            : '') +
        `</article>`
      );
    }).join('');
  }

  /* ------------------------------------------------------------------ */
  /* Library rendering                                                   */
  /* ------------------------------------------------------------------ */
  function categoriesInUse() {
    const present = new Set(state.resources.map((r) => r.category || 'Guide'));
    return state.meta.categories.filter((c) => present.has(c));
  }

  function renderFilterPills() {
    const wrap = $('#filterPills');
    if (!wrap) return;
    const cats = categoriesInUse();
    if (state.category !== 'All' && !cats.includes(state.category)) state.category = 'All';
    const all = ['All', ...cats];
    wrap.innerHTML = all.map((cat) => {
      const count = cat === 'All'
        ? state.resources.length
        : state.resources.filter((r) => (r.category || 'Guide') === cat).length;
      const active = state.category === cat;
      return (
        `<button class="filter-pill${active ? ' active' : ''}" type="button" data-category="${esc(cat)}" aria-pressed="${active}">` +
        `${esc(cat)} <span class="pill-count">${count}</span></button>`
      );
    }).join('');
  }

  function visibleResources() {
    const q = state.query.trim().toLowerCase();
    let list = state.resources.filter((r) => {
      if (state.category !== 'All' && (r.category || 'Guide') !== state.category) return false;
      if (!q) return true;
      const haystack = `${r.title || ''} ${r.description || ''} ${r.category || ''} ${r.ext || ''}`.toLowerCase();
      return q.split(/\s+/).every((token) => haystack.includes(token));
    });
    const byNewest = (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    if (state.sort === 'popular') {
      list = [...list].sort((a, b) => (Number(b.downloads) || 0) - (Number(a.downloads) || 0) || byNewest(a, b));
    } else if (state.sort === 'az') {
      list = [...list].sort((a, b) =>
        String(a.title || '').localeCompare(String(b.title || ''), 'en', { sensitivity: 'base' })
      );
    } else {
      list = [...list].sort(byNewest);
    }
    return list;
  }

  function fileCardHtml(r, i, animate) {
    const { tone, label } = fileTheme(r.ext);
    const id = esc(r.id);
    const category = r.category || 'Guide';
    const sizeText = formatBytes(r.size);
    const dateText = formatDate(r.createdAt);
    const meta = [sizeText, dateText]
      .filter(Boolean)
      .map((part) => `${esc(part)}`)
      .join(`<span class="meta-dot" aria-hidden="true"></span>`);
    return (
      `<article class="file-card tone-${tone}${animate ? ' is-anim' : ''}" data-file-id="${id}" style="--i:${i}">` +
        `<div class="file-cover">` +
          `<span class="file-ext">${esc(label)}</span>` +
          `<div class="file-card-admin">` +
            `<button class="card-admin-btn" type="button" data-action="edit-file" data-id="${id}" aria-label="Edit ${esc(r.title)}">${icon('edit')} Edit</button>` +
            `<button class="card-admin-btn danger" type="button" data-action="delete-file" data-id="${id}" aria-label="Delete ${esc(r.title)}">${icon('trash')}</button>` +
          `</div>` +
          `<div class="file-sheet" aria-hidden="true">` +
            `<div class="file-sheet-top"><span>${esc(label)} · ${esc(category)}</span>${icon('star')}</div>` +
            `<div class="file-sheet-title">${esc(r.title)}</div>` +
            `<div class="file-sheet-lines"><i></i><i></i><i></i></div>` +
          `</div>` +
        `</div>` +
        `<div class="file-body">` +
          `<div class="file-meta"><span class="file-category">${esc(category)}</span>` +
            (meta ? `<span class="meta-dot" aria-hidden="true"></span>${meta}` : '') +
          `</div>` +
          `<h3 class="file-title">${esc(r.title)}</h3>` +
          `<p class="file-desc">${esc(r.description || '')}</p>` +
          `<div class="file-foot">` +
            `<span class="file-stats">${icon('download')}<span class="dl-count" data-downloads-count="${id}">${esc(downloadLabel(r.downloads))}</span></span>` +
            `<div class="file-actions">` +
              `<button class="icon-action" type="button" data-action="copy-link" data-id="${id}" aria-label="Copy download link for ${esc(r.title)}" title="Copy download link">${icon('link')}</button>` +
              `<a class="download-btn" href="/api/files/${encodeURIComponent(r.id)}/download" data-download="${id}" download>Download ${icon('arrow-down')}</a>` +
            `</div>` +
          `</div>` +
        `</div>` +
      `</article>`
    );
  }

  function renderLibrary(animate = false) {
    renderFilterPills();
    const grid = $('#filesGrid');
    const empty = $('#libraryEmpty');
    const count = $('#libraryCount');
    if (!grid || !count || !empty) return;

    const list = visibleResources();
    const total = state.resources.length;
    const filtering = Boolean(state.query.trim()) || state.category !== 'All';

    if (!total) {
      grid.innerHTML = '';
      grid.hidden = true;
      count.textContent = 'The library is empty for now.';
      empty.hidden = false;
      empty.innerHTML =
        `<span class="empty-icon">${icon('file')}</span><h3>The shelves are empty — for now.</h3>` +
        `<p>${state.admin
          ? 'Upload your first file and it will appear here for everyone to download.'
          : 'Ron is still stocking the library. Check back soon for useful files.'}</p>` +
        (state.admin
          ? `<button class="btn btn-primary" type="button" data-action="upload-file">${icon('upload')} Upload a file</button>`
          : '');
      return;
    }

    if (!list.length) {
      grid.innerHTML = '';
      grid.hidden = true;
      count.textContent = `Showing 0 of ${total} file${total === 1 ? '' : 's'}`;
      empty.hidden = false;
      empty.innerHTML =
        `<span class="empty-icon">${icon('search')}</span><h3>No files match that search.</h3>` +
        `<p>Try a different word, or clear the filters to see everything in the library.</p>` +
        `<button class="btn btn-primary" type="button" data-action="clear-filters">${icon('refresh')} Clear search &amp; filters</button>`;
      return;
    }

    empty.hidden = true;
    grid.hidden = false;
    count.textContent = filtering
      ? `Showing ${list.length} of ${total} file${total === 1 ? '' : 's'}`
      : `${total} file${total === 1 ? '' : 's'} ready to download`;
    grid.innerHTML = list.map((r, i) => fileCardHtml(r, i, animate)).join('');
  }

  function bumpDownloadCount(id) {
    const r = state.resources.find((x) => x.id === id);
    if (!r) return;
    r.downloads = (Number(r.downloads) || 0) + 1;
    $$('[data-downloads-count]').forEach((el) => {
      if (el.dataset.downloadsCount === id) el.textContent = downloadLabel(r.downloads);
    });
  }

  function clearFilters() {
    state.query = '';
    state.category = 'All';
    state.sort = 'newest';
    const input = $('#librarySearch');
    const clearBtn = $('#searchClear');
    const sort = $('#sortSelect');
    if (input) input.value = '';
    if (clearBtn) clearBtn.hidden = true;
    if (sort) sort.value = 'newest';
    renderLibrary(true);
  }

  async function handleCopyLink(id) {
    const r = state.resources.find((x) => x.id === id);
    if (!r) return;
    const url = `${location.origin}/api/files/${encodeURIComponent(id)}/download`;
    const ok = await copyText(url);
    if (ok) toast('Download link copied — share it anywhere.', 'success');
    else toast(`Could not copy automatically. The link is: ${url}`, 'error');
  }

  /* ------------------------------------------------------------------ */
  /* Form helpers                                                        */
  /* ------------------------------------------------------------------ */
  function wireCharCount(root, inputId, max) {
    const input = $('#' + inputId, root);
    const counter = $(`[data-count-for="${inputId}"]`, root);
    if (!input || !counter) return;
    const update = () => {
      counter.textContent = `${input.value.length} / ${max}`;
      counter.classList.toggle('over', input.value.length > max);
    };
    input.addEventListener('input', update);
    update();
  }

  function xhrUpload(url, formData, { onProgress } = {}) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.withCredentials = true;
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && typeof onProgress === 'function') onProgress(e.loaded / e.total);
      };
      xhr.onerror = () => reject(new ApiError('The upload was interrupted. Check your connection and try again.', 0));
      xhr.onabort = () => reject(new ApiError('The upload was cancelled.', 0));
      xhr.onload = () => {
        let data = null;
        try {
          data = JSON.parse(xhr.responseText);
        } catch {
          /* ignore non-JSON responses */
        }
        if (xhr.status >= 200 && xhr.status < 300) return resolve(data || {});
        if (xhr.status === 401 && state.admin) handleSessionLost();
        reject(new ApiError((data && data.error) || `Upload failed (${xhr.status}).`, xhr.status));
      };
      xhr.send(formData);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Studio: sign in / out                                               */
  /* ------------------------------------------------------------------ */
  function openLoginModal() {
    if (state.admin) {
      openProfileModal();
      return;
    }
    openModal({
      narrow: true,
      html:
        `<span class="modal-icon tone-ink">${icon('lock')}</span>` +
        `<h2 class="modal-title" id="modalTitle">Welcome to <em>Studio</em></h2>` +
        `<p class="modal-sub">This is where Ron adds skills, uploads files and updates his profile. Everything else on the site stays public.</p>` +
        `<form id="loginForm" novalidate>` +
          `<div class="field">` +
            `<label for="loginPassword">Studio passcode</label>` +
            `<div class="password-wrap">` +
              `<input class="input" id="loginPassword" name="password" type="password" autocomplete="current-password" placeholder="Enter your passcode" required>` +
              `<button class="password-toggle" type="button" id="passwordToggle" aria-label="Show passcode" aria-pressed="false">${icon('eye')}</button>` +
            `</div>` +
          `</div>` +
          `<div class="form-error" id="loginError" role="alert"></div>` +
          `<div class="modal-actions">` +
            `<button class="btn btn-outline" type="button" data-modal-close>Cancel</button>` +
            `<button class="btn btn-primary" type="submit" id="loginSubmit">${icon('lock')} Unlock Studio</button>` +
          `</div>` +
        `</form>` +
        `<p class="login-hint">${icon('info')}<span>Only Ron needs this passcode. Visitors never sign in to browse or download.</span></p>`,
      initialFocus: '#loginPassword',
      onMount(dialog) {
        const form = $('#loginForm', dialog);
        const input = $('#loginPassword', dialog);
        const errorEl = $('#loginError', dialog);
        const toggle = $('#passwordToggle', dialog);

        toggle.addEventListener('click', () => {
          const showing = input.type === 'text';
          input.type = showing ? 'password' : 'text';
          toggle.innerHTML = icon(showing ? 'eye' : 'eye-off');
          toggle.setAttribute('aria-label', showing ? 'Show passcode' : 'Hide passcode');
          toggle.setAttribute('aria-pressed', String(!showing));
          input.focus();
        });

        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          clearFormError(errorEl);
          const password = input.value;
          if (!password) {
            showFormError(errorEl, 'Enter the Studio passcode to continue.');
            input.focus();
            return;
          }
          const btn = $('#loginSubmit', dialog);
          setBusy(btn, true, 'Checking…');
          try {
            await api('/api/admin/login', { method: 'POST', body: { password } });
            setAdmin(true);
            closeModal();
            toast('Welcome back, Ron. Studio is on.');
          } catch (err) {
            setBusy(btn, false);
            showFormError(errorEl, err.message);
            input.select();
          }
        });
      },
    });
  }

  async function logout() {
    try {
      await api('/api/admin/logout', { method: 'POST' });
    } catch {
      /* sign out locally even if the request fails */
    }
    setAdmin(false);
    toast('Signed out of Studio.', 'info');
  }

  function maybeOpenStudioFromHash() {
    if (location.hash !== '#studio') return;
    history.replaceState(null, '', location.pathname + location.search);
    if (!state.admin) openLoginModal();
  }

  /* ------------------------------------------------------------------ */
  /* Studio: skills                                                      */
  /* ------------------------------------------------------------------ */
  function openSkillModal(skillId = null) {
    const existing = skillId ? state.skills.find((s) => s.id === skillId) : null;
    const skill = existing || {
      title: '', description: '', level: 'Exploring', tags: [], color: 'sky', icon: 'sparkles',
    };

    const colorRadios = COLOR_OPTIONS.map((c) =>
      `<label class="color-option tone-${c.id}">` +
        `<input type="radio" name="skillColor" value="${c.id}"${skill.color === c.id ? ' checked' : ''}>` +
        `<span><span class="color-dot"></span>${esc(c.label)}</span>` +
      `</label>`
    ).join('');

    const iconRadios = ICON_OPTIONS.map((ic) =>
      `<label class="icon-option">` +
        `<input type="radio" name="skillIcon" value="${ic.id}"${skill.icon === ic.id ? ' checked' : ''} aria-label="${esc(ic.label)}">` +
        `<span title="${esc(ic.label)}">${icon(ic.id)}</span>` +
      `</label>`
    ).join('');

    const levelOptions = Object.keys(LEVELS)
      .map((lvl) => `<option value="${lvl}"${skill.level === lvl ? ' selected' : ''}>${lvl}</option>`)
      .join('');

    openModal({
      wide: true,
      html:
        modalHead(
          'sparkles',
          'clay',
          existing ? 'Edit <em>skill</em>' : 'Add a <em>skill</em>',
          existing
            ? 'Update what you have learned so far. Keep it short and honest.'
            : 'Share something you have been learning. Keep it short and honest.'
        ) +
        `<form id="skillForm" novalidate>` +
          `<div class="form-grid">` +
            `<div class="field full"><label for="skillTitle">Skill title</label>` +
              `<input class="input" id="skillTitle" name="title" type="text" maxlength="80" required placeholder="e.g. Public Speaking" value="${esc(skill.title)}" autocomplete="off">` +
            `</div>` +
            `<div class="field full"><label for="skillDesc"><span>Short description</span><span class="char-count" data-count-for="skillDesc"></span></label>` +
              `<textarea class="textarea" id="skillDesc" name="description" maxlength="600" rows="3" placeholder="What can you do now, and what are you still figuring out?">${esc(skill.description)}</textarea>` +
            `</div>` +
            `<div class="field"><label for="skillLevel">Level</label>` +
              `<select class="select" id="skillLevel" name="level">${levelOptions}</select>` +
            `</div>` +
            `<div class="field"><label for="skillTags"><span>Tags</span><span class="optional">comma separated</span></label>` +
              `<input class="input" id="skillTags" name="tags" type="text" placeholder="Tools, topics, languages" value="${esc((skill.tags || []).join(', '))}" autocomplete="off">` +
            `</div>` +
            `<div class="field full picker-group"><span class="field-label">Card colour</span>` +
              `<div class="color-options" role="radiogroup" aria-label="Card colour">${colorRadios}</div>` +
            `</div>` +
            `<div class="field full picker-group"><span class="field-label">Icon</span>` +
              `<div class="icon-options" role="radiogroup" aria-label="Icon">${iconRadios}</div>` +
            `</div>` +
          `</div>` +
          `<div class="form-error" id="skillError" role="alert"></div>` +
          `<div class="modal-actions">` +
            `<button class="btn btn-outline" type="button" data-modal-close>Cancel</button>` +
            `<button class="btn btn-primary" type="submit" id="skillSubmit">${existing ? 'Save changes' : 'Add skill'}</button>` +
          `</div>` +
        `</form>`,
      initialFocus: '#skillTitle',
      onMount(dialog) {
        wireCharCount(dialog, 'skillDesc', 600);
        const form = $('#skillForm', dialog);
        const errorEl = $('#skillError', dialog);

        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          clearFormError(errorEl);
          const fd = new FormData(form);
          const payload = {
            title: String(fd.get('title') || '').trim(),
            description: String(fd.get('description') || '').trim(),
            level: String(fd.get('level') || 'Exploring'),
            tags: String(fd.get('tags') || ''),
            color: String(fd.get('skillColor') || 'sky'),
            icon: String(fd.get('skillIcon') || 'sparkles'),
          };
          if (!payload.title) {
            showFormError(errorEl, 'Give the skill a title.');
            $('#skillTitle', dialog).focus();
            return;
          }
          const btn = $('#skillSubmit', dialog);
          setBusy(btn, true, existing ? 'Saving…' : 'Adding…');
          try {
            const res = existing
              ? await api(`/api/admin/skills/${encodeURIComponent(existing.id)}`, { method: 'PUT', body: payload })
              : await api('/api/admin/skills', { method: 'POST', body: payload });
            if (existing) {
              const idx = state.skills.findIndex((s) => s.id === existing.id);
              if (idx >= 0) state.skills[idx] = res.skill;
            } else {
              state.skills.push(res.skill);
            }
            renderSkills();
            renderMarquee();
            updateStats(false);
            closeModal();
            toast(existing ? 'Skill updated.' : `“${res.skill.title}” added to your skills.`);
          } catch (err) {
            setBusy(btn, false);
            showFormError(errorEl, err.message);
          }
        });
      },
    });
  }

  function askDeleteSkill(id) {
    const skill = state.skills.find((s) => s.id === id);
    if (!skill) return;
    openConfirm({
      title: 'Remove this <em>skill</em>?',
      messageHtml: `<strong>${esc(skill.title)}</strong> will be removed from your skills list. This cannot be undone.`,
      confirmLabel: 'Remove skill',
      onConfirm: async () => {
        await api(`/api/admin/skills/${encodeURIComponent(id)}`, { method: 'DELETE' });
        state.skills = state.skills.filter((s) => s.id !== id);
        renderSkills();
        renderMarquee();
        updateStats(false);
        toast('Skill removed.');
      },
    });
  }

  /* ------------------------------------------------------------------ */
  /* Studio: upload + edit files                                         */
  /* ------------------------------------------------------------------ */
  function openUploadModal() {
    const cats = state.meta.categories.length ? state.meta.categories : DEFAULT_CATEGORIES;
    const extList = state.meta.allowedExtensions || [];
    const maxMb = state.meta.maxUploadMb;
    const extHint = extList.length
      ? `PDF, DOCX, XLSX, PPTX, ZIP, images, audio, video and more — up to ${maxMb} MB`
      : `Documents, PDFs, images, archives, audio and video — up to ${maxMb} MB`;
    let selectedFile = null;
    let titleTouched = false;

    openModal({
      wide: true,
      html:
        modalHead(
          'upload',
          'moss',
          'Upload a <em>file</em>',
          'Add something useful to the free library. It becomes publicly downloadable the moment you publish it.'
        ) +
        `<form id="uploadForm" novalidate>` +
          `<div class="field full upload-field">` +
            `<span class="field-label" id="dzLabel">File</span>` +
            `<label class="dropzone" id="dropzone" for="fileInput" aria-labelledby="dzLabel">` +
              `<input type="file" id="fileInput" name="file">` +
              `<span class="dz-inner" id="dzInner">` +
                `<span class="dropzone-icon">${icon('upload')}</span>` +
                `<span class="dropzone-title">Drop a file here, or <u>browse</u></span>` +
                `<span class="dropzone-hint">${esc(extHint)}</span>` +
              `</span>` +
            `</label>` +
          `</div>` +
          `<div class="form-grid">` +
            `<div class="field full"><label for="fileTitle">Title</label>` +
              `<input class="input" id="fileTitle" name="title" type="text" maxlength="110" required placeholder="What is this file called?" autocomplete="off">` +
            `</div>` +
            `<div class="field full"><label for="fileDesc"><span>Description</span><span class="char-count" data-count-for="fileDesc"></span></label>` +
              `<textarea class="textarea" id="fileDesc" name="description" maxlength="600" rows="2" placeholder="What is inside, and who is it for?"></textarea>` +
            `</div>` +
            `<div class="field"><label for="fileCategory">Category</label>` +
              `<select class="select" id="fileCategory" name="category">` +
                cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('') +
              `</select>` +
            `</div>` +
          `</div>` +
          `<div class="upload-progress" id="uploadProgress" hidden>` +
            `<div class="upload-progress-track"><div class="upload-progress-bar" id="uploadBar"></div></div>` +
            `<div class="upload-progress-text"><span id="uploadStatus">Uploading…</span><span id="uploadPercent">0%</span></div>` +
          `</div>` +
          `<div class="form-error" id="uploadError" role="alert"></div>` +
          `<div class="modal-actions">` +
            `<button class="btn btn-outline" type="button" data-modal-close>Cancel</button>` +
            `<button class="btn btn-primary" type="submit" id="uploadSubmit">${icon('upload')} Publish file</button>` +
          `</div>` +
        `</form>`,
      initialFocus: '#fileTitle',
      onMount(dialog, wrapper) {
        const form = $('#uploadForm', dialog);
        const fileInput = $('#fileInput', dialog);
        const dropzone = $('#dropzone', dialog);
        const dzInner = $('#dzInner', dialog);
        const titleInput = $('#fileTitle', dialog);
        const errorEl = $('#uploadError', dialog);
        const progress = $('#uploadProgress', dialog);
        const bar = $('#uploadBar', dialog);
        const percent = $('#uploadPercent', dialog);
        const status = $('#uploadStatus', dialog);
        const submitBtn = $('#uploadSubmit', dialog);
        wireCharCount(dialog, 'fileDesc', 600);

        titleInput.addEventListener('input', () => {
          titleTouched = titleInput.value.trim().length > 0;
        });

        const setError = (message) => showFormError(errorEl, message);
        const clearError = () => clearFormError(errorEl);

        function showEmptyDropzone() {
          dzInner.innerHTML =
            `<span class="dropzone-icon">${icon('upload')}</span>` +
            `<span class="dropzone-title">Drop a file here, or <u>browse</u></span>` +
            `<span class="dropzone-hint">${esc(extHint)}</span>`;
          dropzone.classList.remove('has-file');
        }

        function setFile(file) {
          clearError();
          if (!file) return;
          const ext = (/\.([A-Za-z0-9]+)$/.exec(file.name) || [])[1];
          const lower = (ext || '').toLowerCase();
          if (!ext) {
            setError('Files without an extension are not supported. Try a PDF, document, image or archive.');
            fileInput.value = '';
            return;
          }
          if (extList.length && !extList.includes(lower)) {
            setError(`.${lower} files are not supported. Try a document, PDF, image, archive, deck, sheet, audio or video file.`);
            fileInput.value = '';
            return;
          }
          if (file.size > maxMb * 1024 * 1024) {
            setError(`That file is ${formatBytes(file.size)}. The limit is ${maxMb} MB.`);
            fileInput.value = '';
            return;
          }
          if (file.size === 0) {
            setError('That file looks empty. Choose another one.');
            fileInput.value = '';
            return;
          }
          selectedFile = file;
          const theme = fileTheme(lower);
          dzInner.innerHTML =
            `<span class="dropzone-file tone-${theme.tone}">` +
              `<span class="file-badge">${esc(theme.label)}</span>` +
              `<span class="file-info"><strong>${esc(file.name)}</strong><small>${esc(formatBytes(file.size))} · click to choose a different file</small></span>` +
            `</span>`;
          dropzone.classList.add('has-file');
          if (!titleTouched) {
            const tidy = file.name
              .replace(/\.[^.]+$/, '')
              .replace(/[_-]+/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 110);
            if (tidy) titleInput.value = tidy.charAt(0).toUpperCase() + tidy.slice(1);
          }
        }

        fileInput.addEventListener('change', () => {
          setFile(fileInput.files && fileInput.files[0]);
          fileInput.value = '';
        });

        ['dragenter', 'dragover'].forEach((type) => {
          dropzone.addEventListener(type, (e) => {
            e.preventDefault();
            dropzone.classList.add('dragover');
          });
        });
        ['dragleave', 'dragend'].forEach((type) => {
          dropzone.addEventListener(type, () => dropzone.classList.remove('dragover'));
        });
        dropzone.addEventListener('drop', (e) => {
          e.preventDefault();
          dropzone.classList.remove('dragover');
          const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
          if (file) setFile(file);
        });

        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          clearError();
          if (!selectedFile) {
            setError('Choose a file to upload first.');
            dropzone.scrollIntoView({ block: 'nearest', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
            return;
          }
          const title = titleInput.value.trim();
          if (!title) {
            setError('Give your file a title.');
            titleInput.focus();
            return;
          }

          const fd = new FormData();
          fd.append('file', selectedFile, selectedFile.name);
          fd.append('title', title);
          fd.append('description', String($('#fileDesc', dialog).value || '').trim());
          fd.append('category', String($('#fileCategory', dialog).value || cats[0]));

          progress.hidden = false;
          bar.style.width = '0%';
          percent.textContent = '0%';
          status.textContent = 'Uploading…';
          dropzone.classList.add('is-disabled');
          titleInput.disabled = true;
          setBusy(submitBtn, true, 'Uploading…');

          try {
            const res = await xhrUpload('/api/admin/resources', fd, {
              onProgress(ratio) {
                const pct = Math.max(1, Math.min(100, Math.round(ratio * 100)));
                bar.style.width = `${pct}%`;
                percent.textContent = `${pct}%`;
                if (pct >= 100) status.textContent = 'Finishing up…';
              },
            });
            state.resources.push(res.resource);
            renderLibrary(false);
            updateStats(false);
            if (activeModal && activeModal.wrapper === wrapper) closeModal();
            toast(`“${res.resource.title}” is now live in the library.`);
          } catch (err) {
            progress.hidden = true;
            dropzone.classList.remove('is-disabled');
            titleInput.disabled = false;
            setBusy(submitBtn, false);
            setError(err.message);
          }
        });

        showEmptyDropzone();
      },
    });
  }

  function openEditFileModal(id) {
    const resource = state.resources.find((r) => r.id === id);
    if (!resource) return;
    const cats = state.meta.categories.length ? state.meta.categories : DEFAULT_CATEGORIES;

    openModal({
      html:
        modalHead(
          'file',
          'sky',
          'Edit file <em>details</em>',
          `Update how <strong>${esc(resource.title)}</strong> appears in the library. The file itself stays as it is.`
        ) +
        `<form id="editFileForm" novalidate>` +
          `<div class="form-grid">` +
            `<div class="field full"><label for="editFileTitle">Title</label>` +
              `<input class="input" id="editFileTitle" name="title" type="text" maxlength="110" required value="${esc(resource.title)}">` +
            `</div>` +
            `<div class="field full"><label for="editFileDesc"><span>Description</span><span class="char-count" data-count-for="editFileDesc"></span></label>` +
              `<textarea class="textarea" id="editFileDesc" name="description" maxlength="600" rows="3">${esc(resource.description || '')}</textarea>` +
            `</div>` +
            `<div class="field"><label for="editFileCategory">Category</label>` +
              `<select class="select" id="editFileCategory" name="category">` +
                cats.map((c) => `<option value="${esc(c)}"${(resource.category || 'Guide') === c ? ' selected' : ''}>${esc(c)}</option>`).join('') +
              `</select>` +
            `</div>` +
          `</div>` +
          `<div class="form-error" id="editFileError" role="alert"></div>` +
          `<div class="modal-actions">` +
            `<button class="btn btn-outline" type="button" data-modal-close>Cancel</button>` +
            `<button class="btn btn-primary" type="submit" id="editFileSubmit">Save changes</button>` +
          `</div>` +
        `</form>`,
      initialFocus: '#editFileTitle',
      onMount(dialog) {
        wireCharCount(dialog, 'editFileDesc', 600);
        const form = $('#editFileForm', dialog);
        const errorEl = $('#editFileError', dialog);
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          clearFormError(errorEl);
          const fd = new FormData(form);
          const payload = {
            title: String(fd.get('title') || '').trim(),
            description: String(fd.get('description') || '').trim(),
            category: String(fd.get('category') || 'Guide'),
          };
          if (!payload.title) {
            showFormError(errorEl, 'Give your file a title.');
            $('#editFileTitle', dialog).focus();
            return;
          }
          const btn = $('#editFileSubmit', dialog);
          setBusy(btn, true, 'Saving…');
          try {
            const res = await api(`/api/admin/resources/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
            const idx = state.resources.findIndex((r) => r.id === id);
            if (idx >= 0) state.resources[idx] = res.resource;
            renderLibrary(false);
            closeModal();
            toast('File details updated.');
          } catch (err) {
            setBusy(btn, false);
            showFormError(errorEl, err.message);
          }
        });
      },
    });
  }

  function askDeleteFile(id) {
    const resource = state.resources.find((r) => r.id === id);
    if (!resource) return;
    openConfirm({
      title: 'Delete this <em>file</em>?',
      messageHtml: `<strong>${esc(resource.title)}</strong> and its download link will be removed for everyone. This cannot be undone.`,
      confirmLabel: 'Delete file',
      onConfirm: async () => {
        await api(`/api/admin/resources/${encodeURIComponent(id)}`, { method: 'DELETE' });
        state.resources = state.resources.filter((r) => r.id !== id);
        renderLibrary(false);
        updateStats(false);
        toast('File deleted.');
      },
    });
  }

  /* ------------------------------------------------------------------ */
  /* Studio: profile + portrait                                          */
  /* ------------------------------------------------------------------ */
  function openProfileModal() {
    const s = state.settings;
    const maxAvatarMb = 12;

    openModal({
      wide: true,
      html:
        modalHead(
          'user',
          'sky',
          'Edit <em>profile</em>',
          'These details appear across the public site — your intro, about text, contact email and portrait.'
        ) +
        `<form id="profileForm" novalidate>` +
          `<div class="avatar-row">` +
            `<div class="avatar-preview"><img id="avatarPreview" src="${esc(s.portrait || FALLBACK_PORTRAIT)}" alt="Current portrait"></div>` +
            `<div class="avatar-info"><strong>Portrait photo</strong><span>Shown in the hero. A portrait (3:4) works best. JPG, PNG, WEBP or GIF up to ${maxAvatarMb} MB.</span></div>` +
            `<button class="avatar-btn" id="avatarBtn" type="button">Change photo</button>` +
            `<input type="file" id="avatarInput" accept="image/jpeg,image/png,image/webp,image/gif,image/avif">` +
          `</div>` +
          `<div class="form-grid">` +
            `<div class="field"><label for="profileName">Name</label>` +
              `<input class="input" id="profileName" name="name" type="text" maxlength="40" required value="${esc(s.name || '')}" autocomplete="name">` +
            `</div>` +
            `<div class="field"><label for="profileLocation"><span>Location</span><span class="optional">optional</span></label>` +
              `<input class="input" id="profileLocation" name="location" type="text" maxlength="80" value="${esc(s.location || '')}" placeholder="City, country — or a mood">` +
            `</div>` +
            `<div class="field full"><label for="profileRole"><span>Tagline</span><span class="optional">optional</span></label>` +
              `<input class="input" id="profileRole" name="role" type="text" maxlength="90" value="${esc(s.role || '')}" placeholder="Lifelong learner · Builder · Sharer">` +
            `</div>` +
            `<div class="field full"><label for="profileNow">Currently learning</label>` +
              `<input class="input" id="profileNow" name="currentlyLearning" type="text" maxlength="130" value="${esc(s.currentlyLearning || '')}" placeholder="One short line for the floating card">` +
            `</div>` +
            `<div class="field full"><label for="profileEmail"><span>Contact email</span><span class="optional">shown publicly</span></label>` +
              `<input class="input" id="profileEmail" name="email" type="email" maxlength="120" value="${esc(s.email || '')}" placeholder="you@example.com" autocomplete="email">` +
            `</div>` +
            `<div class="field full"><label for="profileIntro"><span>Hero intro</span><span class="char-count" data-count-for="profileIntro"></span></label>` +
              `<textarea class="textarea" id="profileIntro" name="intro" maxlength="420" rows="2">${esc(s.intro || '')}</textarea>` +
            `</div>` +
            `<div class="field full"><label for="profileAbout"><span>About</span><span class="char-count" data-count-for="profileAbout"></span></label>` +
              `<textarea class="textarea" id="profileAbout" name="about" maxlength="2600" rows="5">${esc(s.about || '')}</textarea>` +
              `<span class="field-hint">Separate paragraphs with a blank line.</span>` +
            `</div>` +
          `</div>` +
          `<div class="form-error" id="profileError" role="alert"></div>` +
          `<div class="modal-actions">` +
            `<button class="btn btn-outline" type="button" data-modal-close>Cancel</button>` +
            `<button class="btn btn-primary" type="submit" id="profileSubmit">Save profile</button>` +
          `</div>` +
        `</form>`,
      initialFocus: '#profileName',
      onMount(dialog) {
        wireCharCount(dialog, 'profileIntro', 420);
        wireCharCount(dialog, 'profileAbout', 2600);
        const form = $('#profileForm', dialog);
        const errorEl = $('#profileError', dialog);
        const avatarInput = $('#avatarInput', dialog);
        const avatarBtn = $('#avatarBtn', dialog);
        const avatarPreview = $('#avatarPreview', dialog);

        avatarBtn.addEventListener('click', () => avatarInput.click());
        avatarInput.addEventListener('change', async () => {
          const file = avatarInput.files && avatarInput.files[0];
          avatarInput.value = '';
          if (!file) return;
          if (!/^image\//.test(file.type)) {
            toast('Please choose a JPG, PNG, WEBP or GIF image.', 'error');
            return;
          }
          if (file.size > maxAvatarMb * 1024 * 1024) {
            toast(`That image is too large. The limit is ${maxAvatarMb} MB.`, 'error');
            return;
          }
          setBusy(avatarBtn, true, 'Uploading…');
          try {
            const fd = new FormData();
            fd.append('photo', file, file.name);
            const res = await xhrUpload('/api/admin/avatar', fd);
            state.settings = { ...state.settings, ...(res.settings || {}) };
            if (res.settings && res.settings.portrait) avatarPreview.src = res.settings.portrait;
            applySettings();
            toast('Portrait updated.');
          } catch (err) {
            toast(err.message, 'error');
          } finally {
            setBusy(avatarBtn, false);
          }
        });

        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          clearFormError(errorEl);
          const fd = new FormData(form);
          const payload = {
            name: String(fd.get('name') || '').trim(),
            role: String(fd.get('role') || '').trim(),
            location: String(fd.get('location') || '').trim(),
            currentlyLearning: String(fd.get('currentlyLearning') || '').trim(),
            email: String(fd.get('email') || '').trim(),
            intro: String(fd.get('intro') || '').trim(),
            about: String(fd.get('about') || '').trim(),
          };
          if (!payload.name) {
            showFormError(errorEl, 'Your name cannot be empty.');
            $('#profileName', dialog).focus();
            return;
          }
          if (payload.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(payload.email)) {
            showFormError(errorEl, 'Please enter a valid email address, or leave it empty.');
            $('#profileEmail', dialog).focus();
            return;
          }
          const btn = $('#profileSubmit', dialog);
          setBusy(btn, true, 'Saving…');
          try {
            const res = await api('/api/admin/settings', { method: 'PUT', body: payload });
            state.settings = { ...state.settings, ...res.settings };
            applySettings();
            closeModal();
            toast('Profile updated.');
          } catch (err) {
            setBusy(btn, false);
            showFormError(errorEl, err.message);
          }
        });
      },
    });
  }

  /* ------------------------------------------------------------------ */
  /* Confirm dialog                                                      */
  /* ------------------------------------------------------------------ */
  function openConfirm({ title, messageHtml, confirmLabel = 'Delete', onConfirm }) {
    openModal({
      narrow: true,
      html:
        `<span class="modal-icon">${icon('trash')}</span>` +
        `<h2 class="modal-title" id="modalTitle">${title}</h2>` +
        `<p class="confirm-message">${messageHtml}</p>` +
        `<div class="form-error" id="confirmError" role="alert"></div>` +
        `<div class="modal-actions">` +
          `<button class="btn btn-outline" type="button" data-modal-close>Keep it</button>` +
          `<button class="btn btn-danger" type="button" id="confirmBtn">${esc(confirmLabel)}</button>` +
        `</div>`,
      initialFocus: '#confirmBtn',
      onMount(dialog) {
        const btn = $('#confirmBtn', dialog);
        const errorEl = $('#confirmError', dialog);
        btn.addEventListener('click', async () => {
          clearFormError(errorEl);
          setBusy(btn, true, 'Working…');
          try {
            await onConfirm();
            closeModal();
          } catch (err) {
            setBusy(btn, false);
            showFormError(errorEl, err.message);
          }
        });
      },
    });
  }

  /* ------------------------------------------------------------------ */
  /* Library controls + global events                                    */
  /* ------------------------------------------------------------------ */
  function bindLibraryControls() {
    const search = $('#librarySearch');
    const clearBtn = $('#searchClear');
    const sort = $('#sortSelect');

    if (search) {
      search.addEventListener('input', () => {
        state.query = search.value;
        if (clearBtn) clearBtn.hidden = !search.value;
        renderLibrary(false);
      });
      search.addEventListener('search', () => {
        state.query = search.value;
        if (clearBtn) clearBtn.hidden = !search.value;
        renderLibrary(false);
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (search) {
          search.value = '';
          search.focus();
        }
        state.query = '';
        clearBtn.hidden = true;
        renderLibrary(false);
      });
    }

    if (sort) {
      sort.addEventListener('change', () => {
        state.sort = sort.value;
        renderLibrary(false);
      });
    }
  }

  function bindGlobalEvents() {
    document.addEventListener('click', (e) => {
      const retry = e.target.closest('[data-retry-load]');
      if (retry) {
        retryLoad();
        return;
      }

      const pill = e.target.closest('#filterPills [data-category]');
      if (pill) {
        state.category = pill.dataset.category || 'All';
        renderLibrary(false);
        return;
      }

      const download = e.target.closest('a[data-download]');
      if (download) {
        const id = download.dataset.download;
        if (id) setTimeout(() => bumpDownloadCount(id), 900);
        // No preventDefault — the browser handles the download itself.
      }

      const actionEl = e.target.closest('[data-action]');
      if (actionEl) {
        const action = actionEl.dataset.action;
        const id = actionEl.dataset.id;
        switch (action) {
          case 'add-skill':
            openSkillModal();
            break;
          case 'edit-skill':
            if (id) openSkillModal(id);
            break;
          case 'delete-skill':
            if (id) askDeleteSkill(id);
            break;
          case 'upload-file':
            openUploadModal();
            break;
          case 'edit-file':
            if (id) openEditFileModal(id);
            break;
          case 'delete-file':
            if (id) askDeleteFile(id);
            break;
          case 'edit-profile':
            openProfileModal();
            break;
          case 'logout':
            logout();
            break;
          case 'copy-link':
            if (id) handleCopyLink(id);
            break;
          case 'clear-filters':
            clearFilters();
            break;
          default:
            break;
        }
        return;
      }

      const studio = e.target.closest('[data-open-studio]');
      if (studio) {
        if (state.admin) openProfileModal();
        else openLoginModal();
      }
    });

    const openStudioBtn = $('#openStudioBtn');
    if (openStudioBtn) {
      openStudioBtn.addEventListener('click', () => {
        if (state.admin) openProfileModal();
        else openLoginModal();
      });
    }

    const copyEmailBtn = $('#copyEmailBtn');
    if (copyEmailBtn) {
      copyEmailBtn.addEventListener('click', async () => {
        const email = String(state.settings.email || '').trim();
        if (!email) {
          toast('Add an email address in Studio → Edit profile first.', 'info');
          return;
        }
        const ok = await copyText(email);
        const note = $('#contactNote');
        if (ok) {
          toast('Email address copied.');
          if (note) {
            const original = note.textContent;
            note.textContent = 'Copied to your clipboard ✓';
            setTimeout(() => { if (note.textContent.startsWith('Copied')) note.textContent = original; }, 2600);
          }
        } else {
          toast(`Could not copy automatically. The address is ${email}`, 'error');
        }
      });
    }

    window.addEventListener('hashchange', maybeOpenStudioFromHash);
  }

  /* ------------------------------------------------------------------ */
  /* Header, menu, reveal                                                */
  /* ------------------------------------------------------------------ */
  function initHeader() {
    const header = $('#siteHeader');
    if (!header) return;

    const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 14);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    const sections = ['about', 'skills', 'library', 'contact']
      .map((id) => document.getElementById(id))
      .filter(Boolean);
    const links = $$('.nav-link');
    const setActive = () => {
      const probe = window.scrollY + window.innerHeight * 0.32;
      let current = '';
      for (const section of sections) {
        if (section.offsetTop <= probe) current = section.id;
      }
      links.forEach((link) => link.classList.toggle('active', link.dataset.nav === current));
    };
    setActive();
    window.addEventListener('scroll', setActive, { passive: true });
    window.addEventListener('resize', setActive);
  }

  function initMenu() {
    const toggle = $('#menuToggle');
    const menu = $('#mobileMenu');
    if (!toggle || !menu) return;

    const setOpen = (open) => {
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      menu.hidden = !open;
    };

    toggle.addEventListener('click', () => setOpen(menu.hidden));
    menu.addEventListener('click', (e) => {
      if (e.target.closest('a, button')) setOpen(false);
    });
    document.addEventListener('click', (e) => {
      if (menu.hidden) return;
      if (!menu.contains(e.target) && !toggle.contains(e.target)) setOpen(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !menu.hidden) setOpen(false);
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth > 900 && !menu.hidden) setOpen(false);
    });
  }

  function initReveal() {
    const items = $$('.reveal');
    if (!items.length) return;
    if (!('IntersectionObserver' in window) || reduceMotion.matches) {
      items.forEach((el) => el.classList.add('in-view'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
    );
    items.forEach((el) => observer.observe(el));
  }

  /* ------------------------------------------------------------------ */
  /* Start                                                               */
  /* ------------------------------------------------------------------ */
  function init() {
    const year = $('#year');
    if (year) year.textContent = String(new Date().getFullYear());

    initHeader();
    initMenu();
    initReveal();
    bindLibraryControls();
    bindGlobalEvents();

    loadSite();
    checkSession().then(maybeOpenStudioFromHash);
  }

  document.documentElement.classList.add('js');
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
