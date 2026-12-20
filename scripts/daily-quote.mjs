#!/usr/bin/env node
// Daily Quote: an animated typewriter SVG showing a different quote each day.
// Every quote appears once per cycle, in a shuffled order that changes each cycle.
//
// Usage: node scripts/daily-quote.mjs [outDir] [--date=YYYY-MM-DD]
// Writes <outDir>/quote.svg (light) and <outDir>/quote-dark.svg (dark).

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const QUOTES = [
  ['The best time to plant a tree was 20 years ago. The second best time is now.', 'Chinese Proverb'],
  ['Talk is cheap. Show me the code.', 'Linus Torvalds'],
  ['Programs must be written for people to read, and only incidentally for machines to execute.', 'Harold Abelson'],
  ['Simplicity is prerequisite for reliability.', 'Edsger W. Dijkstra'],
  ['The best way to predict the future is to invent it.', 'Alan Kay'],
  ['Any sufficiently advanced technology is indistinguishable from magic.', 'Arthur C. Clarke'],
  ['Make it work, make it right, make it fast.', 'Kent Beck'],
  ['Premature optimization is the root of all evil.', 'Donald Knuth'],
  ['We can only see a short distance ahead, but we can see plenty there that needs to be done.', 'Alan Turing'],
  ['The question of whether a computer can think is no more interesting than the question of whether a submarine can swim.', 'Edsger W. Dijkstra'],
  ['Machine intelligence is the last invention that humanity will ever need to make.', 'Nick Bostrom'],
  ['AI is the new electricity.', 'Andrew Ng'],
  ['Code is like humor. When you have to explain it, it is bad.', 'Cory House'],
  ['Debugging is twice as hard as writing the code in the first place.', 'Brian Kernighan'],
  ['Truth can only be found in one place: the code.', 'Robert C. Martin'],
  ['Perfection is achieved, not when there is nothing more to add, but when there is nothing left to take away.', 'Antoine de Saint-Exupéry'],
  ['Experience is the name everyone gives to their mistakes.', 'Oscar Wilde'],
  ['The only way to do great work is to love what you do.', 'Steve Jobs'],
  ['Fall seven times, stand up eight.', 'Japanese Proverb'],
  ['Software is eating the world.', 'Marc Andreessen'],
];

const THEMES = {
  light: { text: '#24292f', muted: '#57606a', accent: '#0b8fa3' },
  dark: { text: '#e6edf3', muted: '#8b949e', accent: '#3ef0e6' },
};

const args = process.argv.slice(2);
const outDir = args.find(a => !a.startsWith('--')) ?? 'dist';
const dateArg = args.find(a => a.startsWith('--date='))?.slice(7);
const date = dateArg ? new Date(`${dateArg}T00:00:00Z`) : new Date();
const day = Math.floor(date.getTime() / 86400000);

function shuffledOrder(n, seed) {
  const a = [...Array(n).keys()];
  let s = seed;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const order = shuffledOrder(QUOTES.length, 1000 + Math.floor(day / QUOTES.length));
const [quote, author] = QUOTES[order[day % QUOTES.length]];

function wrap(s, max) {
  const lines = [];
  let cur = '';
  for (const w of s.split(' ')) {
    if (cur && (cur + ' ' + w).length > max) { lines.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
  }
  if (cur) lines.push(cur);
  return lines;
}

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const f = n => +n.toFixed(3);

function render(t) {
  const W = 787, FS = 15, CW = FS * 0.6, LH = 24, CHAR = 0.035, START = 0.6;
  const lines = wrap(`“${quote}”`, 72);
  const firstY = 50;
  const authorY = firstY + (lines.length - 1) * LH + 30;
  const H = authorY + 14;
  const iso = date.toISOString().slice(0, 10);

  const css = [
    `text{font-family:ui-monospace,SFMono-Regular,Consolas,'Liberation Mono',monospace}`,
    `@keyframes type{from{transform:scaleX(0)}to{transform:scaleX(1)}}`,
    `@keyframes on{to{opacity:1}}`,
    `@keyframes off{to{opacity:0}}`,
    `@keyframes blink{0%,49%{opacity:1}50%,100%{opacity:0}}`,
  ];
  const defs = [], body = [];
  let before = 0;

  lines.forEach((line, i) => {
    const n = line.length, w = f(n * CW), x0 = f(W / 2 - (n * CW) / 2), y = firstY + i * LH;
    const t0 = f(START + before * CHAR), dur = f(n * CHAR), end = f(t0 + dur);
    const last = i === lines.length - 1;
    before += n;
    defs.push(`<clipPath id="c${i}"><rect class="w${i}" x="${x0 - 1}" y="${y - FS}" width="${w + 2}" height="${LH}"/></clipPath>`);
    css.push(`.w${i}{transform-box:fill-box;transform-origin:0 50%;transform:scaleX(0);animation:type ${dur}s steps(${n},end) ${t0}s forwards}`);
    body.push(`<text x="${x0}" y="${y}" font-size="${FS}" fill="${t.text}" textLength="${w}" lengthAdjust="spacing" clip-path="url(#c${i})">${esc(line)}</text>`);
    // Cursor: shown while this line types; the last line's cursor keeps blinking.
    css.push(`.k${i}{opacity:0;animation:on .01s ${t0}s forwards,${last ? `blink 1s ${end}s infinite` : `off .01s ${end}s forwards`}}`);
    css.push(`@keyframes m${i}{from{transform:translateX(0)}to{transform:translateX(${w}px)}}`);
    css.push(`.m${i}{animation:m${i} ${dur}s steps(${n},end) ${t0}s forwards}`);
    body.push(`<g class="k${i} cur"><rect class="m${i}" x="${x0 + 1}" y="${y - FS + 3}" width="2" height="${FS}" fill="${t.accent}"/></g>`);
    if (last) css.push(`.au{opacity:0;animation:on .6s ${f(end + 0.3)}s forwards}`);
  });

  css.push(`@media (prefers-reduced-motion:reduce){*{animation:none!important}[class^="w"]{transform:none}.au{opacity:1}.cur{display:none}}`);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="ttl">
  <title id="ttl">Quote of the day: ${esc(quote)} (${esc(author)})</title>
  <defs>${defs.join('')}</defs>
  <style>${css.join('')}</style>
  <text x="${W / 2}" y="16" font-size="10" fill="${t.muted}" text-anchor="middle" letter-spacing="2">// QUOTE OF THE DAY · ${iso}</text>
  ${body.join('\n  ')}
  <text class="au" x="${W / 2}" y="${authorY}" font-size="12" fill="${t.accent}" text-anchor="middle">— ${esc(author)}</text>
</svg>
`;
}

await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, 'quote.svg'), render(THEMES.light));
await writeFile(join(outDir, 'quote-dark.svg'), render(THEMES.dark));
console.log(`Quote for ${date.toISOString().slice(0, 10)}: "${quote}" (${author})`);
