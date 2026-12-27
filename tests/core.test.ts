import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, parseFeedDate, htmlToText, cleanUrl } from '../lib/feed.ts';
import { sameStory, sortCategory, isOutOfScope, findPlaces } from '../lib/sort.ts';
import { findProblem, findNumbers, splitSentences, ADVICE } from '../lib/check.ts';
import { supabaseUrl } from '../lib/env.ts';

const now = new Date('2026-12-27T12:00:00Z');

test('dates: each publisher format, with IST where no zone is given', () => {
  const iso = (s: string) => parseFeedDate(s, now).toISOString();
  assert.equal(iso('Fri, 25 Dec 2026 22:23:12 +0530'), '2026-12-25T16:53:12.000Z'); // Business Standard
  assert.equal(iso('Fri, 25 Dec 2026 17:00:00'), '2026-12-25T11:30:00.000Z');       // RBI
  assert.equal(iso('26 Oct, 2026 +0530'), '2026-10-25T18:30:00.000Z');              // SEBI
  assert.equal(iso('26-Dec-2026 19:38:39'), '2026-12-26T14:08:39.000Z');            // NSE
  assert.equal(iso('Sat, 26 Dec 2026 10:00:00 GMT'), '2026-12-26T10:00:00.000Z');   // BBC
  assert.equal(iso('2026-12-26T10:00:00+05:30'), '2026-12-26T04:30:00.000Z');
  assert.equal(iso(''), now.toISOString());
  assert.equal(iso('Fri, 25 Dec 2030 10:00:00 GMT'), now.toISOString());
});

test('text cleaning keeps every word and figure', () => {
  assert.equal(htmlToText('<p>Rates &amp; yields rose to &#8377;1,200.50 crore</p><p>Loans <b>fell</b>.</p>'), 'Rates & yields rose to ₹1,200.50 crore\n\nLoans fell.');
  assert.equal(htmlToText('Growth was < 5% and > 3%'), 'Growth was < 5% and > 3%');
  assert.equal(htmlToText('<script>alert(1)</script>Safe'), 'Safe');
});

test('feeds: RSS with CDATA, escaped markup, Atom and NSE filings', () => {
  const rss = `<?xml version="1.0"?><rss><channel><item><title><![CDATA[Bank &#8220;profit&#8221; up]]></title><link>https://x.com/markets/a_1.html?utm_source=rss</link>
    <description>&lt;p&gt;Up 5% &amp;amp; more&lt;/p&gt;</description><pubDate>Fri, 25 Dec 2026 17:00:00</pubDate></item></channel></rss>`;
  const [a] = parseFeed(rss, { publisher: 'X', now });
  assert.equal(a.headline, 'Bank “profit” up');
  assert.equal(a.body, 'Up 5% & more');
  assert.equal(a.url, 'https://x.com/markets/a_1.html');
  const [n] = parseFeed(`<rss><channel><item><title>ABC Limited</title><link>https://nse/x.pdf</link><description>ABC Limited has informed the Exchange about a plant|SUBJECT: General Updates</description><pubDate>26-Dec-2026 19:38:39</pubDate></item></channel></rss>`, { publisher: 'NSE', perFiling: true, now });
  assert.equal(n.headline, 'ABC Limited: General Updates');
  assert.equal(n.body, 'ABC Limited has informed the Exchange about a plant');
  const [e] = parseFeed(`<feed><entry><title>T</title><link rel="alternate" href="https://y.com/1"/><summary>S</summary><updated>2026-12-26T10:00:00Z</updated></entry></feed>`, { publisher: 'Y', now });
  assert.equal(e.url, 'https://y.com/1');
  assert.throws(() => parseFeed('<html><body>Access denied</body></html>', { publisher: 'Z' }));
  assert.equal(cleanUrl('javascript:alert(1)'), null);
});

