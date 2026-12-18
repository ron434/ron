'use strict';

/**
 * Ron — personal site & free file library
 * A small, dependency-light Express server:
 *   • public JSON API + public file downloads
 *   • cookie-protected Studio API for managing skills, files and profile
 *   • JSON-file database + local uploads folder (easy to back up or move)
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const express = require('express');
const multer = require('multer');
const sharp = require('sharp');
const { createGitHubStore } = require('./lib/github-store');

// Optional .env support (Node 20.12+). Real environment variables always win.
try {
  if (typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(path.join(__dirname, '.env'));
  }
} catch (err) {
  if (err.code !== 'ENOENT') console.warn(`Could not load .env: ${err.message}`);
}

/* ------------------------------------------------------------------ */
/* Configuration                                                       */
/* ------------------------------------------------------------------ */
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const SEED_DIR = path.join(ROOT, 'seed');
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'ron-studio';
const USING_DEFAULT_PASSWORD = !process.env.ADMIN_PASSWORD;
const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  crypto.createHash('sha256').update(`ron-studio-session::${ADMIN_PASSWORD}`).digest('hex');
const MAX_UPLOAD_MB = Math.max(1, Math.min(200, Number(process.env.MAX_UPLOAD_MB) || 50));
const MAX_AVATAR_MB = 12;
const SESSION_DAYS = 7;
const COOKIE_NAME = 'ron_studio';

// Optional GitHub-backed storage (keeps data/ safe on hosts with an ephemeral disk).
const GITHUB_TOKEN = (process.env.GITHUB_TOKEN || '').trim();
const GITHUB_REPO = (process.env.GITHUB_REPO || '').trim();
const GITHUB_BRANCH = (process.env.GITHUB_BRANCH || 'main').trim() || 'main';
const GITHUB_API_URL = (process.env.GITHUB_API_URL || 'https://api.github.com').trim();
// Download counts are saved a little while after the last click (not on every download).
const COUNT_SYNC_DELAY_MS = Math.max(500, Number(process.env.COUNT_SYNC_DELAY_MS) || 90000);

let gitHubStore = null;
if (GITHUB_TOKEN && GITHUB_REPO) {
  try {
    gitHubStore = createGitHubStore({
      dataDir: DATA_DIR,
      repo: GITHUB_REPO,
      branch: GITHUB_BRANCH,
      token: GITHUB_TOKEN,
      apiBase: GITHUB_API_URL,
    });
  } catch (err) {
    console.warn(`GitHub sync disabled: ${err.message}`);
  }
} else if (GITHUB_TOKEN || GITHUB_REPO) {
  console.warn('GitHub sync disabled: set both GITHUB_TOKEN and GITHUB_REPO (and optionally GITHUB_BRANCH).');
}

const CATEGORIES = ['Guide', 'Template', 'Checklist', 'Toolkit', 'Notes'];
const LEVELS = ['Exploring', 'Practicing', 'Confident'];
const COLORS = ['sky', 'clay', 'moss', 'sand', 'pine', 'oat'];
const ICONS = ['code', 'pen', 'video', 'sparkles', 'camera', 'target', 'book', 'chart', 'palette', 'tool'];
const ALLOWED_EXTS = new Set([
  'pdf', 'doc', 'docx', 'odt', 'rtf', 'txt', 'md', 'csv', 'json',
  'xls', 'xlsx', 'ppt', 'pptx', 'epub',
  'zip', 'rar', '7z', 'tar', 'gz',
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'mp3', 'wav', 'mp4', 'mov', 'webm',
  'fig', 'sketch', 'psd', 'ai', 'xd',
]);
const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif']);

/* ------------------------------------------------------------------ */
/* Data store (JSON file, seeded on first run)                         */
/* ------------------------------------------------------------------ */
function ensureDataDir() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  if (fs.existsSync(DB_FILE)) return;

  const seedDb = path.join(SEED_DIR, 'db.seed.json');
  const seedUploads = path.join(SEED_DIR, 'uploads');
  if (!fs.existsSync(seedDb)) {
    throw new Error(`Missing seed database at ${seedDb}`);
  }
  fs.copyFileSync(seedDb, DB_FILE);
  if (fs.existsSync(seedUploads)) {
    for (const file of fs.readdirSync(seedUploads)) {
      const from = path.join(seedUploads, file);
      if (fs.statSync(from).isFile()) fs.copyFileSync(from, path.join(UPLOAD_DIR, file));
    }
  }
  console.log('Initialised a fresh data folder from seed/.');
}

