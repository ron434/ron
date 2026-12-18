# Ron — I learn. I make. I share.

A small personal website for Ron: a place to keep track of the skills he has
learned and share useful files that anyone can download for free. No sign-up,
no paywall, no build step for the front end.

- Warm, editorial design with a palette taken from Ron's portrait
- Public skills section + searchable, filterable file library
- A passcode-protected **Studio** for adding skills, uploading files,
  editing profile text and changing the portrait
- Zero-build front end (plain HTML/CSS/JS) and a small Express server
- Everything stored locally in plain files, easy to back up or move

---

## Quick start

Requirements: **Node.js 20.12 or newer** (built and tested on Node 26; use Node 22 on a host).

### Windows, easiest way

Double-click **`start.bat`**. On the first run it installs dependencies, then
starts the site and opens `http://localhost:3000` in your browser.

### Any terminal

```bash
npm install
npm start
```

Then open:

- Site — <http://localhost:3000>
- Studio — <http://localhost:3000/#studio>

The terminal prints a **Network** address too, so phones and other computers on
the same Wi-Fi can open the site.

To stop the server, press `Ctrl+C` in the terminal window.

### Studio passcode

The default passcode is **`ron-studio`**.

Before sharing the site beyond your own computer, copy `.env.example` to
`.env` and change `ADMIN_PASSWORD` (and ideally `SESSION_SECRET`) to your own
long random values. Restart the server after changing `.env`.

---

## Editing content

Everything visitors see can be changed from **Studio** — click the small
“Studio” button in the header, in the footer, or open `/#studio`.

| What | Where in Studio |
| --- | --- |
| Name, tagline, hero intro | Edit profile |
| About paragraphs, “Currently learning”, location | Edit profile |
| Contact email | Edit profile → Contact email |
| Portrait photo | Edit profile → Change photo |
| Skills (title, description, level, tags, colour, icon) | Add skill / Edit on a card |
| Files (upload, title, description, category, delete) | Upload file / Edit on a card |

Notes:

- **Paragraphs in About** are separated by a blank line.
- **Skills** are free-form; level is one of *Exploring*, *Practicing* or
  *Confident*. Each skill gets a colour and icon for its card.
- **Uploads** accept documents, PDFs, images, archives, decks, sheets, audio
  and video. Executable and web-page file types are blocked. The default size
  limit is 50 MB per file (`MAX_UPLOAD_MB` in `.env`).
- **Downloads** are public and counted. Deleting a file from Studio also
  removes the stored file from disk.
- Everything is public the moment you publish it — there is no draft mode.

### Starter content to replace

The site ships with example content so it looks finished on day one. Replace
these with Ron's real details:

- the six starter skills (Web Development, Visual Design, Video Editing,
  AI Tools, Content Creation, Productivity)
- the four starter PDFs in the library
- the contact email `hello@ron.studio`
- the tagline, location and “currently learning” line
- the portrait (already uses the supplied photo; change it in Edit profile)

---

## How it is built

```
ron-site/
├─ server.js               Express server: public API, Studio API, downloads
├─ lib/
│  └─ github-store.js      optional GitHub-backed saving for data/ on free hosts
├─ package.json
├─ start.bat               Windows double-click launcher
├─ .env.example            copy to .env and edit
├─ seed/
│  ├─ db.seed.json         starter profile, skills and file records
│  └─ uploads/             starter PDFs
├─ data/                   live content (tracked in the repo)
│  ├─ db.json              the live database
│  └─ uploads/             the live files + portrait
├─ public/
│  ├─ index.html           the whole page (semantic, accessible)
│  ├─ styles.css           design system, layout, responsive rules
│  ├─ app.js               data loading, library, Studio, modals, toasts
│  ├─ favicon.svg
│  └─ assets/              portrait sizes, social cover, self-hosted fonts
└─ scripts/
   ├─ fetch-fonts.js       re-download the self-hosted fonts
   ├─ optimize-images.js   rebuild portrait sizes + OG cover from a source photo
   ├─ generate-resources.js rebuild the starter PDFs and seed database
   └─ reset-data.js        wipe data/ and restore the starter content
```

### Data & backups

The site keeps everything in `data/`:

- `data/db.json` — profile, skills, file records, download counts
- `data/uploads/` — uploaded files and the portrait

`data/` is deliberately **not** ignored by Git: it ships with the repository
so the live content is versioned and so a free host can restore it from
GitHub. To back up, copy the folder or clone the repo. To move the site, copy
the project plus `data/` and run `npm install && npm start` on the new machine.

When you deploy with GitHub sync switched on (see below), edits made in the
online Studio are committed straight to the repo. If you also run the site
locally, pull the latest changes before editing locally so the two copies
don't drift apart.

To start over with the starter content:

```bash
npm run reset:data
```

This deletes the live data folder — stop the server first, and back up
anything you want to keep.

### Useful commands

```bash
npm start          # run the site
npm run dev        # run with auto-restart on file changes
npm run reset:data # restore starter content (destructive)
npm run build:assets # rebuild fonts, portrait sizes, starter PDFs
```

`build:assets` expects the original portrait at
`C:\Users\proba\Downloads\IMG_20261214_154402.jpg` unless you pass another
path to `scripts/optimize-images.js`.

---

## Publishing it on the internet (GitHub + Render, free)

Ron is a real Node.js app, so **GitHub Pages cannot host it** — Pages only
serves static files and can't run Studio, uploads or download counts. GitHub
still does the heavy lifting: it stores the code *and* the live content, and
a free host runs the app from your GitHub repo.

The free recipe that keeps everything working:

