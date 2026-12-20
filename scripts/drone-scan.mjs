#!/usr/bin/env node
// Drone Scan: a custom animated SVG of a GitHub contribution graph.
// A drone flies over the grid, its scan beam "detects" each contribution
// with a YOLO-style bounding box, and the busiest day gets a label.
//
// Usage:
//   GITHUB_TOKEN=... node scripts/drone-scan.mjs <github-user> [outDir]
//   node scripts/drone-scan.mjs <github-user> [outDir] --demo   (random data, no token)
//
// Writes <outDir>/drone-scan.svg (light) and <outDir>/drone-scan-dark.svg (dark).

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const args = process.argv.slice(2);
const demo = args.includes('--demo');
const [user = process.env.GITHUB_REPOSITORY_OWNER, outDir = 'dist'] = args.filter(a => !a.startsWith('--'));

const LEVELS = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };

const THEMES = {
  light: {
    levels: ['#ebedf0', '#b2eef2', '#5dd2dd', '#1a9fb0', '#0b6e80'],
    accent: '#0b8fa3', body: '#24292f', text: '#57606a', frame: '#d0d7de', rec: '#cf222e', labelBg: '#ffffff',
  },
  dark: {
    levels: ['#161b22', '#0a3a45', '#0d6b7a', '#16a3b3', '#3ef0e6'],
    accent: '#3ef0e6', body: '#e6edf3', text: '#8b949e', frame: '#30363d', rec: '#ff4d4f', labelBg: '#0d1117',
  },
};