test('sorting uses the publisher section first', () => {
  const s = (url: string, headline = 'x') => sortCategory({ url, headline, body: '', section: null }).category;
  assert.equal(s('https://www.business-standard.com/markets/ipo/straive-files-papers-1.html'), 'markets');
  assert.equal(s('https://economictimes.indiatimes.com/industry/energy/oil-gas/crude-1.cms'), 'energy');
  assert.equal(s('https://economictimes.indiatimes.com/news/economy/policy/x-1.cms'), 'economy');
  assert.equal(s('https://x.com/story/1', 'India GDP growth at 7%'), 'economy');
  assert.equal(s('https://x.com/story/1', 'A quiet day in town'), null);
  assert.ok(isOutOfScope('https://www.livemint.com/sports/cricket-news/x.html'));
  assert.ok(!isOutOfScope('https://x.com/companies/transport-firm-sports-new-logo.html'));
  assert.deepEqual(findPlaces('US tariffs hit Indian exports', true), ['India', 'United States']);
});

test('grouping joins the same event and keeps lookalikes apart', () => {
  assert.ok(sameStory('Meridian Motors pushes battery plant start to 2029', 'Meridian Motors delays battery plant start to 2029'));
  assert.ok(sameStory('Straive files papers for ₹3,000 cr IPO', 'Straive files draft papers for Rs 3,000 crore IPO'));
  assert.ok(!sameStory('Infosys Q3 net profit rises 5%', 'Wipro Q3 net profit rises 5%'));
  assert.ok(!sameStory('HDFC Bank Q3 profit rises 10%', 'ICICI Bank Q3 profit rises 10%'));
  assert.ok(!sameStory('RBI cuts repo rate by 25 bps', 'RBI holds repo rate at 6%'));
  assert.ok(!sameStory('Notice number one from the valley office', 'Notice number two from the valley office', true));
  assert.ok(!sameStory('Sensex rises 500 points, Nifty above 26,000', 'Sensex falls 500 points, Nifty below 26,000'));
});

const P = [
  { id: 1, articleId: 'a', publisher: 'L', text: 'Meridian Motors will begin production at its battery cell plant in 2029 instead of 2028, the company said.' },
  { id: 2, articleId: 'a', publisher: 'L', text: 'The project costs ₹3,000 crore and margins fell 2.50 per cent in December.' },
];
const fact = (text: string, sources = [1, 2]) => findProblem({ text, label: 'fact', sources }, P);

test('planted errors are caught', () => {
  const planted = [
    'Production starts in 2030.', 'The project costs ₹3,500 crore.', 'The project costs ₹3,000 lakh.', 'The project costs ₹30,000 crore.',
    'Margins fell 2.6 per cent.', 'Margins fell 25 per cent.', 'Margins fell 2.5 basis points.', 'Margins fell in November.', 'The plan moved from 2027 to 2029.',
    'The company said Tesla will supply it.', 'The plant opens on Monday.', 'It will build three plants.', 'The cost is ₹3 crore.', 'The cost is 3000 billion.',
    'Margins fell for the third month.', 'The company, based in Pune, delayed it.', 'Costs doubled.', 'Production moves to 2,029 units and 40 lines.',
  ];
  for (const t of planted) assert.ok(fact(t), `missed: ${t}`);
  assert.ok(findProblem({ text: 'Production starts in 2029.', label: 'fact', sources: [] }, P), 'fact without a source');
  assert.ok(findProblem({ text: 'Production starts in 2029.', label: 'fact', sources: [9] }, P), 'fact with an invented source');
});

test('true statements pass', () => {
  for (const t of ['Production moves from 2028 to 2029.', 'The project costs Rs 3000 crore.', 'Margins fell 2.5% in December.', 'The cost is ₹3,000 cr.', 'Meridian Motors delayed its plant.'])
    assert.equal(fact(t), null, t);
  assert.equal(findProblem({ text: 'Rivals such as Tesla may gain time.', label: 'analysis', sources: [] }, P), null);
  assert.ok(findProblem({ text: 'Costs may rise 12%.', label: 'forecast', sources: [] }, P), 'invented figure in a forecast');
});

test('helpers', () => {
  assert.deepEqual(findNumbers('Q3 profit rose 5% to ₹1,20,000 crore on 5G').map((n) => n.text), ['5 %', '120000 crore']);
  assert.deepEqual(splitSentences('Rs. 500 crore was raised by Mr. Rao. It will expand. "Good," he said.').length, 3);
  assert.ok(ADVICE.test('Should I buy Infosys shares?'));
  assert.ok(ADVICE.test('Which stocks are good to buy now'));
  assert.ok(!ADVICE.test('Why did Kaveri Foods buy two brands?'));
});