let db;

function normalizeDb() {
  db.settings = db.settings || {};
  db.skills = Array.isArray(db.skills) ? db.skills : [];
  db.resources = Array.isArray(db.resources) ? db.resources : [];
}

/**
 * Load the data folder before the server starts listening.
 * With GitHub sync enabled, the repository is the source of truth: restore
 * data/ from the latest commit first, then fall back to seeding if needed.
 */
async function loadInitialData() {
  let pullSucceeded = false;
  let remoteHasData = false;

  if (gitHubStore) {
    try {
      const pulled = await gitHubStore.pull();
      pullSucceeded = true;
      remoteHasData = Boolean(pulled.hasData);
      if (remoteHasData) {
        console.log(`GitHub sync: loaded ${pulled.files} data file(s) from ${gitHubStore.repo}@${gitHubStore.branch}.`);
      } else {
        console.log(`GitHub sync: no data/ folder in ${gitHubStore.repo}@${gitHubStore.branch} yet.`);
      }
    } catch (err) {
      console.warn(
        `GitHub sync: could not load data from ${gitHubStore.repo}@${gitHubStore.branch} (${err.message}). Continuing with the local data folder.`
      );
    }
  }

  ensureDataDir();

  try {
    db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch (err) {
    console.error(`Could not read ${DB_FILE}: ${err.message}`);
    console.error('Fix the JSON or delete the data/ folder to reset from seed/.');
    process.exit(1);
  }
  normalizeDb();

  // First run against a repository that has no data/ yet: upload the starter data.
  if (gitHubStore && pullSucceeded && !remoteHasData) {
    try {
      await gitHubStore.commit('Initialise site data');
      console.log(`GitHub sync: saved the starter data to ${gitHubStore.repo}@${gitHubStore.branch}.`);
    } catch (err) {
      console.warn(`GitHub sync: could not save the starter data (${err.message}).`);
    }
  }
}

function persist() {
  const tmp = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(db, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

/** Save a data change to GitHub; throws a user-facing 502 if the save fails. */
async function backupToGitHub(message) {
  if (!gitHubStore) return;
  try {
    await gitHubStore.commit(message);
  } catch (err) {
    console.error(`GitHub sync failed (${message}): ${err.message}`);
    const wrapped = new Error(
      'Could not save that change to GitHub, so it was not applied. Please check GITHUB_TOKEN, GITHUB_REPO and GITHUB_BRANCH, then try again.'
    );
    wrapped.status = 502;
    wrapped.expose = true;
    wrapped.cause = err;
    throw wrapped;
  }
}

let countSyncTimer = null;

/** Download counts are low-priority: save them once clicks quiet down. */
function scheduleCountBackup() {
  if (!gitHubStore) return;
  if (countSyncTimer) clearTimeout(countSyncTimer);
  countSyncTimer = setTimeout(() => {
    countSyncTimer = null;
    gitHubStore.commit('Update download counts').catch((err) => {
      console.warn(`GitHub sync (download counts) failed: ${err.message}`);
    });
  }, COUNT_SYNC_DELAY_MS);
  if (typeof countSyncTimer.unref === 'function') countSyncTimer.unref();
}

/** Used on shutdown: save pending download counts before the process exits. */
function flushCountBackup() {
  if (!gitHubStore || !countSyncTimer) return null;
  clearTimeout(countSyncTimer);
  countSyncTimer = null;
  return gitHubStore.commit('Update download counts').catch((err) => {
    console.warn(`GitHub sync (download counts) failed: ${err.message}`);
  });
}

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */
const str = (value, max = 10000) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
const newId = (prefix) => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;

function extOf(name) {
  const match = /\.([A-Za-z0-9]+)$/.exec(String(name || ''));
  return match ? match[1].toLowerCase() : '';
}

/** Busboy decodes multipart filenames as latin1; recover UTF-8 names when needed. */
function fixUploadName(name) {
  const raw = path.basename(String(name || 'file')).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!raw) return 'file';
  if (/[^\u0000-\u00ff]/.test(raw)) return raw; // already proper UTF-8
  try {
    const decoded = Buffer.from(raw, 'latin1').toString('utf8');
    if (!decoded.includes('\ufffd') && /[^\u0000-\u00ff]/.test(decoded)) return decoded;
  } catch {
    /* keep original */
  }
  return raw;
}

function safeUnlink(filePath) {
  if (!filePath) return;
  fs.promises.unlink(filePath).catch(() => {});
}

function publicSettings() {
  const s = db.settings;
  return {
    name: s.name || 'Ron',
    role: s.role || '',
    intro: s.intro || '',
    about: s.about || '',
    currentlyLearning: s.currentlyLearning || '',
    email: s.email || '',
    location: s.location || '',
    portrait: s.portrait || '/assets/ron-portrait-1080.webp',
    updatedAt: s.updatedAt || null,
  };
}

function publicResource(r) {
  return {
    id: r.id,
    title: r.title,
    description: r.description || '',
    category: r.category || 'Guide',
    ext: r.ext || extOf(r.originalName),
    size: Number(r.size) || 0,
    downloads: Number(r.downloads) || 0,
    createdAt: r.createdAt,
  };
}

function publicSkill(s) {
  return {
    id: s.id,
    title: s.title,
    description: s.description || '',
    tags: Array.isArray(s.tags) ? s.tags : [],
    level: s.level || 'Exploring',
    color: s.color || 'sky',
    icon: s.icon || 'sparkles',
    createdAt: s.createdAt,
  };
}

/* ------------------------------------------------------------------ */
/* Studio auth: signed, HttpOnly cookie + in-memory login rate limit   */
/* ------------------------------------------------------------------ */
function sign(value) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('base64url');
}

function sessionVersion() {
  return Number(db.settings.sessionVersion) || 0;
}

function makeSessionToken() {
  const expires = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  const payload = `ron.${expires}.${sessionVersion()}`;
  return `${payload}.${sign(payload)}`;
}

function verifySessionToken(token) {
  if (typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'ron') return false;
  if (Number(parts[2]) !== sessionVersion()) return false;
  const payload = `${parts[0]}.${parts[1]}.${parts[2]}`;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(parts[3]);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return false;
  return Number(parts[1]) > Date.now();
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const piece of header.split(';')) {
    const idx = piece.indexOf('=');
    if (idx < 0) continue;
    const key = piece.slice(0, idx).trim();
    const val = piece.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isAdmin(req) {
  return verifySessionToken(parseCookies(req)[COOKIE_NAME]);
}

function cookieOptions(req) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: req.secure,
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  };
}

