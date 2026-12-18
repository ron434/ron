/**
 * Generates the four starter resources that ship with the library and writes
 * the seed database (seed/db.seed.json). These are real, useful one-to-three
 * page PDFs designed in the same palette as the site.
 */
const fs = require('node:fs');
const path = require('node:path');
const PDFDocument = require('pdfkit');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'seed', 'uploads');
fs.mkdirSync(OUT_DIR, { recursive: true });

const W = 595.28;
const H = 841.89;
const M = 48;
const CW = W - M * 2;

const C = {
  paper: '#F4F0E7',
  card: '#FBF8F2',
  ink: '#16211C',
  muted: '#566157',
  faint: '#8D9188',
  line: '#D3CCBD',
  clay: '#C7744F',
  claySoft: '#F1D9CB',
  sky: '#5C90BE',
  skySoft: '#D7E4EF',
  moss: '#55633C',
  mossSoft: '#DDE1CD',
  sand: '#C4A578',
  sandSoft: '#EADFCB',
  code: '#EAE4D8',
};

function newDoc(title, author = 'Ron') {
  return new PDFDocument({
    size: 'A4',
    margin: 0,
    autoFirstPage: false,
    info: { Title: title, Author: author, Creator: 'Ron — ron.studio' },
  });
}

function page(doc) {
  doc.addPage({ size: 'A4', margin: 0 });
  doc.rect(0, 0, W, H).fill(C.paper);
}

function chrome(doc, no, label = 'FREE RESOURCE') {
  doc.font('Helvetica-Bold').fontSize(8).fillColor(C.ink).text(`RON  ·  ${label}`, M, 34, {
    characterSpacing: 1.6,
    lineBreak: false,
  });
  doc.font('Helvetica').fontSize(8).fillColor(C.muted).text(`NO. ${no}`, M, 34, {
    width: CW,
    align: 'right',
    characterSpacing: 1.2,
    lineBreak: false,
  });
  doc.moveTo(M, 52).lineTo(W - M, 52).lineWidth(0.8).strokeColor(C.line).stroke();
}

function footer(doc, pageNo, total = 1) {
  doc.moveTo(M, H - 52).lineTo(W - M, H - 52).lineWidth(0.8).strokeColor(C.line).stroke();
  doc.font('Helvetica').fontSize(8).fillColor(C.muted).text('ron  ·  learn, make, share', M, H - 40, {
    lineBreak: false,
  });
  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor(C.muted)
    .text(`${String(pageNo).padStart(2, '0')} / ${String(total).padStart(2, '0')}`, M, H - 40, {
      width: CW,
      align: 'right',
      lineBreak: false,
    });
}

function label(doc, text, x, y, color = C.muted) {
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(color).text(text.toUpperCase(), x, y, {
    characterSpacing: 1.5,
    lineBreak: false,
  });
}

function heading(doc, text, x, y, size = 20, color = C.ink) {
  doc.font('Times-Roman').fontSize(size).fillColor(color).text(text, x, y, { lineBreak: false });
}

function codeBox(doc, code, x, y, w, { size = 8.6, pad = 14, bg = C.code, color = C.ink } = {}) {
  const opts = { lineGap: 2.6 };
  doc.font('Courier').fontSize(size);
  const textH = doc.heightOfString(code, { width: w - pad * 2, lineGap: 2.6 });
  const h = textH + pad * 2;
  doc.roundedRect(x, y, w, h, 9).fill(bg);
  doc.font('Courier').fontSize(size).fillColor(color).text(code, x + pad, y + pad, {
    width: w - pad * 2,
    lineGap: 2.6,
  });
  return h;
}

function writePdf(filename, build) {
  return new Promise((resolve, reject) => {
    const doc = newDoc(filename);
    const out = path.join(OUT_DIR, filename);
    const stream = fs.createWriteStream(out);
    doc.pipe(stream);
    try {
      build(doc);
      doc.end();
    } catch (err) {
      reject(err);
      return;
    }
    stream.on('finish', () => {
      console.log(`pdf   ${filename} (${Math.round(fs.statSync(out).size / 1024)} KB)`);
      resolve();
    });
    stream.on('error', reject);
  });
}

