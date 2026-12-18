'use strict';

/**
 * GitHub-backed storage for Ron's data folder.
 *
 * When the site runs on a host with an ephemeral disk (such as Render's free
 * plan), anything written to `data/` disappears when the service sleeps,
 * restarts or redeploys. This small store keeps `data/db.json` and
 * `data/uploads/*` inside the GitHub repository instead:
 *
 *   • pull()   — on boot, restore the data folder from the latest commit
 *   • commit() — after every Studio change, save a snapshot as one commit
 *
 * It only uses the Git Data API (blobs → trees → commit → update ref), so a
 * snapshot is atomic and removed files disappear from the repo as well.
 * Data commits carry the `[skip render]` phrase so Render does not redeploy
 * the site every time Ron edits something in Studio.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const API_VERSION = '2022-11-28';
const SKIP_RENDER = '[skip render]';
const REQUEST_TIMEOUT_MS = 30000;

function encodeRepo(repo) {
  return String(repo)
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
}

function encodeBranch(branch) {
  return String(branch)
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
}

function createGitHubStore(options = {}) {
  const {
    dataDir,
    repo,
    branch = 'main',
    token,
    apiBase = 'https://api.github.com',
  } = options;

  if (!dataDir) throw new Error('createGitHubStore needs a dataDir');
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(String(repo || ''))) {
    throw new Error('GITHUB_REPO must look like "owner/repository".');
  }
  if (!token) throw new Error('createGitHubStore needs a token');

  const uploadsDir = path.join(dataDir, 'uploads');
  const dbFile = path.join(dataDir, 'db.json');
  const apiRoot = String(apiBase).replace(/\/+$/, '');
  const repoPath = `/repos/${encodeRepo(repo)}`;
  const branchPath = encodeBranch(branch);

  // Serialise commits so two fast Studio actions can't race each other.
  let queue = Promise.resolve();
  // Content hash -> GitHub blob sha, so unchanged uploads are not re-sent.
  const blobCache = new Map();

  async function request(method, apiPath, { body, accept, raw = false } = {}) {
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: accept || 'application/vnd.github+json',
      'X-GitHub-Api-Version': API_VERSION,
      'User-Agent': 'ron-site-github-sync',
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    let res;
    try {
      res = await fetch(`${apiRoot}${apiPath}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      const wrapped = new Error(`GitHub request failed (${err.message})`);
      wrapped.code = 'GITHUB_NETWORK';
      throw wrapped;
    }

    if (!res.ok) {
      let detail = '';
      try {
        const data = await res.json();
        if (data && typeof data.message === 'string') detail = data.message;
      } catch {
        /* not JSON */
      }
      const safePath = apiPath.split('?')[0].replace(/\/git\/(blobs|trees|commits)\/[a-f0-9]+/i, '/git/$1/:sha');
      const err = new Error(`GitHub ${method} ${safePath} → ${res.status}${detail ? ` (${detail})` : ''}`);
      err.status = res.status;
      throw err;
    }

    if (raw) return Buffer.from(await res.arrayBuffer());
    if (res.status === 204) return null;
    return res.json();
  }

  async function getHead() {
    const ref = await request('GET', `${repoPath}/git/ref/heads/${branchPath}`);
    const commitSha = ref && ref.object && ref.object.sha;
    if (!commitSha) throw new Error('GitHub returned an unexpected branch reference.');
    const commit = await request('GET', `${repoPath}/git/commits/${commitSha}`);
    const treeSha = commit && commit.tree && commit.tree.sha;
    if (!treeSha) throw new Error('GitHub returned an unexpected commit.');
    return { commitSha, treeSha };
  }

  async function listEntries(rootTreeSha) {
    const recursive = await request('GET', `${repoPath}/git/trees/${rootTreeSha}?recursive=1`);
    let entries = Array.isArray(recursive.tree) ? recursive.tree : [];
    const hasDb = entries.some((e) => e.path === 'data/db.json' && e.type === 'blob');
    if (!hasDb && recursive.truncated) {
      // Very large repositories truncate recursive listings — look inside data/ directly.
      const root = await request('GET', `${repoPath}/git/trees/${rootTreeSha}`);
      const dataEntry = (root.tree || []).find((e) => e.path === 'data' && e.type === 'tree');
      if (!dataEntry) return entries;
      const dataTree = await request('GET', `${repoPath}/git/trees/${dataEntry.sha}?recursive=1`);
      entries = entries.filter((e) => !String(e.path).startsWith('data/'));
      for (const item of dataTree.tree || []) entries.push({ ...item, path: `data/${item.path}` });
    }
    return entries;
  }

  /**
   * Restore data/ from the latest commit on the branch.
   * Returns { hasData: false } when the repository has no data/db.json yet.
   * Local files are only touched after the remote data has been downloaded
   * and validated, so a network error can never wipe a working folder.
   */
  async function pull() {
    const head = await getHead();
    const entries = await listEntries(head.treeSha);
    const dbEntry = entries.find((e) => e.path === 'data/db.json' && e.type === 'blob');
    if (!dbEntry) return { hasData: false, commitSha: head.commitSha, files: 0 };

    const uploadEntries = entries.filter(
      (e) => e.type === 'blob' && /^data\/uploads\/[^/]+$/.test(String(e.path || ''))
    );

    const dbBuffer = await request('GET', `${repoPath}/git/blobs/${dbEntry.sha}`, { raw: true });
    JSON.parse(dbBuffer.toString('utf8')); // must be valid JSON before we replace anything

    const uploads = [];
    for (const entry of uploadEntries) {
      const name = path.posix.basename(entry.path);
      if (!name || name.startsWith('.')) continue;
      const buffer = await request('GET', `${repoPath}/git/blobs/${entry.sha}`, { raw: true });
      uploads.push({ name, buffer });
    }

    fs.mkdirSync(uploadsDir, { recursive: true });
    const remoteNames = new Set(uploads.map((u) => u.name));
    for (const name of fs.readdirSync(uploadsDir)) {
      const full = path.join(uploadsDir, name);
      if (!remoteNames.has(name) && fs.statSync(full).isFile()) {
        try {
          fs.unlinkSync(full);
        } catch {
          /* ignore */
        }
      }
    }
    for (const { name, buffer } of uploads) {
      fs.writeFileSync(path.join(uploadsDir, name), buffer);
    }
    const tmp = `${dbFile}.${process.pid}.pull.tmp`;
    fs.writeFileSync(tmp, dbBuffer);
    fs.renameSync(tmp, dbFile);

    return {
      hasData: true,
      commitSha: head.commitSha,
      files: uploads.length + 1,
    };
  }

  function snapshotFiles() {
    if (!fs.existsSync(dbFile)) throw new Error('Local data/db.json is missing.');
    const files = [{ path: 'db.json', buffer: fs.readFileSync(dbFile) }];
    if (fs.existsSync(uploadsDir)) {
      for (const name of fs.readdirSync(uploadsDir).sort()) {
        if (name.startsWith('.') || name.endsWith('.tmp')) continue;
        const full = path.join(uploadsDir, name);
        if (fs.statSync(full).isFile()) {
          files.push({ path: `uploads/${name}`, buffer: fs.readFileSync(full) });
        }
      }
    }
    return files;
  }

  async function createBlobs(files) {
    const shas = [];
    for (const file of files) {
      const hash = crypto.createHash('sha256').update(file.buffer).digest('hex');
      let sha = blobCache.get(hash);
      if (!sha) {
        const blob = await request('POST', `${repoPath}/git/blobs`, {
          body: { content: file.buffer.toString('base64'), encoding: 'base64' },
        });
        sha = blob.sha;
        blobCache.set(hash, sha);
      }
      shas.push(sha);
    }
    return shas;
  }

  async function commitSnapshot(files, message) {
    const cleanMessage = String(message || 'Update site data').replace(/\s+/g, ' ').trim().slice(0, 200);
    const fullMessage = `${cleanMessage} ${SKIP_RENDER}`;

    // Two outer passes: the second one refreshes blobs if GitHub no longer has
    // a cached (unreferenced) blob, which would make tree creation fail 422.
    for (let outer = 0; outer < 2; outer += 1) {
      if (outer > 0) blobCache.clear();
      const blobShas = await createBlobs(files);
      let refreshBlobs = false;

      for (let attempt = 0; attempt < 3; attempt += 1) {
        const head = await getHead();
        let dataTree;
        let rootTree;
        try {
          dataTree = await request('POST', `${repoPath}/git/trees`, {
            body: {
              tree: files.map((file, index) => ({
                path: file.path,
                mode: '100644',
                type: 'blob',
                sha: blobShas[index],
              })),
            },
          });
          rootTree = await request('POST', `${repoPath}/git/trees`, {
            body: {
              base_tree: head.treeSha,
              tree: [{ path: 'data', mode: '040000', type: 'tree', sha: dataTree.sha }],
            },
          });
        } catch (err) {
          if ((err.status === 422 || err.status === 404) && outer === 0) {
            refreshBlobs = true;
            break;
          }
          throw err;
        }

        if (rootTree.sha === head.treeSha) {
          return { changed: false, commitSha: head.commitSha, files: files.length };
        }

        let newCommit;
        try {
          newCommit = await request('POST', `${repoPath}/git/commits`, {
            body: { message: fullMessage, tree: rootTree.sha, parents: [head.commitSha] },
          });
        } catch (err) {
          if ((err.status === 422 || err.status === 404) && outer === 0) {
            refreshBlobs = true;
            break;
          }
          throw err;
        }

        try {
          await request('PATCH', `${repoPath}/git/refs/heads/${branchPath}`, {
            body: { sha: newCommit.sha, force: false },
          });
          return { changed: true, commitSha: newCommit.sha, files: files.length };
        } catch (err) {
          // 422 = the branch moved while we were building the commit; rebuild on the new head.
          if ((err.status === 422 || err.status === 409) && attempt < 2) continue;
          throw err;
        }
      }

      if (!refreshBlobs) break;
    }

    throw new Error('GitHub sync could not update the branch (it kept changing). Please try again.');
  }

  /**
   * Save the current data folder as one commit.
   * The snapshot is taken immediately, and commits run one at a time.
   * Resolves to { changed, commitSha, files }.
   */
  function commit(message) {
    const files = snapshotFiles();
    const job = queue.then(() => commitSnapshot(files, message));
    queue = job.then(
      () => undefined,
      () => undefined
    );
    return job;
  }

  return { repo, branch, pull, commit };
}

module.exports = { createGitHubStore, SKIP_RENDER };