function requireAdmin(req, res, next) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Please sign in to Studio first.' });
  next();
}

function passwordMatches(input) {
  const a = crypto.createHash('sha256').update(String(input ?? '')).digest();
  const b = crypto.createHash('sha256').update(ADMIN_PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
}

const loginAttempts = new Map();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 8;

function loginBlocked(key) {
  const entry = loginAttempts.get(key);
  if (!entry) return false;
  if (entry.resetAt < Date.now()) {
    loginAttempts.delete(key);
    return false;
  }
  return entry.count >= LOGIN_MAX_ATTEMPTS;
}

function recordLoginFailure(key) {
  if (loginAttempts.size > 2000) loginAttempts.clear();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt < Date.now()) {
    loginAttempts.set(key, { count: 1, resetAt: Date.now() + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

/* ------------------------------------------------------------------ */
/* App & middleware                                                    */
/* ------------------------------------------------------------------ */
const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; connect-src 'self'; media-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"
  );
  next();
});

app.use(express.json({ limit: '256kb' }));

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */
app.get('/api/site', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    settings: publicSettings(),
    skills: db.skills.map(publicSkill),
    resources: [...db.resources]
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .map(publicResource),
    meta: {
      categories: CATEGORIES,
      maxUploadMb: MAX_UPLOAD_MB,
      allowedExtensions: [...ALLOWED_EXTS],
    },
  });
});