/* ------------------------------------------------------------------ */
/* 01 — The 5-Minute Daily Planner                                     */
/* ------------------------------------------------------------------ */
function buildPlanner(doc) {
  page(doc);
  doc.circle(W - 40, 36, 128).fill(C.sandSoft);
  doc.circle(W - 150, 196, 12).fill(C.clay);
  chrome(doc, '01');

  doc.font('Helvetica-Bold').fontSize(9).fillColor(C.clay).text('A SMALL DAILY RITUAL', M, 82, {
    characterSpacing: 1.8,
    lineBreak: false,
  });
  doc.font('Times-Roman').fontSize(40).fillColor(C.ink).text('The 5-Minute', M, 102, { lineBreak: false });
  doc.font('Times-Italic').fontSize(40).fillColor(C.ink).text('Daily Planner.', M, 144, { lineBreak: false });
  doc
    .font('Helvetica')
    .fontSize(11)
    .fillColor(C.muted)
    .text('A calm, one-page reset for a clearer day.', M, 198, { lineBreak: false });

  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(C.ink).text('DATE', 452, 112, { lineBreak: false, width: 95, align: 'right' });
  doc.moveTo(452, 136).lineTo(547, 136).lineWidth(0.8).strokeColor(C.line).stroke();

  // 01 — Three things that matter today
  label(doc, '01 — Three things that matter today', M, 242, C.clay);
  doc.font('Times-Italic').fontSize(13).fillColor(C.muted).text('Not everything. Just the three that would make today count.', M, 260, { lineBreak: false });
  const startY = 290;
  for (let i = 0; i < 3; i++) {
    const y = startY + i * 34;
    doc.font('Times-Italic').fontSize(20).fillColor(C.sand).text(`0${i + 1}`, M, y - 8, { lineBreak: false });
    doc.moveTo(M + 44, y + 14).lineTo(W - M, y + 14).lineWidth(0.8).strokeColor(C.line).stroke();
  }

  // 02 — Time blocks
  label(doc, '02 — Time blocks', M, 406, C.clay);
  doc.font('Times-Italic').fontSize(13).fillColor(C.muted).text('Protect a few pockets of focus. Leave room to breathe.', M, 424, { lineBreak: false });
  const blocks = [
    { name: 'MORNING', note: 'Deep focus' },
    { name: 'MIDDAY', note: 'People & admin' },
    { name: 'EVENING', note: 'Slow & personal' },
  ];
  const gap = 12;
  const bw = (CW - gap * 2) / 3;
  blocks.forEach((b, i) => {
    const x = M + i * (bw + gap);
    const y = 452;
    const bh = 112;
    doc.roundedRect(x, y, bw, bh, 10).fill(C.card);
    doc.roundedRect(x, y, bw, bh, 10).lineWidth(0.8).strokeColor(C.line).stroke();
    doc.font('Helvetica-Bold').fontSize(8).fillColor(C.ink).text(b.name, x + 12, y + 12, { characterSpacing: 1.2, lineBreak: false });
    doc.font('Times-Italic').fontSize(9.5).fillColor(C.muted).text(b.note, x + 12, y + 25, { lineBreak: false });
    for (let l = 0; l < 4; l++) {
      const ly = y + 52 + l * 15;
      doc.moveTo(x + 12, ly).lineTo(x + bw - 12, ly).lineWidth(0.6).strokeColor(C.line).stroke();
    }
  });

  // 03 — Before I close the day
  label(doc, '03 — Before I close the day', M, 590, C.clay);
  const prompts = ['One win today', 'One thing I learned', 'One thing for tomorrow'];
  prompts.forEach((p, i) => {
    const y = 622 + i * 30;
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(C.muted).text(p.toUpperCase(), M, y, { characterSpacing: 1.1, lineBreak: false });
    doc.moveTo(M + 150, y + 11).lineTo(W - M, y + 11).lineWidth(0.8).strokeColor(C.line).stroke();
  });

  // Closing band
  doc.roundedRect(M, 728, CW, 40, 20).fill(C.ink);
  doc
    .font('Times-Italic')
    .fontSize(13)
    .fillColor(C.paper)
    .text('“Small steps, repeated, become direction.”', M, 741, { width: CW, align: 'center', lineBreak: false });
  footer(doc, 1, 1);
}