test('Supabase address: common copy mistakes are corrected', () => {
  const id = 'abcdefghijklmnopqrst', good = `https://${id}.supabase.co`;
  for (const s of [good, `${good}/`, ` ${good} `, `"${good}"`, `${good}/rest/v1/`, `${id}.supabase.co`, id, `https://supabase.com/dashboard/project/${id}`, `https://supabase.com/dashboard/project/${id}/settings/api`])
    assert.equal(supabaseUrl(s), good, s);
  for (const s of ['', undefined, 'https://supabase.com/dashboard/org/x', 'https://nuspaper.vercel.app', 'nuspaper', 'https://nuspaper.supabase.co']) assert.equal(supabaseUrl(s), null, String(s));
});

import { robotsAllow, languageOf, readPage, toBlocks, blockText, photoUrl } from '../lib/page.ts';
const para = (n: number) => `Meridian Motors said on Friday that item number ${n} of its plan would move ahead as the board had agreed, and officials added more detail about costs, staff and timing.`;
const article = (body: string, head = '') => `<!doctype html><html><head><title>T</title>${head}</head><body><nav><a href="/">Home</a><a href="/m">Markets</a></nav><div class="share"><img src="/logo.png"></div><article><h1>Big headline</h1>${body}</article><aside><h3>More</h3><a href="/x">Another story</a></aside><footer>Copyright 2026</footer></body></html>`;

test('robots.txt rules are followed', () => {
  const r = 'User-agent: *\nDisallow: /premium/\nAllow: /premium/free/\nDisallow: /*?print=\n\nUser-agent: BadBot\nUser-agent: OtherBot\nDisallow: /';
  assert.ok(robotsAllow(r, '/markets/a.html'));
  assert.ok(!robotsAllow(r, '/premium/a.html'));
  assert.ok(robotsAllow(r, '/premium/free/a.html'));
  assert.ok(!robotsAllow(r, '/a.html?print=1'));
  assert.ok(!robotsAllow('User-agent: NuspaperReader\nDisallow: /\n\nUser-agent: *\nAllow: /', '/a'));
  assert.ok(!robotsAllow('User-agent: *\nDisallow: /', '/a'));
  assert.ok(robotsAllow('', '/a'));
});

test('language: Hindi and others are told apart from English', () => {
  assert.equal(languageOf('प्रधानमंत्री ने नई योजना का शुभारंभ किया'), 'hi');
  assert.equal(languageOf('The scheme, called प्रगति, will cover 50 districts across India this year'), 'en');
  assert.equal(languageOf('தமிழ்நாடு அரசு அறிவிப்பு'), 'ta');
  assert.equal(languageOf('GDP grows 7%'), 'en');
});

test('a complete article is read with its photo, headings, list and table', () => {
  const p = readPage(article(`<figure><img data-src="/img/plant-1200x800.jpg" src="data:image/gif;base64,x" width="1200"><figcaption>The plant site. Photo: PTI</figcaption></figure>
    <p>${para(1)}</p><p>${para(2)}</p><h2>What it costs</h2><p>${para(3)} It cost &#8377;1,200.50 crore.</p><p>Also read: Five stocks to watch</p>
    <table><tr><th>Year</th><th>Output</th></tr><tr><td>2028</td><td>10</td></tr></table><ul><li>First point about supply</li><li>Second point about demand</li></ul><p>${para(4)}</p><p>${para(5)}</p>`,
    '<meta property="og:image" content="http://x.com/img/plant.jpg"><script type="application/ld+json">{"@type":"NewsArticle","author":{"name":"A Reporter"},"isAccessibleForFree":true}</script>'), 'https://x.com/a.html', { headline: 'Big headline' });
  assert.equal(p.state, 'full');
  const text = blockText(p.blocks);
  for (let i = 1; i <= 5; i++) assert.ok(text.includes(para(i)), `paragraph ${i}`);
  assert.ok(text.includes('₹1,200.50 crore'));
  assert.ok(!/Also read|Copyright|Another story|Big headline/.test(text), text);
  assert.equal(p.image, 'https://x.com/img/plant-1200x800.jpg');
  assert.equal(p.caption, 'The plant site. Photo: PTI');
  assert.equal(p.author, 'A Reporter');
  assert.deepEqual(p.blocks.map((b) => b.t), ['p', 'p', 'h', 'p', 'table', 'li', 'li', 'p', 'p']);
});