app.get('/api/files/:id/download', (req, res, next) => {
  const resource = db.resources.find((r) => r.id === req.params.id);
  if (!resource) return res.status(404).json({ error: 'That file no longer exists.' });

  const filePath = path.join(UPLOAD_DIR, path.basename(resource.storedName || ''));
  if (!resource.storedName || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'The file is missing from the library storage.' });
  }

  resource.downloads = (Number(resource.downloads) || 0) + 1;
  resource.lastDownloadedAt = new Date().toISOString();
  try {
    persist();
    scheduleCountBackup();
  } catch (err) {
    console.error('Could not persist download count:', err.message);
  }

  res.download(
    filePath,
    resource.originalName || `${resource.title}.${resource.ext}`,
    {
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    },
    (err) => {
      if (err && !res.headersSent) next(err);
    }
  );
});

app.get('/api/media/:name', (req, res) => {
  const name = req.params.name;
  if (!/^avatar-[a-z0-9-]+\.webp$/.test(name)) return res.status(404).end();
  const filePath = path.join(UPLOAD_DIR, name);
  if (!fs.existsSync(filePath)) return res.status(404).end();
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.type('image/webp').sendFile(filePath);
});

/* ------------------------------------------------------------------ */
/* Studio: session                                                     */
/* ------------------------------------------------------------------ */
app.get('/api/admin/session', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ authenticated: isAdmin(req) });
});

app.post('/api/admin/login', (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (loginBlocked(ip)) {
    return res.status(429).json({ error: 'Too many attempts. Please wait 15 minutes and try again.' });
  }
  if (!passwordMatches(req.body && req.body.password)) {
    recordLoginFailure(ip);
    return res.status(401).json({ error: 'That passcode is not right. Please try again.' });
  }
  loginAttempts.delete(ip);
  res.cookie(COOKIE_NAME, makeSessionToken(), cookieOptions(req));
  res.json({ ok: true });
});

app.post('/api/admin/logout', async (req, res) => {
  // Rotate the session version so the signed token stops working everywhere,
  // then clear the cookie on this browser. Keep going even if GitHub is
  // unreachable: the in-memory revocation still takes effect right away.
  if (verifySessionToken(parseCookies(req)[COOKIE_NAME])) {
    db.settings.sessionVersion = sessionVersion() + 1;
    persist();
    try {
      await backupToGitHub('Studio sign-out');
    } catch {
      /* already logged in the backup helper */
    }
  }
  const opts = cookieOptions(req);
  delete opts.maxAge;
  res.clearCookie(COOKIE_NAME, opts);
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Studio: profile settings                                            */
/* ------------------------------------------------------------------ */
const SETTING_LIMITS = {
  name: 40,
  role: 90,
  intro: 420,
  about: 2600,
  currentlyLearning: 130,
  email: 120,
  location: 80,
};

app.put('/api/admin/settings', requireAdmin, async (req, res, next) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const cleaned = {};
  for (const [key, max] of Object.entries(SETTING_LIMITS)) {
    cleaned[key] = body[key] === undefined ? db.settings[key] || '' : str(body[key], max + 1);
    if (cleaned[key].length > max) {
      return res.status(400).json({ error: `“${key}” is too long (max ${max} characters).` });
    }
  }
  if (!cleaned.name) return res.status(400).json({ error: 'Your name cannot be empty.' });
  if (cleaned.email && !isEmail(cleaned.email)) {
    return res.status(400).json({ error: 'Please enter a valid email address (or leave it empty).' });
  }
  const previousSettings = db.settings;
  db.settings = { ...db.settings, ...cleaned, updatedAt: new Date().toISOString() };
  persist();
  try {
    await backupToGitHub(`Update profile for ${next.name}`);
  } catch (err) {
    db.settings = previousSettings;
    persist();
    return next(err);
  }
  res.json({ settings: publicSettings() });
});

/* ------------------------------------------------------------------ */
/* Studio: avatar                                                      */
/* ------------------------------------------------------------------ */
const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AVATAR_MB * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = extOf(fixUploadName(file.originalname));
    if (!file.mimetype.startsWith('image/') || !IMAGE_EXTS.has(ext)) {
      const err = new Error('Please choose a JPG, PNG, WEBP, GIF or AVIF image.');
      err.status = 415;
      return cb(err);
    }
    cb(null, true);
  },
});

