'use strict';

/**
 * Reset the live data folder back to the seeded starter content.
 *
 *   npm run reset:data
 *
 * This deletes data/db.json and everything in data/uploads, then copies a
 * fresh database and the starter files from seed/. Your .env is untouched.
 * Stop the server before running this, or restart it afterwards.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SEED_DIR = path.join(ROOT, 'seed');
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

const seedDb = path.join(SEED_DIR, 'db.seed.json');
const seedUploads = path.join(SEED_DIR, 'uploads');

if (!fs.existsSync(seedDb)) {
  console.error(`Cannot reset: seed database not found at ${seedDb}`);
  process.exit(1);
}

console.log('');
console.log('  Resetting Ron’s data folder');
console.log(`  Data: ${DATA_DIR}`);
console.log('');

fs.rmSync(DATA_DIR, { recursive: true, force: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.copyFileSync(seedDb, path.join(DATA_DIR, 'db.json'));

if (fs.existsSync(seedUploads)) {
  for (const file of fs.readdirSync(seedUploads)) {
    const from = path.join(seedUploads, file);
    if (fs.statSync(from).isFile()) fs.copyFileSync(from, path.join(UPLOAD_DIR, file));
  }
}

console.log('  Done. The starter profile, skills and files are back.');
console.log('  Start the site again with: npm start');
console.log('');