test('subscriber-only articles are left alone', () => {
  const body = [1, 2, 3, 4, 5, 6].map((n) => `<p>${para(n)}</p>`).join('');
  const p = readPage(article(body, `<script type="application/ld+json">{"@type":"NewsArticle","isAccessibleForFree":"False","articleBody":"secret text"}</script>`), 'https://x.com/a');
  assert.equal(p.state, 'paywall');
  assert.equal(p.blocks.length, 0);
  assert.equal(readPage(article(`<p>${para(1)}</p><p>${para(2)}</p><div>Subscribe to continue reading this story</div>`), 'https://x.com/a').state, 'paywall');
  assert.equal(readPage(article('<p>Too short to be a story, though it is still long enough to be found by the reader.</p>'), 'https://x.com/a').state, 'summary');
});

test('a short report counts as whole when it says more than the feed', () => {
  const html = article(`<p>${para(1)}</p><p>${para(2)}</p>`);
  assert.equal(readPage(html, 'https://x.com/a', { feedWords: 12 }).state, 'full');
  assert.equal(readPage(html, 'https://x.com/a', { feedWords: 55 }).state, 'summary');
});

test('text drawn by scripts is taken from the open article data', () => {
  const p = readPage(`<html><head><script type="application/ld+json">${JSON.stringify({ '@type': 'NewsArticle', articleBody: [1, 2, 3, 4, 5, 6].map(para).join(' ') })}</script></head><body><div id="root"></div></body></html>`, 'https://x.com/a');
  assert.equal(p.state, 'full');
  assert.ok(blockText(p.blocks).includes(para(6)));
});

test('official pages: Hindi is spotted and the English link found', () => {
  const p = readPage(`<html><body><div class="innner-page-main-about-us-content-right-part"><div>Read this release in: <a href="/PressReleasePage.aspx?PRID=9">English</a></div><p>${'प्रधानमंत्री ने आज नई योजना का शुभारंभ किया और किसानों को संबोधित किया। '.repeat(6)}</p></div></body></html>`, 'https://pib.gov.in/PressReleasePage.aspx?PRID=1', { official: true });
  assert.equal(p.language, 'hi');
  assert.equal(p.englishUrl, 'https://pib.gov.in/PressReleasePage.aspx?PRID=9');
});

test('photos: logos are skipped, publisher photos kept', () => {
  assert.equal(photoUrl('https://x.com/images/logo.png', 'https://x.com'), null);
  assert.equal(photoUrl('https://bsmedia.business-standard.com/_media/bs/img/article/default/1261225/full-126122500821.jpg', 'https://x.com'), 'https://bsmedia.business-standard.com/_media/bs/img/article/default/1261225/full-126122500821.jpg');
  assert.equal(photoUrl('//cdn.x.com/a.jpg', 'https://x.com'), 'https://cdn.x.com/a.jpg');
  assert.deepEqual(toBlocks('Rate table<br>Overnight 5.25<br><br>Call 5.10', 'https://x.com').map((b) => 'x' in b && b.x), ['Rate table', 'Overnight 5.25', 'Call 5.10']);
});

test('a figure must carry the same unit as the source', () => {
  const p = (text: string) => [{ id: 1, articleId: 'a', publisher: 'P', text }];
  const f = (text: string) => ({ text, label: 'fact' as const, sources: [1] });
  assert.ok(findProblem(f('Output fell 12%.'), p('Output will reach 12 gigawatt hours.')));
  assert.equal(findProblem(f('Growth may be 5 per cent.'), p('Growth of 5 to 6 per cent is expected.')), null);
  assert.equal(findProblem(f('Sales grew 12%.'), p('Growth (%)  2026\nSales  12')), null);
  assert.equal(findProblem(f('It cost ₹6,800 crore.'), p('It cost Rs 6,800 crore.')), null);
});