app.post('/api/admin/avatar', requireAdmin, avatarUpload.single('photo'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Please choose an image to upload.' });
    const filename = `avatar-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.webp`;
    const target = path.join(UPLOAD_DIR, filename);

    await sharp(req.file.buffer)
      .rotate()
      .resize(1080, 1350, { fit: 'cover', position: 'centre' })
      .modulate({ saturation: 0.96, brightness: 1.01 })
      .webp({ quality: 82, effort: 4 })
      .toFile(target);

    const previous = path.basename(db.settings.portrait || '');
    const previousPath = path.join(UPLOAD_DIR, previous);
    let previousBackup = null;
    if (/^avatar-[a-z0-9-]+\.webp$/.test(previous) && previous !== filename && fs.existsSync(previousPath)) {
      // Keep the old portrait in memory so a failed GitHub save can be rolled back.
      previousBackup = fs.readFileSync(previousPath);
      fs.unlinkSync(previousPath);
    }

    const previousSettings = { ...db.settings };
    db.settings.portrait = `/api/media/${filename}`;
    db.settings.updatedAt = new Date().toISOString();
    persist();
    try {
      await backupToGitHub('Update profile portrait');
    } catch (err) {
      db.settings = previousSettings;
      persist();
      safeUnlink(target);
      if (previousBackup) {
        try {
          fs.writeFileSync(previousPath, previousBackup);
        } catch {
          /* ignore */
        }
      }
      return next(err);
    }
    res.json({ settings: publicSettings() });
  } catch (err) {
    if (err && /input|unsupported|corrupt|invalid/i.test(`${err.code || ''} ${err.message || ''}`)) {
      return res.status(415).json({ error: 'That image could not be processed. Try a JPG or PNG.' });
    }
    next(err);
  }
});

/* ------------------------------------------------------------------ */
/* Studio: skills                                                      */
/* ------------------------------------------------------------------ */
function normalizeSkill(body, base = {}) {
  const out = {
    title: body.title === undefined ? base.title || '' : str(body.title, 90),
    description: body.description === undefined ? base.description || '' : str(body.description, 700),
    level: body.level === undefined ? base.level || 'Exploring' : str(body.level, 20),
    color: body.color === undefined ? base.color || 'sky' : str(body.color, 20),
    icon: body.icon === undefined ? base.icon || 'sparkles' : str(body.icon, 20),
  };

  if (body.tags !== undefined) {
    const raw = Array.isArray(body.tags) ? body.tags : String(body.tags || '').split(',');
    const seen = new Set();
    out.tags = [];
    for (const item of raw) {
      const tag = str(item, 28).replace(/\s+/g, ' ');
      if (!tag) continue;
      const key = tag.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.tags.push(tag);
      if (out.tags.length >= 8) break;
    }
  } else {
    out.tags = Array.isArray(base.tags) ? base.tags : [];
  }

  if (!out.title) return { error: 'Give the skill a title.' };
  if (out.title.length > 80) return { error: 'Skill titles can be up to 80 characters.' };
  if (out.description.length > 600) return { error: 'Descriptions can be up to 600 characters.' };
  if (!LEVELS.includes(out.level)) return { error: 'Please pick a valid level.' };
  if (!COLORS.includes(out.color)) return { error: 'Please pick a valid colour.' };
  if (!ICONS.includes(out.icon)) return { error: 'Please pick a valid icon.' };
  return { value: out };
}

app.post('/api/admin/skills', requireAdmin, async (req, res, next) => {
  const result = normalizeSkill(req.body || {});
  if (result.error) return res.status(400).json({ error: result.error });
  const skill = {
    id: newId('skl'),
    ...result.value,
    createdAt: new Date().toISOString(),
  };
  db.skills.push(skill);
  persist();
  try {
    await backupToGitHub(`Add skill: ${skill.title}`);
  } catch (err) {
    db.skills.pop();
    persist();
    return next(err);
  }
  res.status(201).json({ skill: publicSkill(skill) });
});