- **GitHub** — stores the project and the `data/` folder (profile, skills,
  uploaded files, portrait), including every change made in Studio.
- **Render free web service** — runs `server.js` from the repo at
  `https://your-service.onrender.com` with HTTPS. No credit card needed.
- **GitHub sync** (built in, `lib/github-store.js`) — on startup the server
  loads `data/` from the repo, and every Studio change is saved back to the
  repo as a commit. This is what makes Render's free plan safe: its disk is
  wiped whenever the service sleeps (after 15 idle minutes) or redeploys, but
  nothing is lost because the content lives in GitHub.

### Step 1 — Put the project on GitHub

Easiest with **GitHub Desktop** (no command line needed):

1. Install GitHub Desktop and sign in with your GitHub account.
2. **File → Add local repository…**, choose the `ron-site` folder.
3. It offers to create a repository — accept. Keep the name `ron-site`.
4. Write a summary like `Initial site` and click **Commit to main**.
5. Click **Publish repository**. Tick *Keep this code private* if you prefer
   (Render can deploy private repos; the public website is still public).

`node_modules/` and `.env` are ignored automatically; `data/` is included on
purpose. If you use Git from a terminal instead, the equivalent is
`git init -b main`, `git add .`, `git commit -m "Initial site"`, then push to
a new empty repository on GitHub.

### Step 2 — Create a GitHub token for saving Studio changes

1. On GitHub, click your avatar → **Settings → Developer settings →
   Personal access tokens → Fine-grained tokens → Generate new token**.
2. Token name: `ron-site-sync`. Expiration: your choice (pick "No expiration"
   or set a reminder to renew it).
3. Repository access: **Only select repositories → `ron-site`**.
4. Permissions → Repository permissions → **Contents: Read and write**
   (Metadata read-only comes automatically).
5. **Generate token** and copy the `github_pat_…` value — it is shown once.

### Step 3 — Create the free Render web service

1. Sign up at [render.com](https://dashboard.render.com/register) (GitHub
   sign-in works; no card required).
2. **New → Web Service** and connect the `ron-site` repository.
3. Settings:
   - Language/Runtime: **Node**
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance type: **Free**
4. Under **Environment Variables**, add:

   | Key | Value |
   | --- | --- |
   | `NODE_VERSION` | `22` |
   | `ADMIN_PASSWORD` | your own Studio passcode (not `ron-studio`) |
   | `SESSION_SECRET` | a long random string |
   | `GITHUB_TOKEN` | the `github_pat_…` token from Step 2 |
   | `GITHUB_REPO` | `your-github-username/ron-site` |
   | `GITHUB_BRANCH` | `main` (only if you named the branch differently) |
   | `MAX_UPLOAD_MB` | optional — `20` to `25` is comfortable on the free 512 MB instance |
   | `TRUST_PROXY` | `1` (Render sits behind its own proxy; keeps the login rate limit per visitor) |

5. Click **Create Web Service**. The first deploy takes a minute or two;
   your site is then live at `https://<service-name>.onrender.com`.

Open the site, click **Studio**, sign in with `ADMIN_PASSWORD`, and make a
test edit. It should save normally; you'll see a new commit in GitHub such as
`Update profile for Ron [skip render]`.

### How the free setup behaves

- **Idle sleep:** after 15 minutes without visitors, Render puts the free
  service to sleep. The next visit takes roughly a minute to wake it, then
  pages load normally. The content comes back from GitHub exactly as saved.
- **Every Studio change is a commit.** Data commits end with `[skip render]`
  so Render doesn't restart the site after each edit. Uploaded files, the
  portrait and profile text all live in the repo's `data/` folder.
- **Uploads and GitHub limits:** keep the repo small (GitHub recommends under
  1 GB; single uploads max 100 MB, and the app limit is `MAX_UPLOAD_MB`).
  Good for PDFs, notes, images and templates; avoid huge videos.
- **Download counts** are saved in one commit about 90 seconds after the last
  click (or on shutdown), so they survive sleep without a commit per click.
- **If a GitHub save fails** (bad token, network down, repo renamed), Studio
  shows an error and the change is rolled back locally too — nothing looks
  saved when it isn't. Check the `GITHUB_*` variables if this happens.
- **Auto-deploy:** code pushes to `main` deploy automatically. Data commits
  are skipped thanks to `[skip render]`; if you ever turn Auto-Deploy off,
  deploy manually from the Render dashboard after code changes.
- **Want always-on instead?** Render's Starter plan ($7/month) with a
  persistent disk removes the sleep and the dependency on GitHub sync; the
  app works with either setup (leave the `GITHUB_*` variables off and point
  `DATA_DIR` at the disk's mount path).

### Good to know

- The app sets a strict Content-Security-Policy, HttpOnly signed session
  cookies, login rate limiting and safe download headers. Still, treat the
  Studio passcode and the GitHub token like passwords: `GITHUB_TOKEN` grants
  write access to the repo, so keep it only in Render's environment settings.
- The site is also reachable from other devices on your Wi-Fi while `npm start`
  is running locally (the Network address printed at startup).
- Custom domain: Render's free plan allows adding your own domain with free
  HTTPS in the service's **Settings → Custom Domains**.

---

## Accessibility & behaviour notes

- Keyboard friendly: skip link, focus-trapped modals, Escape to close,
  visible focus rings, semantic landmarks.
- Respects `prefers-reduced-motion`.
- Images are responsive WebP with width/height set; fonts are self-hosted
  (no third-party requests, no tracking, no cookies for visitors).
- Works without JavaScript for reading the static parts of the page, though
  the skills grid and library need JavaScript to load.
