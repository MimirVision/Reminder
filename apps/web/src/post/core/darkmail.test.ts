import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contrast, darkSheet, darkStyle, groundOf, inkOf, isPaper, onDark, parseColour, plainSheet, type Ground } from './darkmail.ts';

const G: Ground = { bg: '#1A1F27', ink: '#EEF0F3', mu: '#A3ABB8', line: '#3B424E', chip: '#2A303A', link: '#8AB4F8' };
const reads = (c: string, bg = G.bg) => contrast(parseColour(c)!, parseColour(bg)!);

test('colours are read in every way a mail writes them', () => {
  assert.deepEqual(parseColour('#036'), { r: 0, g: 51, b: 102, a: 1 });
  assert.deepEqual(parseColour('RGB(0, 51,102)'), { r: 0, g: 51, b: 102, a: 1 });
  assert.deepEqual(parseColour('rgb(0 51 102 / 50%)'), { r: 0, g: 51, b: 102, a: 0.5 });
  assert.deepEqual(parseColour('rgba(0,0,0,.87)'), { r: 0, g: 0, b: 0, a: 0.87 });
  assert.deepEqual(parseColour('navy'), { r: 0, g: 0, b: 128, a: 1 });
  assert.deepEqual(parseColour('windowtext !important'), { r: 0, g: 0, b: 0, a: 1 });
  assert.deepEqual(parseColour('1F497D'), { r: 31, g: 73, b: 125, a: 1 }); // <font color="1F497D">
  assert.deepEqual(parseColour('hsl(0, 100%, 50%)'), { r: 255, g: 0, b: 0, a: 1 });
  for (const bad of ['', 'inherit', 'var(--x)', '#12', '123', 'rgb(a,b,c)', 'currentcolor', 'constructor', 'url(x)']) assert.equal(parseColour(bad), null, bad);
});

test('every ordinary text colour can be read on the dark pages, and one that already can is left alone', () => {
  for (const bg of ['#1A1F27', '#1C1C1E', '#0E1013', '#121214']) {
    for (const c of ['#000', 'black', '#212121', '#333333', '#666', '#1F497D', 'navy', 'blue', '#0000EE', '#0563C1', 'purple', 'maroon', 'darkgreen', '#7f7f7f', 'rgb(68,84,106)', 'rgba(0,0,0,.87)', 'red', '#003366']) assert.ok(reads(onDark(c, bg), bg) >= 4.5, `${c} on ${bg}: ${onDark(c, bg)}`);
  }
  for (const c of ['#ffffff', 'yellow', '#8AB4F8', 'orange', 'lime']) assert.equal(onDark(c, G.bg), c);
  for (const c of ['inherit', 'transparent', 'rgba(0,0,0,0)', 'var(--x)']) assert.equal(onDark(c, G.bg), c);
});

test('the kind of colour is kept: red stays red, blue stays blue, and a quiet grey is quieter than black', () => {
  const hue = (c: string) => { const { r, g, b } = parseColour(c)!; return r > g && r > b ? 'red' : b > r && b >= g ? 'blue' : g > r && g > b ? 'green' : 'grey'; };
  assert.equal(hue(onDark('#8b0000', G.bg)), 'red');
  assert.equal(hue(onDark('#1F497D', G.bg)), 'blue');
  assert.equal(hue(onDark('#006400', G.bg)), 'green');
  assert.ok(reads(onDark('#000', G.bg)) > reads(onDark('#555', G.bg)));
});

test('white paper is told from a ground that means something', () => {
  for (const v of ['', 'none', 'transparent', 'white', '#fff', '#FFFFFF', 'rgb(255, 255, 255)', '#fafafa', '#f5f5f5', 'white none repeat scroll 0% 0%', '#fff !important', 'initial', 'rgba(0,0,0,0)']) assert.equal(isPaper(v), true, v);
  for (const v of ['yellow', '#FFEB9C', '#003366', 'black', 'url(https://x.no/a.png)', '#fff url(https://x.no/a.png)', 'linear-gradient(red, blue)', '#ddd', '#ffff99']) assert.equal(isPaper(v), v === '#fff url(https://x.no/a.png)', v);
});

test('one style is rewritten where it must be and nowhere else', () => {
  assert.equal(darkStyle('font-size:11pt;color:black;margin:0', G).replace(/color:#[0-9a-f]{6}/, 'color:X'), 'font-size:11pt;color:X;margin:0');
  assert.equal(darkStyle('background-color: rgb(255, 255, 255); font-family: Calibri', G), ' font-family: Calibri');
  assert.equal(darkStyle('background:yellow;mso-highlight:yellow', G), 'background:yellow;mso-highlight:yellow');
  assert.equal(darkStyle('border:none;border-top:solid #E1E1E1 1.0pt;padding:3.0pt 0cm 0cm 0cm', G), 'border:none;border-top:solid #3B424E 1.0pt;padding:3.0pt 0cm 0cm 0cm'); // where Outlook's earlier messages begin is still recognised
  assert.match(darkStyle('color:#000 !important', G), /^color:#[0-9a-f]{6} !important$/);
  assert.equal(darkStyle('border-collapse:collapse;border-radius:4px', G), 'border-collapse:collapse;border-radius:4px');
  assert.equal(darkStyle("font-family:'A;B',serif", G), "font-family:'A;B',serif");
  assert.equal(darkStyle('', G), '');
});

test('the ground and the colour a style gives', () => {
  assert.equal(groundOf('color:red;background:#FFEB9C'), '#FFEB9C');
  assert.equal(groundOf('background-color:yellow;background:white'), 'yellow');
  assert.equal(groundOf('color:red'), null);
  assert.equal(inkOf('background-color:red;color: #036 !important'), '#036');
  assert.equal(inkOf('background-color:red'), null);
});

test('a style sheet that only dresses text is told from a design', () => {
  assert.equal(plainSheet('p.MsoNormal{margin:0;font-size:11pt} a:link{color:#0563C1} .x{background:white}'), true);
  assert.equal(plainSheet('body{background:#f0f0f0} .btn{background-color:#0a84ff}'), false);
  assert.equal(plainSheet('.h{background-image:url(https://x.no/a.png)}'), false);
  assert.equal(plainSheet('@media (prefers-color-scheme: dark){body{color:#fff}}'), false);
  const css = darkSheet('p{color:black;background-color:#fff} .c{border-color:red}', G);
  assert.match(css, /p\{color:#[0-9a-f]{6};background-color:transparent\} \.c\{border-color:red\}/);
});

test('hostile text is read in no time', () => {
  const t0 = Date.now();
  darkStyle('color:'.repeat(30_000), G); darkStyle(`background:${'('.repeat(60_000)}`, G); plainSheet('background:'.repeat(30_000)); darkSheet('color:#000;'.repeat(20_000), G); parseColour(`rgb(${'1,'.repeat(50_000)})`);
  assert.ok(Date.now() - t0 < 2500, `took ${Date.now() - t0} ms`);
});