/* ------------------------------------------------------------------ */
/* 02 — HTML & CSS Quick Reference                                     */
/* ------------------------------------------------------------------ */
function buildCheatsheet(doc) {
  /* ---- page 1: HTML ---- */
  page(doc);
  doc.circle(W - 20, 26, 122).fill(C.skySoft);
  doc.circle(W - 60, 184, 11).fill(C.clay);
  chrome(doc, '02');

  doc.font('Helvetica-Bold').fontSize(9).fillColor(C.clay).text('CHEAT SHEET · PART ONE', M, 78, {
    characterSpacing: 1.8,
    lineBreak: false,
  });
  doc.font('Times-Roman').fontSize(38).fillColor(C.ink).text('HTML & CSS', M, 96, { lineBreak: false });
  doc.font('Times-Italic').fontSize(38).fillColor(C.ink).text('Quick Reference', M, 136, { lineBreak: false });
  doc
    .font('Helvetica')
    .fontSize(10.5)
    .fillColor(C.muted)
    .text('The everyday building blocks, kept in one place — for the page you are about to make.', M, 188, {
      width: 420,
      lineGap: 2.5,
    });

  label(doc, '01 — The skeleton', M, 228, C.clay);
  const skeleton = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>My page</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <header>…</header>
  <main>…</main>
  <footer>…</footer>
</body>
</html>`;
  let y = 250;
  y += codeBox(doc, skeleton, M, y, CW, { size: 8.4 }) + 26;

  label(doc, '02 — Tags worth knowing', M, y, C.clay);
  y += 22;
  const tagsLeft = [
    ['<h1> – <h6>', 'Headings, h1 to h6'],
    ['<p>', 'A paragraph of text'],
    ['<a href="…">', 'A link to a page'],
    ['<img src="…" alt="…">', 'Image; always add alt'],
    ['<ul> / <ol> / <li>', 'Bulleted / numbered lists'],
    ['<button>', 'Something clickable'],
  ];
  const tagsRight = [
    ['<input> / <textarea>', 'Text and choice fields'],
    ['<form>', 'A group of fields'],
    ['<header> / <footer>', 'Top / bottom of a page'],
    ['<main>', 'The main content area'],
    ['<section> / <article>', 'A themed piece of a page'],
    ['<strong> / <em>', 'Importance and emphasis'],
  ];
  const colW = (CW - 24) / 2;
  const rowH = 27;
  for (let i = 0; i < 6; i++) {
    for (let c = 0; c < 2; c++) {
      const [tag, desc] = (c === 0 ? tagsLeft : tagsRight)[i];
      const x = M + c * (colW + 24);
      const ry = y + i * rowH;
      doc.roundedRect(x, ry, colW, 22, 6).fill(C.code);
      doc.font('Courier-Bold').fontSize(7.8).fillColor(C.ink).text(tag, x + 7, ry + 7, { lineBreak: false });
      doc.font('Helvetica').fontSize(8.2).fillColor(C.muted).text(desc, x + 122, ry + 7, { width: colW - 128, lineBreak: false, ellipsis: true });
    }
  }
  y += 6 * rowH + 16;

  // Tip band
  doc.roundedRect(M, y, CW, 62, 12).fill(C.ink);
  doc.font('Helvetica-Bold').fontSize(8).fillColor(C.claySoft).text('GOOD HABIT', M + 18, y + 15, { characterSpacing: 1.4, lineBreak: false });
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor(C.paper)
    .text('Write the content and structure first. Add CSS only after the page makes sense without it.', M + 18, y + 31, {
      width: CW - 120,
      lineGap: 1.5,
    });
  doc.font('Times-Italic').fontSize(30).fillColor(C.sand).text('</>', W - M - 76, y + 16, { lineBreak: false });
  footer(doc, 1, 2);

  /* ---- page 2: CSS ---- */
  page(doc);
  doc.circle(W - 30, 40, 128).fill(C.mossSoft);
  doc.circle(W - 60, 184, 11).fill(C.clay);
  chrome(doc, '02');

  doc.font('Helvetica-Bold').fontSize(9).fillColor(C.clay).text('CHEAT SHEET · PART TWO', M, 78, {
    characterSpacing: 1.8,
    lineBreak: false,
  });
  doc.font('Times-Roman').fontSize(38).fillColor(C.ink).text('CSS, minus', M, 96, { lineBreak: false });
  doc.font('Times-Italic').fontSize(38).fillColor(C.ink).text('the noise.', M, 136, { lineBreak: false });
  doc
    .font('Helvetica')
    .fontSize(10.5)
    .fillColor(C.muted)
    .text('Selectors, the box model, Flexbox, Grid and a responsive default — enough to build almost anything.', M, 188, {
      width: 420,
      lineGap: 2.5,
    });

  label(doc, '01 — Selectors & the box model', M, 232, C.clay);
  const selectors = `/* element, class, id */
h1 { font-size: 2rem; }
.card { padding: 24px; }
#hero { min-height: 80vh; }

/* state & children */
a:hover { color: #C7744F; }
.card > p { margin: 0; }

/* spacing shorthand: top right bottom left */
.card { padding: 24px 32px; }`;
  codeBox(doc, selectors, M, 254, 274, { size: 8, pad: 13 });

  // Box model diagram
  const bx = 344;
  const by = 254;
  const bw = W - M - bx;
  doc.roundedRect(bx, by, bw, 170, 10).fill(C.sandSoft);
  doc.font('Helvetica-Bold').fontSize(7).fillColor(C.muted).text('MARGIN', bx + 10, by + 7, { characterSpacing: 1, lineBreak: false });
  doc.roundedRect(bx + 20, by + 22, bw - 40, 128, 8).fill(C.claySoft);
  doc.font('Helvetica-Bold').fontSize(7).fillColor(C.muted).text('BORDER', bx + 28, by + 29, { characterSpacing: 1, lineBreak: false });
  doc.roundedRect(bx + 38, by + 42, bw - 76, 94, 6).fill(C.mossSoft);
  doc.font('Helvetica-Bold').fontSize(7).fillColor(C.muted).text('PADDING', bx + 46, by + 49, { characterSpacing: 1, lineBreak: false });
  doc.roundedRect(bx + 56, by + 62, bw - 112, 58, 5).fill(C.card);
  doc.font('Helvetica-Bold').fontSize(7.5).fillColor(C.ink).text('CONTENT', bx + 56, by + 84, { width: bw - 112, align: 'center', characterSpacing: 1, lineBreak: false });

  label(doc, '02 — Flexbox & Grid', M, 418, C.clay);
  const flex = `.row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}`;
  const grid = `.grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20px;
}