async function fetchCalendar(login) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error('GITHUB_TOKEN is not set (use --demo for random data).');
  const query = `query($login: String!) { user(login: $login) { contributionsCollection { contributionCalendar {
    totalContributions weeks { contributionDays { date weekday contributionCount contributionLevel } } } } } }`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'drone-scan' },
    body: JSON.stringify({ query, variables: { login } }),
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}: ${await res.text()}`);
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  const cal = json.data.user.contributionsCollection.contributionCalendar;
  return {
    total: cal.totalContributions,
    weeks: cal.weeks.map(w => w.contributionDays.map(d => ({
      row: d.weekday, count: d.contributionCount, level: LEVELS[d.contributionLevel] ?? 0,
    }))),
  };
}

function demoCalendar() {
  let s = 42;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const weeks = [];
  let total = 0;
  for (let w = 0; w < 53; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      if (w === 52 && d > 3) break;
      const r = rand();
      const count = r < 0.45 ? 0 : Math.floor(rand() * 14) + 1;
      total += count;
      days.push({ row: d, count, level: count === 0 ? 0 : count < 4 ? 1 : count < 7 ? 2 : count < 10 ? 3 : 4 });
    }
    weeks.push(days);
  }
  return { total, weeks };
}

const f = n => +n.toFixed(3);

function render({ total, weeks }, t, login) {
  const cols = weeks.length;
  const CELL = 11, GAP = 3, STEP = CELL + GAP;
  const gx = 24, gy = 58;
  const gridW = cols * STEP - GAP, gridH = 7 * STEP - GAP;
  const W = gx * 2 + gridW;
  const footerY = gy + gridH + 26, H = footerY + 10;
  const droneY = 24;

  // Timeline (seconds)
  const COL = 0.22, INTRO = 1.2, EXIT = 0.9, HOLD = 4, FADE = 0.7;
  const scanEnd = INTRO + cols * COL;
  const T = scanEnd + EXIT + HOLD + FADE;
  const fadeStart = T - FADE;
  const P = s => f((s / T) * 100);
  const tScan = c => INTRO + (c + 0.5) * COL;

  const cellX = c => gx + c * STEP;
  const cellY = r => gy + r * STEP;
  const xStart = gx + CELL / 2 - STEP / 2;
  const xEnd = gx + CELL / 2 + (cols - 0.5) * STEP;

  const css = [];
  const base = [], lit = [], boxes = [];
  let best = null;

  weeks.forEach((days, c) => {
    let hasHits = false;
    for (const d of days) {
      const x = cellX(c), y = cellY(d.row);
      base.push(`<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2" fill="${t.levels[0]}"/>`);
      if (d.count <= 0) continue;
      hasHits = true;
      const lvl = Math.max(1, d.level);
      lit.push(`<rect class="l c${c}" x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2" fill="${t.levels[lvl]}"/>`);
      const s = CELL + 4, bx = x - 2, by = y - 2, k = 3;
      boxes.push(`<path class="b b${c}" d="M${bx} ${by + k}V${by}H${bx + k}M${bx + s - k} ${by}H${bx + s}V${by + k}M${bx + s} ${by + s - k}V${by + s}H${bx + s - k}M${bx + k} ${by + s}H${bx}V${by + s - k}"/>`);
      if (!best || d.count > best.count) best = { c, row: d.row, count: d.count };
    }
    if (hasHits) {
      const tc = tScan(c);
      const a = P(tc - 0.05), b = P(tc + 0.15);
      css.push(`.c${c}{animation:k${c} ${f(T)}s linear infinite}`);
      css.push(`@keyframes k${c}{0%,${a}%{opacity:0}${b}%{opacity:1}${P(fadeStart)}%{opacity:1}100%{opacity:0}}`);
      css.push(`.b${c}{animation:b${c} ${f(T)}s linear infinite}`);
      css.push(`@keyframes b${c}{0%,${a}%{opacity:0;transform:scale(1.8)}${b}%{opacity:1;transform:scale(1)}` +
        `${P(tc + 0.7)}%{opacity:1;transform:scale(1)}${P(tc + 1.1)}%{opacity:0;transform:scale(1)}100%{opacity:0}}`);
    }
  });

  // Label on the busiest day
  let label = '';
  if (best) {
    const text = `${best.count} commits · 0.99`;
    const lw = Math.round(text.length * 5.6 + 8), lh = 12;
    const x0 = cellX(best.c), y0 = cellY(best.row);
    const lx = best.c < cols - 12 ? x0 - 2 : x0 + CELL + 2 - lw;
    const ly = best.row >= 2 ? y0 - lh - 4 : y0 + CELL + 4;
    const tm = tScan(best.c);
    css.push(`@keyframes lab{0%,${P(tm)}%{opacity:0}${P(tm + 0.25)}%{opacity:1}${P(fadeStart)}%{opacity:1}100%{opacity:0}}`);
    label = `<g class="lab"><rect x="${lx}" y="${ly}" width="${lw}" height="${lh}" rx="2" fill="${t.labelBg}" stroke="${t.accent}"/>` +
      `<text x="${lx + 4}" y="${ly + 9}" font-size="8.5" fill="${t.accent}">${text.replace('·', '&#183;')}</text></g>`;
  }

  css.push(
    `text{font-family:ui-monospace,SFMono-Regular,Consolas,'Liberation Mono',monospace}`,
    `.l,.b,.lab,.done{opacity:0}`,
    `.b{fill:none;stroke:${t.accent};stroke-width:1.2;transform-box:fill-box;transform-origin:center}`,
    `.lab{animation:lab ${f(T)}s linear infinite}`,
    `.d{animation:drone ${f(T)}s linear infinite}`,
    `@keyframes drone{0%{transform:translate(-60px,${droneY}px)}${P(INTRO)}%{transform:translate(${f(xStart)}px,${droneY}px)}` +
      `${P(scanEnd)}%{transform:translate(${f(xEnd)}px,${droneY}px)}${P(scanEnd + EXIT)}%,100%{transform:translate(${W + 60}px,${droneY}px)}}`,
    `.bob{animation:bob 1.4s ease-in-out infinite alternate}`,
    `@keyframes bob{from{transform:translateY(-2px)}to{transform:translateY(2px)}}`,
    `.r{transform-box:fill-box;transform-origin:center;animation:spin .09s linear infinite alternate}`,
    `@keyframes spin{from{transform:scaleX(1)}to{transform:scaleX(.2)}}`,
    `.beam{animation:beam ${f(T)}s linear infinite}`,
    `@keyframes beam{0%,${P(INTRO - 0.2)}%{opacity:0}${P(INTRO)}%,${P(scanEnd)}%{opacity:1}${P(scanEnd + 0.3)}%,100%{opacity:0}}`,
    `.prog{transform-box:fill-box;transform-origin:0 50%;animation:prog ${f(T)}s linear infinite}`,
    `@keyframes prog{0%,${P(INTRO)}%{transform:scaleX(0)}${P(scanEnd)}%,${P(fadeStart)}%{transform:scaleX(1)}100%{transform:scaleX(0)}}`,
    `.rec{animation:blink 1s linear infinite}`,
    `@keyframes blink{0%,49%{opacity:1}50%,100%{opacity:.15}}`,
    `.scanning{animation:scantext ${f(T)}s linear infinite}`,
    `@keyframes scantext{0%,${P(scanEnd)}%{opacity:1}${P(scanEnd + 0.1)}%,100%{opacity:0}}`,
    `.done{animation:done ${f(T)}s linear infinite}`,
    `@keyframes done{0%,${P(scanEnd)}%{opacity:0}${P(scanEnd + 0.3)}%,${P(fadeStart)}%{opacity:1}100%{opacity:0}}`,
    `.led{animation:blink .6s linear infinite}`,
    `@media (prefers-reduced-motion:reduce){*{animation:none!important}.l,.done{opacity:1}.scanning,.beam{opacity:0}}`,
  );

  const beamBottom = gy + gridH - droneY;
  const drone = `
  <g class="d" transform="translate(${W - 40},${droneY})">
    <g class="beam">
      <polygon points="-2,9 2,9 ${STEP / 2 + 2},${beamBottom} ${-STEP / 2 - 2},${beamBottom}" fill="url(#beam)"/>
      <rect x="-0.75" y="${gy - droneY - 4}" width="1.5" height="${gridH + 8}" fill="${t.accent}" opacity=".85"/>
    </g>
    <g transform="scale(1.3)"><g class="bob">
      <rect x="-20" y="-1.5" width="40" height="3" rx="1.5" fill="${t.body}"/>
      <rect x="-23" y="-4" width="5" height="5" rx="1" fill="${t.body}"/>
      <rect x="18" y="-4" width="5" height="5" rx="1" fill="${t.body}"/>
      <ellipse class="r" cx="-20.5" cy="-6" rx="10" ry="1.6" fill="${t.text}"/>
      <ellipse class="r" cx="20.5" cy="-6" rx="10" ry="1.6" fill="${t.text}"/>
      <rect x="-9" y="-5" width="18" height="10" rx="4" fill="${t.body}"/>
      <rect x="-5" y="-2" width="10" height="2" rx="1" fill="${t.accent}"/>
      <circle cx="0" cy="7.5" r="3" fill="${t.body}"/>
      <circle cx="0" cy="7.5" r="1.4" fill="${t.accent}"/>
      <circle class="led" cx="-20.5" cy="2.5" r="1.1" fill="${t.rec}"/>
      <circle class="led" cx="20.5" cy="2.5" r="1.1" fill="#2ecc71"/>
    </g></g>
  </g>`;

  const k = 6, fx0 = gx - 6, fy0 = gy - 6, fx1 = gx + gridW + 6, fy1 = gy + gridH + 6;
  const frame = `<path d="M${fx0} ${fy0 + k}V${fy0}H${fx0 + k}M${fx1 - k} ${fy0}H${fx1}V${fy0 + k}M${fx1} ${fy1 - k}V${fy1}H${fx1 - k}M${fx0 + k} ${fy1}H${fx0}V${fy1 - k}" fill="none" stroke="${t.frame}" stroke-width="1.2"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="ttl">
  <title id="ttl">Drone scan of ${login}'s GitHub contributions: ${total} in the last year</title>
  <defs>
    <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${t.accent}" stop-opacity=".45"/>
      <stop offset="1" stop-color="${t.accent}" stop-opacity=".06"/>
    </linearGradient>
  </defs>
  <style>${css.join('')}</style>
  ${frame}
  <g>${base.join('')}</g>
  <g>${lit.join('')}</g>
  <g>${boxes.join('')}</g>
  ${label}
  <rect x="${gx}" y="${gy + gridH + 10}" width="${gridW}" height="1.5" fill="${t.frame}"/>
  <rect class="prog" x="${gx}" y="${gy + gridH + 10}" width="${gridW}" height="1.5" fill="${t.accent}"/>
  ${drone}
  <circle class="rec" cx="${gx + 3}" cy="${footerY - 3.5}" r="3" fill="${t.rec}"/>
  <text x="${gx + 11}" y="${footerY}" font-size="10" fill="${t.text}">REC &#183; UAV-KD01 &#183; yolov8n-commits &#183; @${login}</text>
  <text class="scanning" x="${gx + gridW}" y="${footerY}" font-size="10" fill="${t.text}" text-anchor="end">SCANNING CONTRIBUTION GRID...</text>
  <text class="done" x="${gx + gridW}" y="${footerY}" font-size="10" fill="${t.accent}" text-anchor="end">SCAN COMPLETE &#183; ${total.toLocaleString('en-US')} CONTRIBUTIONS DETECTED</text>
</svg>
`;
}

const calendar = demo ? demoCalendar() : await fetchCalendar(user);
await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, 'drone-scan.svg'), render(calendar, THEMES.light, user));
await writeFile(join(outDir, 'drone-scan-dark.svg'), render(calendar, THEMES.dark, user));
console.log(`Drone scan written to ${outDir} (${calendar.total} contributions, ${calendar.weeks.length} weeks)`);