test('photos: placeholders are seen through and credit lines go with the photo', () => {
  const body = [1, 2, 3, 4, 5].map((n) => `<p>${para(n)}</p>`).join('');
  const lead = [
    '<div><picture><source srcset="https://i.x.com/L_1200/iStock-1.jpg"><img src="https://i.x.com/1x1_spacer.png"></picture></div>',
    '<div><img src="data:image/gif;base64,R0" data-lazy="https://i.x.com/L_1200/iStock-1.jpg"></div>',
    '<div><img src="data:image/gif;base64,R0"><noscript><img src="https://i.x.com/L_1200/iStock-1.jpg"></noscript></div>',
  ];
  for (const l of lead) {
    const p = readPage(article(`${l}<p>Photo Credit: iStock</p>${body}`), 'https://x.com/a');
    assert.equal(p.image, 'https://i.x.com/L_1200/iStock-1.jpg', l);
    assert.equal(p.caption, 'Photo Credit: iStock', l);
    assert.ok(!/Photo Credit/.test(blockText(p.blocks)), l);
    assert.ok(blockText(p.blocks).includes(para(5)));
  }
  assert.ok(blockText(readPage(article(`<p>Photo Credit: iStock</p>${body}`), 'https://x.com/a').blocks).startsWith('Photo Credit'));
  for (const u of ['silicon-valley-office.jpg', 'facebook-headquarters.jpg', 'google-pixel-10.jpg', 'whatsapp-app-user.jpg', 'iStock-55.jpg']) assert.ok(photoUrl(`https://i.x.com/${u}`, 'https://x.com'), u);
  for (const u of ['site-logo.png', 'default.jpg', '1x1_spacer.png', 'whatsapp.png', 'facebook-icon.png', 'a.svg', 'logo-120x60.png']) assert.equal(photoUrl(`https://i.x.com/${u}`, 'https://x.com'), null, u);
});

import { compose, describe as describePage, joinLines, joinPages, toPage, arrangeByLayout, type Item, type Part } from '../lib/print.ts';
const column = (x: number, y: number, lines: string[], size = 9): Item[] => lines.map((s, i) => ({ s, x: x + (/^\s/.test(s) ? 9 : 0), y: y + i * size * 1.15, w: 130 - (/^\s/.test(s) ? 9 : 0), size }));
const part = (o: Partial<Part>): Part => ({ headline: [], deck: [], byline: [], body: [], captions: [], photo: 0, graphic: [], section: 'economy', importance: 3, continues_on: 0, continued_from: 0, ...o });

test('print: words split at line ends are rejoined, real hyphens stay', () => {
  assert.equal(joinLines(['The house-', 'holds cut long-', 'term debt']), 'The households cut long-term debt');
  assert.equal(joinLines(['a pre-', 'mium'], new Set(['premium'])), 'a premium');
});
test('print: columns are kept apart, joined in order, and continue across pages', () => {
  const words = 'Lenders said the change would take effect soon and costs may rise for small firms'.split(' ');
  const filler = (n: number) => Array.from({ length: n }, (_, i) => `${words.slice(i % 6, (i % 6) + 6).join(' ')}`);
  const one = toPage({ n: 1, w: 600, h: 800, photos: [], items: [{ s: 'Repo rate held at 5.25%', x: 30, y: 90, w: 270, size: 26, bold: true }, ...column(30, 110, ['Alpha begins the story here and', ...filler(8), 'and this column ends on the']), ...column(171, 110, ['next column in the same line.', ' New paragraph starts with this', ...filler(8), 'Continued on page 3'])] });
  const h = one.blocks.find((b) => b.size > 20)!, cols = one.blocks.filter((b) => b.words > 20).sort((a, b) => a.x - b.x);
  assert.equal(cols.length, 2);
  const a = compose(one, { articles: [part({ headline: [h.id], body: [...cols.map((c) => c.id), 999, cols[0].id] })], not_news: [] }, new Set());
  assert.equal(a.articles.length, 1);
  assert.equal(a.articles[0].headline, 'Repo rate held at 5.25%');
  const text = a.articles[0].blocks.map((b) => ('x' in b ? b.x : ''));
  assert.ok(text[0].includes('this column ends on the next column in the same line.'), text[0]);
  assert.ok(text[1].startsWith('New paragraph starts'));
  assert.equal(a.articles[0].continuesOn, 3);
  assert.ok(!text.join(' ').includes('Continued'));
  assert.equal(joinPages([a.articles[0], { ...a.articles[0], page: 3, headline: 'Repo rate', continuedFrom: 1, continuesOn: 0, blocks: [{ t: 'p', x: 'The end of it.' }], words: 4 }]).length, 1);
  assert.ok(describePage(one).length < 1200);
  assert.equal(arrangeByLayout(one).articles.length, 1);
});

