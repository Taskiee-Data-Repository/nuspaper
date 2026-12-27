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
