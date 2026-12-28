import test from 'node:test';
import assert from 'node:assert/strict';
import { BLANK_PICTURE, collapseQuoted, cidKey, cidRefs, countPictures, fixPictureUrls, frameDocument, hasRemoteImages, inlineCids, isPictureMail, readText, safeBlobType, shareType, stripDangerous, textToHtml, visibleText, withoutTags } from './html.ts';

const NIGHT = { bg: '#1A1F27', ink: '#EEF0F3', mu: '#A3ABB8', line: '#2A303A', chip: '#2A303A', link: '#8AB4F8' };
test('a message is a white page unless it is given the colours of a dark one, and a dark one prints black on white', () => {
  const day = frameDocument('<p>x</p>', { remoteImages: false }), night = frameDocument('<p>x</p>', { remoteImages: false, ground: NIGHT });
  assert.match(day, /color-scheme:light/); assert.match(day, /background:#fff/); assert.doesNotMatch(day, /@media print/);
  assert.match(night, /color-scheme:dark/); assert.match(night, /color:#EEF0F3;background:#1A1F27/); assert.match(night, /@media print\{html\{color-scheme:light\}body,body \*\{color:#000!important/);
});

test('bigger text: the page, the sizes the sender wrote and <font> tags all grow; as written, nothing is touched', () => {
  const html = '<p style="font-size:12px">x</p><font size="2">y</font>';
  assert.match(frameDocument(html, { remoteImages: false }), /font:15px\/1\.5 [\s\S]*<p style="font-size:12px">/);
  const big = frameDocument(html, { remoteImages: false, scale: 1.3 });
  assert.match(big, /font:19\.5px\/1\.5 /); assert.match(big, /<p style="font-size:15\.6px">/); assert.match(big, /font\[size="2"\]\{font-size:16\.9px\}/);
});

test('scripts, iframes, forms, handlers and javascript: links are removed', () => {
  const out = stripDangerous('<p onclick="x()">a</p><script>alert(1)</script><iframe src="https://e"></iframe><form action="/"><input></form><a href="javascript:alert(1)">l</a><meta http-equiv="refresh" content="0;url=https://e">');
  assert.doesNotMatch(out, /<script|<iframe|<form|onclick|javascript:|refresh/i);
  assert.match(out, /<p>a<\/p>/);
});

test('the frame blocks remote images by default and allows them on request', () => {
  assert.match(frameDocument('<p>x</p>', { remoteImages: false }), /img-src data:;/);
  assert.match(frameDocument('<p>x</p>', { remoteImages: true }), /img-src data: https: http:;/);
});

test('the frame allows no scripts and opens links in a new tab', () => {
  const d = frameDocument('<a href="https://x">x</a>', { remoteImages: false });
  assert.match(d, /default-src 'none'/);
  assert.doesNotMatch(d, /script-src/);
  assert.match(d, /<base target="_blank">/);
});

test('detects tracking-style remote images', () => {
  assert.equal(hasRemoteImages('<img src="https://t.example/p.gif">'), true);
  assert.equal(hasRemoteImages('<div style="background:url(https://x/y.png)">'), true);
  assert.equal(hasRemoteImages('<img src="data:image/png;base64,AAAA">'), false);
  assert.equal(hasRemoteImages('<p>hello</p>'), false);
});

test('cid pictures are swapped for their data', () => {
  assert.equal(inlineCids('<img src="cid:abc">', { abc: 'data:image/png;base64,AA' }), '<img src="data:image/png;base64,AA">');
  assert.equal(inlineCids('<img src="cid:zzz">', {}), '<img src="cid:zzz">');
});

test('a picture that is not known is blanked where a picture goes, never in the text', () => {
  const html = '<img src="cid:zzz"><img src=\'cid:y\'><div style="background:url(cid:q)"></div><td background="cid:b"></td><p>the code is cid:abc</p>';
  const out = inlineCids(html, { known: 'data:image/png;base64,AA' }, BLANK_PICTURE);
  assert.doesNotMatch(out, /src="cid:|src='cid:|url\(cid:|background="cid:/);
  assert.match(out, /<img src="data:image\/gif;base64,/);
  assert.match(out, /<p>the code is cid:abc<\/p>/);
  assert.equal(inlineCids('<img src="cid:KNOWN">', { known: 'data:x' }, BLANK_PICTURE), '<img src="data:x">');
});

test('plain text is escaped, linked and line-broken', () => {
  assert.equal(textToHtml('a <b> & https://x.no/p.\nok'), 'a &lt;b&gt; &amp; <a href="https://x.no/p">https://x.no/p</a>.<br>ok');
});

test('links open without access back to Post', () => {
  assert.match(stripDangerous('<a href="https://x">x</a>'), /<a rel="noopener noreferrer" href="https:\/\/x">/);
});

test('attachments that could run code are never opened with their own type', () => {
  for (const [t, n] of [['text/html', 'a.html'], ['image/svg+xml', 'a.svg'], ['application/octet-stream', 'x.HTML'], ['text/xml', 'a.xml'], ['application/x-sh', 'a.sh'], ['image/png', 'evil.svg'], ['application/javascript', 'a.js']]) {
    assert.equal(safeBlobType(t, n), 'application/octet-stream', `${t} ${n}`);
  }
  assert.equal(safeBlobType('application/pdf', 'a.pdf'), 'application/pdf');
  assert.equal(safeBlobType('image/jpeg; charset=x', 'a.jpg'), 'image/jpeg');
  assert.equal(safeBlobType('application/vnd.ms-excel', 'a.xls'), 'application/octet-stream');
});

test('the share sheet gets the real type of a file, except for what could run code', () => {
  assert.equal(shareType('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Brev.docx'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.equal(shareType('application/pdf; charset=binary', 'a.pdf'), 'application/pdf');
  assert.equal(shareType('image/heic', 'IMG_1.heic'), 'image/heic');
  assert.equal(shareType('image/svg+xml', 'x.svg'), 'application/octet-stream');
  assert.equal(shareType('text/html', 'side.html'), 'application/octet-stream');
  assert.equal(shareType('application/octet-stream', 'side.html'), 'application/octet-stream');
  assert.equal(shareType('', 'a.bin'), 'application/octet-stream');
  assert.equal(shareType('not a type', 'a.bin'), 'application/octet-stream');
  // what is opened from Post's own address is still limited to the few types that cannot run code
  assert.equal(safeBlobType('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Brev.docx'), 'application/octet-stream');
});

test('picture addresses are made loadable inside the frame', async () => {
  const { fixPictureUrls } = await import('./html.ts');
  assert.equal(fixPictureUrls('<img src="//cdn.x.no/a.png">'), '<img src="https://cdn.x.no/a.png">');
  assert.equal(fixPictureUrls("<img width=1 src='http://x.no/a.png'>"), "<img width=1 src='https://x.no/a.png'>");
  assert.equal(fixPictureUrls('<td style="background:url(//x.no/b.png)">'), '<td style="background:url(https://x.no/b.png)">');
  assert.equal(fixPictureUrls('<a href="http://x.no">l</a>'), '<a href="http://x.no">l</a>');
  assert.ok(hasRemoteImages('<img src="//x.no/a.png">'));
});

test('links in plain-text mail end where the address ends: not at a wrapping <> or quote, not at the sentence', () => {
  assert.equal(textToHtml('see <https://x.no/p> now'), 'see &lt;<a href="https://x.no/p">https://x.no/p</a>&gt; now');
  assert.equal(textToHtml('"https://x.no/q" ok'), '&quot;<a href="https://x.no/q">https://x.no/q</a>&quot; ok');
  assert.equal(textToHtml('a (https://x.no/a) b'), 'a (<a href="https://x.no/a">https://x.no/a</a>) b');
  assert.equal(textToHtml('wiki https://x.no/a_(b) ok'), 'wiki <a href="https://x.no/a_(b)">https://x.no/a_(b)</a> ok');
  assert.equal(textToHtml('https://x.no/a?x=1&y=2, ok.'), '<a href="https://x.no/a?x=1&amp;y=2">https://x.no/a?x=1&amp;y=2</a>, ok.');
  assert.equal(textToHtml('https://x.no/p?!'), '<a href="https://x.no/p">https://x.no/p</a>?!');
  assert.equal(textToHtml('just https:// here'), 'just https:// here');
});

test('hostile messages made of thousands of unfinished tags are handled in no time', () => {
  const nasty = ['<div style="display:none">'.repeat(30_000), '<style>'.repeat(40_000), '<!--'.repeat(40_000), '&#'.repeat(60_000), '<form '.repeat(40_000), '<img src='.repeat(40_000), '<img src="'.repeat(40_000), '<meta http-equiv='.repeat(40_000), '<script>'.repeat(40_000), 'url('.repeat(60_000)];
  // Each function on its own, with room for a slow machine: work that grows with the square of the input would take minutes here, not seconds.
  const each: Record<string, (h: string) => unknown> = {
    stripDangerous, hasRemoteImages, fixPictureUrls, isPictureMail, visibleText, countPictures,
    frameDocument: (h) => frameDocument(h, { remoteImages: false }),
  };
  for (const h of nasty) {
    for (const [name, f] of Object.entries(each)) {
      const t0 = Date.now();
      f(h);
      assert.ok(Date.now() - t0 < 3000, `${name} took ${Date.now() - t0} ms for ${h.slice(0, 12)}`);
    }
  }
});

test('the tag-by-tag reading keeps what it did: remote pictures found and fixed, meta refresh removed, other meta kept', () => {
  assert.equal(hasRemoteImages('<p><img alt="x" width=300 src="//cdn.x.no/a.png"></p>'), true);
  assert.equal(hasRemoteImages('<img src="cid:abc">'), false);
  assert.match(fixPictureUrls('<img alt="x" src="//cdn.x.no/a.png" srcset="//a/1.png 1x, http://a/2.png 2x">'), /src="https:\/\/cdn\.x\.no\/a\.png" srcset="https:\/\/a\/1\.png 1x, https:\/\/a\/2\.png 2x"/);
  assert.equal(stripDangerous('<meta http-equiv="refresh" content="0;url=https://e"><meta charset="utf-8"><p>x</p>'), '<meta charset="utf-8"><p>x</p>');
  assert.equal(stripDangerous('a<script>alert(1)'), 'a');
  assert.equal(stripDangerous('a<script>1</script>b<script>2</script>c'), 'abc');
});

test('the page for a message has the two boxes the frame needs to shrink a wide design, and no stretched spacer rule', () => {
  const d = frameDocument('<p>hi</p>', { remoteImages: false });
  assert.match(d, /<body><div id="pw"><div id="pwi"><p>hi<\/p><\/div><\/div><\/body>/);
  assert.doesNotMatch(d, /img\{[^}]*height:auto/);
});

test('while pictures are blocked they are not drawn as broken pictures; once allowed they are', () => {
  assert.match(frameDocument('<img src="https://a/x.png">', { remoteImages: false }), /img:not\(\[src\^="data:"\]\)\{visibility:hidden;max-height:48px!important\}/, 'a picture that is not shown leaves only a small gap');
  assert.doesNotMatch(frameDocument('<img src="https://a/x.png">', { remoteImages: true }), /visibility:hidden/);
});

test('visibleText: what a person would read', () => {
  assert.equal(visibleText('<style>p{color:red}</style><p>Hello&nbsp;<b>world</b> &amp; co</p><!-- hidden -->'), 'Hello world & co');
  assert.equal(visibleText('<div style="display:none">Preview line that nobody sees</div><p>Seen</p>'), 'Seen');
  assert.equal(visibleText('<span style="font-size:0px;">pre</span><p>Seen</p>'), 'Seen');
  assert.equal(visibleText('<p>a&#160;&#8203;&#x41;&zwnj;b</p>'), 'a A b'.replace('A b', 'Ab'));
  assert.equal(visibleText('&valueOf; &toString;'), '');
  assert.equal(visibleText('<head><title>t</title></head><body>x</body>'), 'x');
});

test('countPictures: real pictures count, tracking pixels and empty pictures do not, table backgrounds do', () => {
  assert.equal(countPictures('<img src="https://a/x.jpg" width="600">'), 1);
  assert.equal(countPictures('<img src="https://a/p.gif" width="1" height="1">'), 0);
  assert.equal(countPictures('<img src="https://a/p.gif" style="width:1px;height:1px">'), 0);
  assert.equal(countPictures('<img src="https://a/p.gif" width=2>'), 0);
  assert.equal(countPictures('<img width="100%" src="data:image/png;base64,AAAA">'), 1);
  assert.equal(countPictures('<img alt="x">'), 0);
  assert.equal(countPictures('<td background="https://a/bg.jpg">x</td>'), 1);
  assert.equal(countPictures('<div style="background:#fff url(https://a/b.png)">x</div>'), 1);
  assert.equal(countPictures('<img src="a.png" width="640"><img src="b.png" width="640">'), 2);
});

test('isPictureMail: a message that is a picture with a line or two of words', () => {
  assert.equal(isPictureMail('<a href="https://x"><img src="cid:a" width="640"></a>'), true);
  assert.equal(isPictureMail('<p>View in browser</p><table><tr><td><img src="https://a/1.jpg"></td></tr><tr><td><img src="https://a/2.jpg"></td></tr></table><p>Unsubscribe</p>'), true);
  assert.equal(isPictureMail('<div style="display:none">Big sale this weekend only for you and your friends, open now to see it all</div><img src="https://a/1.jpg" width="600">'), true);
  assert.equal(isPictureMail('<img src="https://a/1.jpg"><p>' + 'Dear customer, we are writing to tell you about our new prices. '.repeat(4) + '</p>'), false);
  assert.equal(isPictureMail('<p>Just words</p>'), false);
  assert.equal(isPictureMail('<p>Short</p><img src="https://t/p.gif" width="1" height="1">'), false);
  assert.equal(isPictureMail(''), false);
});

test('picture ids: written one way in the text and listed another way by Outlook, they still meet', () => {
  assert.equal(cidKey('<Logo@X.com>'), 'logo@x.com');
  assert.equal(cidKey('Logo%40X.com'), 'logo@x.com');
  assert.equal(cidKey('100%'), '100%'); // not valid encoding: kept as written
  assert.deepEqual([...cidRefs('<img src="cid:A%40b"><td background="cid:c1"><p style="x:url(cid:C2)">')].sort(), ['a@b', 'c1', 'c2']);
  assert.equal(inlineCids('<img src="cid:Logo%40X.com">', { 'logo@x.com': 'data:image/png;base64,AA' }), '<img src="data:image/png;base64,AA">');
  assert.equal(inlineCids('<img src="cid:Logo%40X.com">', {}, BLANK_PICTURE), `<img src="${BLANK_PICTURE}">`);
});

const OUTLOOK_WEB = '<div>Takk, det passer fint!</div><div id="appendonsend"></div><hr style="display:inline-block;width:98%" tabindex="-1"><div id="divRplyFwdMsg" dir="ltr"><font face="Calibri"><b>Fra:</b> Ola<br><b>Sendt:</b> mandag</font></div><div>Passer det på torsdag?</div>';
const GMAIL = '<div dir="ltr">Ja, vi kommer.</div><br><div class="gmail_quote"><div class="gmail_attr">Den man. 14. des. skrev Ola:</div><blockquote class="gmail_quote" style="margin:0 0 0 .8ex"><div>Kommer dere?</div></blockquote></div>';
const APPLE = '<div>Fint!</div><br><blockquote type="cite"><div>Den 14. des. 2026 kl. 10:00 skrev Ola:</div><br><blockquote type="cite"><div>Eldre melding</div></blockquote><div>Kommer dere?</div></blockquote>';

test('Outlook\'s quoted block folds away, from its "From:" line to the end', () => {
  const r = collapseQuoted(OUTLOOK_WEB);
  assert.match(r, /^<div>Takk, det passer fint!<\/div><details class="pq"><summary><\/summary><div id="appendonsend">/);
  assert.match(r, /Passer det på torsdag\?<\/div><\/details>$/);
  assert.equal(r.includes('Takk, det passer fint!'), true);
});

test('Gmail and Apple Mail blockquotes fold; one inside another is part of it, and the text around stays outside', () => {
  const g = collapseQuoted(GMAIL);
  assert.match(g, /Ja, vi kommer\./);
  assert.equal((g.match(/<details class="pq">/g) ?? []).length, 1);
  assert.match(g, /<details class="pq"><summary><\/summary><blockquote class="gmail_quote"[^>]*><div>Kommer dere\?<\/div><\/blockquote><\/details>/);
  const a = collapseQuoted(APPLE);
  assert.equal((a.match(/<details class="pq">/g) ?? []).length, 1);
  assert.match(a, /<\/blockquote><\/blockquote><\/details>|<\/blockquote><\/details>$/);
  assert.match(a, /Eldre melding/);
});

test('a message that is nothing but quotation, or has no quotation, is left exactly as it was', () => {
  const onlyQuote = '<blockquote type="cite"><div>Hele meldingen er sitert</div></blockquote>';
  assert.equal(collapseQuoted(onlyQuote), onlyQuote);
  assert.equal(collapseQuoted('<p>Ingen sitat her</p>'), '<p>Ingen sitat her</p>');
  const outlookOnlyQuote = '<hr><div id="divRplyFwdMsg"><b>From:</b> x</div><div>sitert</div>';
  assert.equal(collapseQuoted(outlookOnlyQuote), outlookOnlyQuote);
  assert.equal(collapseQuoted(''), '');
});

test('an unbalanced blockquote is left alone rather than swallowing the message', () => {
  const broken = '<p>Hei</p><blockquote>Aldri lukket<p>og mer tekst</p>';
  assert.equal(collapseQuoted(broken), broken);
});

test('a frame folds quotes only when asked, and the text of a plain reply folds its ">" lines', () => {
  assert.doesNotMatch(frameDocument(GMAIL, { remoteImages: false }), /class="pq"/);
  assert.match(frameDocument(GMAIL, { remoteImages: false, collapseQuotes: true }), /<details class="pq">/);
  const t = textToHtml('Takk!\n\nOla skrev:\n> Hei\n> Kommer du?\n\nMvh Maja', { collapseQuotes: true });
  assert.match(t, /Ola skrev:<details class="pq"><summary><\/summary>&gt; Hei<br>&gt; Kommer du\?<\/details><br>Mvh Maja/);
  assert.equal(textToHtml('Takk!\n> én linje', { collapseQuotes: true }).includes('<details'), false);
  assert.equal(textToHtml('> bare sitat\n> mer', { collapseQuotes: true }).includes('<details'), false);
  assert.equal(textToHtml('Takk!\n> a\n> b').includes('<details'), false);
});

const html = (content: string) => ({ contentType: 'html' as const, content }), text = (content: string) => ({ contentType: 'text' as const, content });

test('the words of a message keep their lines and paragraphs', () => {
  assert.equal(readText(html('<style>p{color:red}</style><p>Hei <b>Ola</b>!</p>\n   <p>Vi m&oslash;tes kl.&nbsp;10,\n ved <a href="https://x">inngangen</a>.</p><div>Hilsen</div><div>Maja</div>')), 'Hei Ola!\n\nVi møtes kl. 10, ved inngangen.\n\nHilsen\nMaja');
  assert.equal(readText(html('<div>En</div><div><br></div><div><br></div><div>To<br>Tre</div>')), 'En\n\nTo\nTre');
  assert.equal(readText(html('<p class="MsoNormal">Hei</p><p class="MsoNormal">&nbsp;</p><p class="MsoNormal">Se vedlegg.</p><p class="MsoNormal">Per</p>')), 'Hei\n\nSe vedlegg.\nPer');
  assert.equal(readText(html('<h1>Liste</h1><ul><li>Melk</li><li>Brød</li></ul><table><tr><td>Sum</td><td>100</td></tr><tr><td>Mva</td><td>25</td></tr></table>')), 'Liste\n\n• Melk\n• Brød\n\nSum 100\nMva 25');
  assert.equal(readText(html('<div style="display:none">Les mer her</div><p>Synlig</p><!-- ikke dette -->')), 'Synlig');
  assert.equal(readText(text('Hei\r\n\r\n\r\n\r\nHa det  bra\r\n')), 'Hei\n\nHa det bra');
  assert.equal(readText(html('')), '');
});

test('only what is new in a reply is read, whichever program wrote it', () => {
  assert.equal(readText(html(OUTLOOK_WEB), true), 'Takk, det passer fint!');
  assert.equal(readText(html(GMAIL), true), 'Ja, vi kommer.');
  assert.equal(readText(html(APPLE), true), 'Fint!');
  assert.match(readText(html(OUTLOOK_WEB)), /Takk, det passer fint!\s+Fra: Ola\nSendt: mandag\nPasser det på torsdag\?/);
  assert.equal(readText(text('Takk!\n\nDen 14. des. skrev Ola:\n> Hei\n> Kommer du?\n'), true), 'Takk!');
  assert.equal(readText(text('Fint.\r\n\r\n-----Opprinnelig melding-----\r\nFra: Ola\r\nHei\r\n'), true), 'Fint.');
  assert.equal(readText(text('> bare sitat'), true), '> bare sitat', 'nothing but quotation is given whole');
  assert.equal(readText(html('<blockquote>bare sitat</blockquote>'), true), 'bare sitat');
  assert.equal(readText(html('<p>Ola wrote a long list:</p>'), true), 'Ola wrote a long list:', 'nothing was quoted, so nothing is taken away');
});

test('taking the tags out quickly gives exactly what the plain pattern gives', () => {
  const bits = ['<', '>', '<p>', '</p>', '<br', 'a', ' ', '\n', '$&', '"', 'x'.repeat(1998), 'x'.repeat(1999), 'x'.repeat(2000)];
  let seed = 7;
  const next = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let i = 0; i < 4000; i++) {
    const s = Array.from({ length: next(14) }, () => bits[next(bits.length)]).join(''), by = i % 2 ? ' ' : '';
    assert.equal(withoutTags(s, by), s.replace(/<[^>]{0,2000}>/g, by));
  }
});

test('folding stays fast on hostile input', () => {
  const t0 = Date.now();
  collapseQuoted('<blockquote>'.repeat(50_000)); collapseQuoted('<blockquote>x</blockquote>'.repeat(30_000)); collapseQuoted('<div id="divRplyFwdMsg"'.repeat(30_000)); collapseQuoted('<hr '.repeat(40_000));
  textToHtml('> a\n'.repeat(60_000), { collapseQuotes: true });
  for (const x of ['<', '<p', '<br', '</p>', '&', '> a\n', '<div style="', '\n \n', 'wrote ']) { readText(html(x.repeat(100_000)), true); readText(text(x.repeat(100_000)), true); }
  assert.ok(Date.now() - t0 < 4000, `took ${Date.now() - t0} ms`);
});

test('a tracking pixel alone is no reason to say that pictures are blocked; a real picture is', () => {
  assert.equal(hasRemoteImages('<p>Hei</p><img src="https://t.example/p.gif" width="1" height="1">'), false);
  assert.equal(hasRemoteImages('<img src="https://t.example/p.gif" style="width:1px;height:1px">'), false);
  assert.equal(hasRemoteImages('<img src="https://t.example/p.gif" width=2>'), false);
  assert.equal(hasRemoteImages('<img src="https://t.example/p.gif" width="1" height="1"><img src="https://cdn.example/banner.jpg" width="600">'), true);
  assert.equal(hasRemoteImages('<img src="https://cdn.example/a.png">'), true);
  assert.equal(hasRemoteImages('<div style="background:url(https://x.example/bg.png)">x</div>'), true);
});