import { isDue } from '../lib/due.ts';
import { keyWords } from '../lib/sort.ts';
test('morning notification: once a day, after the chosen time, never hours late', () => {
  const at = (t: string) => new Date(`2026-12-28T${t}:00+05:30`);
  assert.equal(isDue('07:00', null, at('06:59')), false);
  assert.equal(isDue('07:00', null, at('07:20')), true);
  assert.equal(isDue('07:00', '2026-12-28', at('07:50')), false);
  assert.equal(isDue('07:00', '2026-12-27', at('07:20')), true);
  assert.equal(isDue('07:00', null, at('11:30')), false);
  assert.equal(isDue('', null, at('07:20')), false);
});
test('timeline words: names are told apart from ordinary words', () => {
  assert.deepEqual(keyWords('Chip design firm Tarang to hire 1,200 engineers in Pune').names, ['Tarang', 'Pune']);
  assert.ok(keyWords('RBI holds repo rate').names.includes('RBI'));
  assert.deepEqual(keyWords('Prices ease for a third month').names, []);
});

// ---------------------------------------------------------------- papers whose text cannot be copied
import * as ocr from '../lib/print-ocr.ts';
const print = (words: string[], font = 'F') => { const codes = new Map<string, number>(); let x = 0; const at: { s: string; x: number; w: number }[] = []; const glyphs = words.flatMap((s) => { const from = x; const out = [...s].map((c) => { if (!codes.has(c)) codes.set(c, codes.size + 1); const g = { font, code: codes.get(c)!, x, y: 100, w: 6, size: 12, bold: false, known: '' }; x += 6; return g; }); at.push({ s, x: from, w: x - from }); x += 4; return out; }); return { glyphs, at }; };
const line = (at: { s: string; x: number; w: number }[], conf = 90) => ({ base: 100, size: 10, words: at.map((a) => ({ ...a, y: 90, h: 12, conf })) });
test('scrambled letters are decoded by voting, so one misread word does not matter', () => {
  const words = 'the bank said the rate cut in the state had been sent to the board and the bank'.split(' ');
  const { glyphs, at } = print(words);
  assert.equal(ocr.isScrambled([...glyphs, ...glyphs, ...glyphs, ...glyphs, ...glyphs, ...glyphs]), true);
  const seen = line(at.map((a, i) => (i === 1 ? { ...a, s: 'bonk' } : a))), runs = ocr.toRuns(glyphs), votes: ocr.Votes = new Map();
  ocr.vote(runs, [seen], votes);
  assert.equal(ocr.decode(runs, ocr.alphabet(votes), [seen]).map((i) => i.s.trim()).join(' '), words.join(' '));
});
test('a letter nobody can read is shown as □, never dropped', () => {
  const { glyphs } = print(['2028']);
  const runs = ocr.toRuns(glyphs), letters = new Map([['F|1', '2'], ['F|2', '0']]);
  assert.equal(ocr.decode(runs, letters, [])[0].s.trim(), '202□');
});
test('a rare letter is settled from the word read at the same place', () => {
  const { glyphs, at } = print(['Vaishnaw']);
  const runs = ocr.toRuns(glyphs), letters = new Map([...'aishnw'].map((c, i) => [`F|${i + 2}`, c]));
  ocr.settle(runs, [line([{ ...at[0], s: '“Vaishnaw' }])], letters);
  assert.equal(letters.get('F|1'), 'V');
});
test('a whole line settles letters only when what is already known agrees', () => {
  const { glyphs } = print(['JSW', 'India']);
  const runs = ocr.toRuns(glyphs), votes: ocr.Votes = new Map([...'JSIndia'].filter((c, i, a) => a.indexOf(c) === i).map((c) => { const i = [...new Set('JSWIndia')].indexOf(c) + 1; return [`F|${i}`, new Map([[c, 3]])]; }));
  ocr.voteRow(runs, 'QXZ Paris', 95, votes); assert.equal(votes.has('F|3'), false);
  ocr.voteRow(runs, 'JSWIndia', 40, votes); assert.equal(ocr.alphabet(votes).get('F|3'), 'W');
});
test('joined words are split only into words the paper uses, and columns are kept apart', () => {
  const w = (s: string, x: number, conf = 90) => ({ s, x, y: 0, w: s.length * 5, h: 10, conf });
  const lines = [{ base: 10, size: 10, words: [w('company', 0), w('agreed', 50), w('company', 100), w('agreed', 150)] }, { base: 30, size: 10, words: [w('agreedtothecompany', 0, 70), w('Sitharaman', 110, 70)] }];
  ocr.splitJoined([lines]);
  assert.deepEqual(lines[1].words.map((x) => x.s), ['agreed to the company', 'Sitharaman']);
  assert.equal(ocr.linesToItems([{ base: 10, size: 10, words: [w('left', 0), w('right', 200)] }]).length, 2);
});
test('percentages, years and ages never gain a rupee sign', async () => {
  const w = (s: string) => ({ s, x: 20, y: 5, w: 40, h: 12, conf: 90 });
  const lines = ['41.7%', '2028', '31-year-old', '₹500'].map((s) => ({ base: 15, size: 10, words: [w(s)] }));
  const n = await ocr.restoreRupees(lines, { px: new Uint8Array(100 * 30).fill(255), W: 100, H: 30, channels: 1 }, 100, async () => ({ s: '0', conf: 99 }));
  assert.equal(n, 0); assert.deepEqual(lines.map((l) => l.words[0].s), ['41.7%', '2028', '31-year-old', '₹500']);
});