app.put('/api/admin/skills/:id', requireAdmin, async (req, res, next) => {
  const skill = db.skills.find((s) => s.id === req.params.id);
  if (!skill) return res.status(404).json({ error: 'That skill could not be found.' });
  const result = normalizeSkill(req.body || {}, skill);
  if (result.error) return res.status(400).json({ error: result.error });
  const before = JSON.parse(JSON.stringify(skill));
  Object.assign(skill, result.value, { updatedAt: new Date().toISOString() });
  persist();
  try {
    await backupToGitHub(`Update skill: ${skill.title}`);
  } catch (err) {
    for (const key of Object.keys(skill)) delete skill[key];
    Object.assign(skill, before);
    persist();
    return next(err);
  }
  res.json({ skill: publicSkill(skill) });
});

app.delete('/api/admin/skills/:id', requireAdmin, async (req, res, next) => {
  const idx = db.skills.findIndex((s) => s.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'That skill could not be found.' });
  const [removed] = db.skills.splice(idx, 1);
  persist();
  try {
    await backupToGitHub(`Remove skill: ${removed.title}`);
  } catch (err) {
    db.skills.splice(idx, 0, removed);
    persist();
    return next(err);
  }
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Studio: resources (files)                                           */
/* ------------------------------------------------------------------ */
function resourceFileFilter(req, file, cb) {
  const ext = extOf(fixUploadName(file.originalname));
  if (!ALLOWED_EXTS.has(ext)) {
    const err = new Error(
      ext
        ? `.${ext} files are not supported. Try a document, PDF, image, archive, deck, sheet, audio or video file.`
        : 'Files without an extension are not supported.'
    );
    err.status = 415;
    return cb(err);
  }
  cb(null, true);
}

const resourceUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => {
      const ext = extOf(fixUploadName(file.originalname));
      cb(null, `${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${ext}`);
    },
  }),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 12, fieldSize: 8192 },
  fileFilter: resourceFileFilter,
});

function normalizeResourceMeta(body, base = {}) {
  const out = {
    title: body.title === undefined ? base.title || '' : str(body.title, 120),
    description: body.description === undefined ? base.description || '' : str(body.description, 700),
    category: body.category === undefined ? base.category || 'Guide' : str(body.category, 30),
  };
  if (!out.title) return { error: 'Give your file a title.' };
  if (out.title.length > 110) return { error: 'Titles can be up to 110 characters.' };
  if (out.description.length > 600) return { error: 'Descriptions can be up to 600 characters.' };
  if (!CATEGORIES.includes(out.category)) return { error: 'Please pick a valid category.' };
  return { value: out };
}

app.post('/api/admin/resources', requireAdmin, resourceUpload.single('file'), async (req, res, next) => {
  const uploadedPath = req.file && req.file.path;
  const fail = (status, error) => {
    safeUnlink(uploadedPath);
    return res.status(status).json({ error });
  };

  if (!req.file) return fail(400, 'Please choose a file to upload.');
  const meta = normalizeResourceMeta(req.body || {});
  if (meta.error) return fail(400, meta.error);

  const originalName = fixUploadName(req.file.originalname);
  const resource = {
    id: newId('res'),
    ...meta.value,
    originalName,
    storedName: req.file.filename,
    ext: extOf(req.file.filename),
    size: req.file.size,
    downloads: 0,
    createdAt: new Date().toISOString(),
  };
  db.resources.push(resource);
  persist();
  try {
    await backupToGitHub(`Upload file: ${resource.title}`);
  } catch (err) {
    db.resources.pop();
    persist();
    safeUnlink(uploadedPath);
    return next(err);
  }
  res.status(201).json({ resource: publicResource(resource) });
});

app.patch('/api/admin/resources/:id', requireAdmin, async (req, res, next) => {
  const resource = db.resources.find((r) => r.id === req.params.id);
  if (!resource) return res.status(404).json({ error: 'That file could not be found.' });
  const result = normalizeResourceMeta(req.body || {}, resource);
  if (result.error) return res.status(400).json({ error: result.error });
  const before = JSON.parse(JSON.stringify(resource));
  Object.assign(resource, result.value, { updatedAt: new Date().toISOString() });
  persist();
  try {
    await backupToGitHub(`Update file details: ${resource.title}`);
  } catch (err) {
    for (const key of Object.keys(resource)) delete resource[key];
    Object.assign(resource, before);
    persist();
    return next(err);
  }
  res.json({ resource: publicResource(resource) });
});