@media (max-width: 700px) {
  .grid { grid-template-columns: 1fr; }
}`;
  const cw2 = (CW - 16) / 2;
  codeBox(doc, flex, M, 440, cw2, { size: 8, pad: 13 });
  codeBox(doc, grid, M + cw2 + 16, 440, cw2, { size: 8, pad: 13 });

  label(doc, '03 — Make it feel right', M, 576, C.clay);
  const polish = `:root {
  --ink: #16211C;
  --paper: #F4F0E7;
  --accent: #C7744F;
}
body {
  color: var(--ink);
  background: var(--paper);
  font: 16px/1.6 system-ui, sans-serif;
}
h1 { font-size: clamp(2.5rem, 6vw, 5rem); }`;
  codeBox(doc, polish, M, 598, 300, { size: 7.8, pad: 13 });

  const ruleX = M + 300 + 16;
  const ruleW = W - M - ruleX;
  doc.roundedRect(ruleX, 598, ruleW, 174, 12).fill(C.ink);
  doc.font('Helvetica-Bold').fontSize(8).fillColor(C.claySoft).text('THREE RULES', ruleX + 18, 615, { characterSpacing: 1.4, lineBreak: false });
  doc
    .font('Times-Italic')
    .fontSize(12)
    .fillColor(C.paper)
    .text('1.  Space is a feature.\n2.  Two fonts are plenty.\n3.  Mobile first, always.', ruleX + 18, 642, {
      width: ruleW - 36,
      lineGap: 13,
    });
  footer(doc, 2, 2);
}

/* ------------------------------------------------------------------ */
/* 03 — AI Prompt Starter Pack                                         */
/* ------------------------------------------------------------------ */
const PROMPTS = [
  {
    tag: 'LEARN',
    title: 'Explain it twice',
    body: 'Explain [topic] twice: first as if I were five, then at a practical adult level. Finish with three questions that test whether I really understood it.',
  },
  {
    tag: 'LEARN',
    title: 'The Feynman check',
    body: "I'll explain [topic] in my own words below. Point out what's vague, wrong or missing, then rewrite my explanation so it's clearer: [paste your explanation].",
  },
  {
    tag: 'WRITE',
    title: 'A sharper first draft',
    body: "Rewrite the text below so it's clearer and more human, without sounding salesy. Keep it under [word count] words and list the three biggest changes you made: [paste text].",
  },
  {
    tag: 'WRITE',
    title: 'The honest editor',
    body: 'Act as a strict but kind editor. Review [text] for clarity, structure and tone. Give me the three highest-impact fixes before rewriting anything.',
  },
  {
    tag: 'PLAN',
    title: 'Break it down for me',
    body: 'Turn [goal] into a realistic plan for [timeframe]. List the milestones, the first three actions I can take today, and the most likely reason I might get stuck.',
  },
  {
    tag: 'PLAN',
    title: 'The weekly reset',
    body: 'Help me plan my week. Here are my priorities and commitments: [list]. Suggest a simple day-by-day schedule with breathing room, and flag anything that looks unrealistic.',
  },
  {
    tag: 'DECIDE',
    title: 'Two options, side by side',
    body: "Compare [option A] and [option B] for [my goal]. Make a simple table of cost, effort, risks and long-term upside, then tell me which you'd choose and why.",
  },
  {
    tag: 'CREATE',
    title: 'Ten ideas, one keeper',
    body: 'Give me ten distinct ideas for [project]. Make five practical, three bold and two slightly weird. Then help me pick the strongest one to try first.',
  },
  {
    tag: 'LEARN',
    title: 'Teach me with an analogy',
    body: "Explain [concept] using an analogy from everyday life. Then tell me where the analogy breaks down, so I don't walk away with the wrong mental model.",
  },
  {
    tag: 'DECIDE',
    title: "Devil's advocate",
    body: "I'm about to decide [decision]. Argue the strongest case against it, then tell me what evidence would change your mind. Be direct, not contrarian for sport.",
  },
];

function buildPrompts(doc) {
  const tagColors = {
    LEARN: C.sky,
    WRITE: C.clay,
    PLAN: C.moss,
    DECIDE: C.sand,
    CREATE: '#8B7A5E',
  };

  for (let p = 0; p < 2; p++) {
    page(doc);
    doc.circle(W - 30, 30, 122).fill(p === 0 ? C.claySoft : C.skySoft);
    doc.circle(W - 60, 184, 11).fill(p === 0 ? C.sky : C.clay);
    chrome(doc, '03');

    doc.font('Helvetica-Bold').fontSize(9).fillColor(C.clay).text('PROMPT STARTER PACK', M, 78, {
      characterSpacing: 1.8,
      lineBreak: false,
    });
    if (p === 0) {
      doc.font('Times-Roman').fontSize(38).fillColor(C.ink).text('Ten prompts to', M, 96, { lineBreak: false });
      doc.font('Times-Italic').fontSize(38).fillColor(C.ink).text('think better.', M, 136, { lineBreak: false });
      doc
        .font('Helvetica')
        .fontSize(10.5)
        .fillColor(C.muted)
        .text('Copy one, fill in the [brackets], and make it yours. The best prompt is the one you actually use.', M, 188, {
          width: 430,
          lineGap: 2.5,
        });
    } else {
      doc.font('Times-Roman').fontSize(38).fillColor(C.ink).text('Prompts 06 – 10', M, 96, { lineBreak: false });
      doc.font('Times-Italic').fontSize(38).fillColor(C.ink).text('Plan, decide, create.', M, 136, { lineBreak: false });
      doc
        .font('Helvetica')
        .fontSize(10.5)
        .fillColor(C.muted)
        .text('A prompt is a conversation starter, not a magic spell. Push back, ask for a second version, and keep what helps.', M, 188, {
          width: 430,
          lineGap: 2.5,
        });
    }

    const top = 244;
    const cardH = 96;
    const gap = 11;
    for (let i = 0; i < 5; i++) {
      const idx = p * 5 + i;
      const item = PROMPTS[idx];
      const y = top + i * (cardH + gap);
      const accent = tagColors[item.tag];

      doc.roundedRect(M, y, CW, cardH, 12).fill(C.card);
      doc.roundedRect(M, y, CW, cardH, 12).lineWidth(0.8).strokeColor(C.line).stroke();
      doc.roundedRect(M, y, 5, cardH, 2.5).fill(accent);

      doc.font('Times-Italic').fontSize(24).fillColor(C.sand).text(String(idx + 1).padStart(2, '0'), M + 18, y + 17, {
        lineBreak: false,
      });
      doc.roundedRect(M + 62, y + 16, 60, 15, 7.5).fill(accent);
      doc
        .font('Helvetica-Bold')
        .fontSize(6.8)
        .fillColor(C.card)
        .text(item.tag, M + 62, y + 20, { width: 60, align: 'center', characterSpacing: 1.2, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(11).fillColor(C.ink).text(item.title, M + 134, y + 17, { lineBreak: false });
      doc
        .font('Times-Italic')
        .fontSize(11.2)
        .fillColor(C.muted)
        .text(`“${item.body}”`, M + 62, y + 41, { width: CW - 82, lineGap: 2.2 });
    }
    footer(doc, p + 1, 2);
  }
}

/* ------------------------------------------------------------------ */
/* 04 — Weekly Reset Checklist                                         */
/* ------------------------------------------------------------------ */
function buildChecklist(doc) {
  page(doc);
  doc.circle(W - 30, 26, 130).fill(C.mossSoft);
  doc.circle(W - 156, 206, 12).fill(C.clay);
  chrome(doc, '04');

  doc.font('Helvetica-Bold').fontSize(9).fillColor(C.clay).text('A 15-MINUTE WEEKLY RITUAL', M, 80, {
    characterSpacing: 1.8,
    lineBreak: false,
  });
  doc.font('Times-Roman').fontSize(40).fillColor(C.ink).text('The Weekly', M, 100, { lineBreak: false });
  doc.font('Times-Italic').fontSize(40).fillColor(C.ink).text('Reset.', M, 142, { lineBreak: false });
  doc
    .font('Helvetica')
    .fontSize(11)
    .fillColor(C.muted)
    .text('Close one week, set up the next, and start Monday a little lighter.', M, 198, { lineBreak: false });

  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(C.ink).text('WEEK OF', 440, 116, { lineBreak: false, width: 107, align: 'right' });
  doc.moveTo(440, 140).lineTo(547, 140).lineWidth(0.8).strokeColor(C.line).stroke();

  const sections = [
    {
      n: '01',
      title: 'Clear',
      sub: 'Empty the noise before you plan.',
      tint: C.skySoft,
      items: [
        'Empty your inbox, tabs and desktop.',
        'Write down every open loop on your mind.',
        'Delete or archive three things you no longer need.',
        'Clear one surface you use every day.',
      ],
    },
    {
      n: '02',
      title: 'Plan',
      sub: 'Choose the few things that matter most.',
      tint: C.claySoft,
      items: [
        'Choose three priorities for the week ahead.',
        'Put them in your calendar, not just a list.',
        'Break each priority into a first tiny step.',
        'Leave one evening or block empty on purpose.',
      ],
    },
    {
      n: '03',
      title: 'Prepare',
      sub: 'Make the first step easy to take.',
      tint: C.mossSoft,
      items: [
        'Check your calendar for surprises.',
        'Prepare your workspace before you close it.',
        'Pick one thing you want to learn this week.',
        'Choose one thing you will say no to.',
      ],
    },
  ];

  let y = 246;
  for (const s of sections) {
    const cardH = 128;
    doc.roundedRect(M, y, CW, cardH, 14).fill(C.card);
    doc.roundedRect(M, y, CW, cardH, 14).lineWidth(0.8).strokeColor(C.line).stroke();
    // number disc
    doc.circle(M + 34, y + 34, 20).fill(s.tint);
    doc.font('Times-Italic').fontSize(15).fillColor(C.ink).text(s.n, M + 18, y + 25.5, { width: 32, align: 'center', lineBreak: false });
    doc.font('Times-Roman').fontSize(22).fillColor(C.ink).text(s.title, M + 66, y + 16, { lineBreak: false });
    doc.font('Times-Italic').fontSize(11.5).fillColor(C.muted).text(s.sub, M + 66, y + 44, { lineBreak: false });
    s.items.forEach((item, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const ix = M + 66 + col * 230;
      const iy = y + 74 + row * 24;
      doc.roundedRect(ix, iy, 11, 11, 2.5).lineWidth(1).strokeColor(C.ink).stroke();
      doc.font('Helvetica').fontSize(8.8).fillColor(C.ink).text(item, ix + 19, iy + 1.4, { width: 196, lineBreak: false, ellipsis: true });
    });
    y += cardH + 13;
  }

  // Reflection band
  const ry = y + 4;
  doc.roundedRect(M, ry, CW, 82, 14).fill(C.ink);
  doc.font('Helvetica-Bold').fontSize(8).fillColor(C.claySoft).text('ONE QUESTION TO SIT WITH', M + 20, ry + 15, {
    characterSpacing: 1.4,
    lineBreak: false,
  });
  doc
    .font('Times-Italic')
    .fontSize(16)
    .fillColor(C.paper)
    .text('What would make next week feel like a win?', M + 20, ry + 33, { lineBreak: false });
  doc.moveTo(M + 20, ry + 66).lineTo(W - M - 20, ry + 66).lineWidth(0.7).strokeColor('#4A554F').stroke();
  // clay star accent
  doc.circle(W - M - 42, ry + 27, 14).fill(C.clay);
  doc.font('Helvetica-Bold').fontSize(14).fillColor(C.paper).text('?', W - M - 50, ry + 19.5, { width: 16, align: 'center', lineBreak: false });

  footer(doc, 1, 1);
}

/* ------------------------------------------------------------------ */
/* Seed database                                                       */
/* ------------------------------------------------------------------ */
const SEED = {
  settings: {
    name: 'Ron',
    role: 'Lifelong learner · Builder · Sharer',
    intro:
      "Welcome to my little corner of the internet — where I keep track of what I've learned and share useful files that anyone can download, for free.",
    about:
      "I'm Ron — someone who learns best by doing, breaking things, and trying again. This site is my digital notebook: a place to keep the skills I'm building and the resources I've made along the way.\n\nI believe useful things get better when they're shared. So everything in the library is free to download — take what helps, skip what doesn't, and pass it on if you think someone else could use it.",
    currentlyLearning: 'Building calm, useful things for the web',
    email: 'hello@ron.studio',
    location: 'Somewhere under open skies',
    portrait: '/assets/ron-portrait-1080.webp',
  },
  skills: [
    {
      id: 'skl_web',
      title: 'Web Development',
      description:
        'Building clean, responsive websites — from the first wireframe to the small details that make a page feel right.',
      tags: ['HTML', 'CSS', 'JavaScript'],
      level: 'Confident',
      color: 'sky',
      icon: 'code',
      createdAt: '2026-12-10T09:00:00.000Z',
    },
    {
      id: 'skl_design',
      title: 'Visual Design',
      description:
        'Turning rough ideas into simple, intentional visuals: layouts, type pairings, colour and brand touches.',
      tags: ['Layout', 'Typography', 'Branding'],
      level: 'Practicing',
      color: 'clay',
      icon: 'pen',
      createdAt: '2026-12-10T09:05:00.000Z',
    },
    {
      id: 'skl_video',
      title: 'Video Editing',
      description:
        'Shaping raw clips into stories that hold attention — pacing, sound, captions and clean colour.',
      tags: ['Premiere Pro', 'CapCut', 'Storytelling'],
      level: 'Practicing',
      color: 'moss',
      icon: 'video',
      createdAt: '2026-12-10T09:10:00.000Z',
    },
    {
      id: 'skl_ai',
      title: 'AI Tools',
      description:
        'Using AI as a thinking partner: learning faster, writing clearer and automating the repetitive parts.',
      tags: ['Prompting', 'Automation', 'Research'],
      level: 'Confident',
      color: 'sand',
      icon: 'sparkles',
      createdAt: '2026-12-10T09:15:00.000Z',
    },
    {
      id: 'skl_content',
      title: 'Content Creation',
      description:
        'Explaining useful things in a human way — short posts, scripts and visuals that people actually finish.',
      tags: ['Writing', 'Storytelling', 'Social'],
      level: 'Practicing',
      color: 'pine',
      icon: 'camera',
      createdAt: '2026-12-10T09:20:00.000Z',
    },
    {
      id: 'skl_productivity',
      title: 'Productivity',
      description:
        'Turning scattered notes and tasks into simple systems that are easy to keep using.',
      tags: ['Notion', 'Planning', 'Systems'],
      level: 'Exploring',
      color: 'oat',
      icon: 'target',
      createdAt: '2026-12-10T09:25:00.000Z',
    },
  ],
  resources: [
    {
      id: 'res_html_css',
      title: 'HTML & CSS Quick Reference',
      description:
        'A two-page cheat sheet of everyday HTML structure, CSS selectors, Flexbox, Grid and responsive basics.',
      category: 'Guide',
      originalName: 'HTML-CSS-Quick-Reference.pdf',
      storedName: 'html-css-quick-reference.pdf',
      ext: 'pdf',
      size: 0,
      downloads: 0,
      createdAt: '2026-12-17T08:15:00.000Z',
    },
    {
      id: 'res_daily_planner',
      title: 'The 5-Minute Daily Planner',
      description:
        'A calm, one-page reset to choose what matters, block your time and close the day with intention.',
      category: 'Template',
      originalName: '5-Minute-Daily-Planner.pdf',
      storedName: '5-minute-daily-planner.pdf',
      ext: 'pdf',
      size: 0,
      downloads: 0,
      createdAt: '2026-12-17T08:10:00.000Z',
    },
    {
      id: 'res_ai_prompts',
      title: 'AI Prompt Starter Pack',
      description:
        'Ten clear, reusable prompts for learning faster, writing better, planning your week and making decisions.',
      category: 'Guide',
      originalName: 'AI-Prompt-Starter-Pack.pdf',
      storedName: 'ai-prompt-starter-pack.pdf',
      ext: 'pdf',
      size: 0,
      downloads: 0,
      createdAt: '2026-12-17T08:05:00.000Z',
    },
    {
      id: 'res_weekly_reset',
      title: 'The Weekly Reset Checklist',
      description:
        'A simple 15-minute routine to clear your head, plan the week and prepare for a calmer Monday.',
      category: 'Checklist',
      originalName: 'Weekly-Reset-Checklist.pdf',
      storedName: 'weekly-reset-checklist.pdf',
      ext: 'pdf',
      size: 0,
      downloads: 0,
      createdAt: '2026-12-17T08:00:00.000Z',
    },
  ],
};

(async () => {
  await writePdf('5-minute-daily-planner.pdf', buildPlanner);
  await writePdf('html-css-quick-reference.pdf', buildCheatsheet);
  await writePdf('ai-prompt-starter-pack.pdf', buildPrompts);
  await writePdf('weekly-reset-checklist.pdf', buildChecklist);

  // Fill in real file sizes before writing the seed database.
  for (const r of SEED.resources) {
    r.size = fs.statSync(path.join(OUT_DIR, r.storedName)).size;
  }
  fs.writeFileSync(path.join(ROOT, 'seed', 'db.seed.json'), `${JSON.stringify(SEED, null, 2)}\n`);
  console.log('seed  seed/db.seed.json');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