// ---------------------------------------------------------------- finish the paper
import * as streak from '../lib/streak.ts';
test('a newspaper day ends at 4 am in India', () => {
  assert.equal(streak.paperDay(new Date('2026-12-27T19:00:00Z')), '2026-12-27'); // 12.30 am on the 28th
  assert.equal(streak.paperDay(new Date('2026-12-27T22:29:00Z')), '2026-12-27');
  assert.equal(streak.paperDay(new Date('2026-12-27T22:31:00Z')), '2026-12-28');
});
test('one missed day a week is a rest day, a second one ends the streak', () => {
  const days = (...d: number[]) => new Set(d.map((n) => `2026-12-${String(n).padStart(2, '0')}`)); // the 21st is a Monday
  assert.equal(streak.streakOf(days(21, 22, 24, 25), '2026-12-25').days, 4);
  assert.equal(streak.streakOf(days(21, 23, 25), '2026-12-25').days, 1);
  assert.equal(streak.streakOf(days(26, 28), '2026-12-28').days, 2); // Sunday rests
  assert.equal(streak.streakOf(days(26, 29), '2026-12-29').days, 2 ); // Sunday, then Monday of a new week
  assert.equal(streak.streakOf(days(24, 25), '2026-12-26').days, 2); // today is still open
  assert.equal(streak.streakOf(days(), '2026-12-26').days, 0);
  assert.equal(streak.streakOf(days(1, 2, 3, 25), '2026-12-25').best, 3);
  assert.deepEqual(streak.weekOf(days(22, 24), '2026-12-25').map((d) => d.state), ['before', 'done', 'rest', 'done', 'open', 'ahead', 'ahead']);
});
test('the five stories come from different sections first', () => {
  const s = (n: number, category: string) => ({ n, category });
  assert.deepEqual(streak.pickFive([s(1, 'a'), s(2, 'a'), s(3, 'b'), s(4, 'a'), s(5, 'c'), s(6, 'b')]).map((x) => x.n), [1, 3, 5, 2, 6]);
});