app.delete('/api/admin/resources/:id', requireAdmin, async (req, res, next) => {
  const idx = db.resources.findIndex((r) => r.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'That file could not be found.' });
  const [removed] = db.resources.splice(idx, 1);
  persist();

  // Move the binary out of the way (a *.tmp name is ignored by GitHub snapshots)
  // so the commit removes it from the repo too. Restore it if the save fails.
  let target = '';
  let pending = '';
  if (removed.storedName) {
    const candidate = path.join(UPLOAD_DIR, path.basename(removed.storedName));
    // Only ever touch files inside the uploads folder.
    if (candidate.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(candidate)) {
      target = candidate;
      pending = `${candidate}.${process.pid}.tmp`;
      fs.renameSync(target, pending);
    }
  }

  try {
    await backupToGitHub(`Delete file: ${removed.title}`);
  } catch (err) {
    db.resources.splice(idx, 0, removed);
    persist();
    if (pending && fs.existsSync(pending)) {
      try {
        fs.renameSync(pending, target);
      } catch {
        /* ignore */
      }
    }
    return next(err);
  }
  if (pending) safeUnlink(pending);
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* API 404, static site, error handling                                */
/* ------------------------------------------------------------------ */
app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found.' }));

app.get('/studio', (req, res) => res.redirect('/#studio'));

app.use(
  express.static(PUBLIC_DIR, {
    index: 'index.html',
    etag: true,
    setHeaders(res, filePath) {
      if (/\.(woff2|webp|png|jpe?g|svg|ico)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=604800');
      } else {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  })
);

// Express error handler (multer, JSON parser, oversized files, etc.)
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (res.headersSent) return;

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      const mb =
        req.path === '/api/admin/avatar' || req.path.endsWith('/avatar') ? MAX_AVATAR_MB : MAX_UPLOAD_MB;
      return res.status(413).json({ error: `That file is too large. The limit is ${mb} MB.` });
    }
    return res.status(400).json({ error: 'That upload did not work. Please check the file and try again.' });
  }

  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'The request body was not valid JSON.' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'That request was too large.' });
  }

  const status = Number(err && err.status) || 500;
  if (err && err.expose && status >= 400 && status < 600) {
    if (err.cause) console.error(`Request failed: ${err.cause.message || err.cause}`);
    return res.status(status).json({ error: err.message });
  }
  if (status >= 500) {
    console.error(err);
    return res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
  }
  res.status(status).json({ error: (err && err.message) || 'Request failed.' });
});

/* ------------------------------------------------------------------ */
/* Start                                                               */
/* ------------------------------------------------------------------ */
let server = null;

async function main() {
  await loadInitialData();

  server = app.listen(PORT, HOST, () => {
    console.log('');
    console.log('  RON — personal site & free library');
    console.log(`  Local:    http://localhost:${PORT}`);
    const lan = [];
    for (const list of Object.values(os.networkInterfaces())) {
      for (const item of list || []) {
        if (item.family === 'IPv4' && !item.internal) lan.push(`http://${item.address}:${PORT}`);
      }
    }
    if (lan.length) console.log(`  Network:  ${lan.join('  ')}`);
    console.log(`  Studio:   http://localhost:${PORT}/#studio`);
    console.log(`  Data:     ${DATA_DIR}`);
    console.log(
      gitHubStore
        ? `  GitHub:   data saved to ${gitHubStore.repo}@${gitHubStore.branch}`
        : '  GitHub:   sync off (local data folder only)'
    );
    if (USING_DEFAULT_PASSWORD) {
      console.log('  Studio passcode: "ron-studio" (default). Set ADMIN_PASSWORD in .env before sharing publicly!');
    } else {
      console.log('  Studio passcode: set via ADMIN_PASSWORD.');
    }
    console.log('');
  });
}

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  const finish = () => process.exit(0);
  const timeout = setTimeout(finish, 5000);
  if (typeof timeout.unref === 'function') timeout.unref();

  const closeServer = () => {
    if (!server) return finish();
    server.close(finish);
    if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
  };

  const flush = flushCountBackup();
  if (flush) flush.then(() => setTimeout(closeServer, 30));
  else closeServer();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
