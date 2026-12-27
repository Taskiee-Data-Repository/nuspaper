// Sorting and grouping without AI.

const PATHS: [RegExp, string][] = [
  [/\/(startups?|small-biz|entrepreneurship|sme)(\/|-|$)/, 'startups'],
  [/\/(jobs?|careers?|hr|workplace)(\/|-|$)/, 'careers'],
  [/\/(energy|oil-?-?gas|power|renewables?|environment|climate[a-z-]*|sustainability)(\/|-|$)/, 'energy'],
  [/\/(markets?|stocks?|ipos?|mutual-funds?|mf|commodities|commodity|forex|bonds?|stock-market-news)(\/|-|$)/, 'markets'],
  [/\/(economy|economy-policy|finance|policy|budget|money-and-banking|banking)(\/|-|$)/, 'economy'],
  [/\/(technology|tech|info-tech|ai|gadgets|internet)(\/|-|$)/, 'technology'],
  [/\/(world-news|world|international|us-news|geopolitics)(\/|-|$)/, 'global'],
  [/\/(auto|industry|industries|infrastructure|pharma[a-z-]*|healthcare|logistics|agri-business|manufacturing)(\/|-|$)/, 'industry'],
  [/\/(companies|company|corporate|company-news|earnings)(\/|-|$)/, 'business'],
  [/\/(politics|india-news|national|elections?|law|legal|india)(\/|-|$)/, 'public'],
];
const SKIP = /\/(sports?|cricket|ipl|entertainment|movies?|lifestyle|life-style|astrology|horoscope|web-stories|photos?|videos?|podcasts?|travel|fashion|food|health-fitness|panache|crossword|games?|recipes?)(\/|-|$)/;

const WORDS: [RegExp, string][] = [
  [/\b(startup|start-up|seed round|series [a-f]\b|venture capital|angel investor|unicorn)/i, 'startups'],
  [/\b(ipo|sensex|nifty|share price|shares? (rise|fall|jump|gain|slip|surge|drop)|stocks? to (watch|buy)|bond yields?|rupee (falls|rises|slips|gains|settles)|gold price|mutual funds?)\b/i, 'markets'],
  [/\b(gdp|inflation|cpi|wpi|repo rate|fiscal deficit|monetary policy|gst|income tax|union budget|current account|forex reserves|iip)\b/i, 'economy'],
  [/\b(crude|oil prices?|natural gas|lng|solar|wind power|renewables?|coal|electricity|green hydrogen|carbon emissions?|climate)\b/i, 'energy'],
  [/\b(hiring|layoffs?|jobs? data|unemployment|labour codes?|salary|salaries|workforce|epfo|apprentice)\b/i, 'careers'],
  [/\b(artificial intelligence|\bAI\b|semiconductors?|chipmakers?|cyber ?(security|attack)|data cent(re|er)s?|software|5g|smartphones?)\b/i, 'technology'],
  [/\b(q[1-4]\b.*\b(profit|results|revenue)|net profit|quarterly results|acquires?|acquisition|merger|stake|board approves|appoints|ceo)\b/i, 'business'],
  [/\b(automobiles?|carmaker|vehicle sales|manufacturing|factory|plant|pharma|fmcg|steel|cement|highways?|ports?|railways?|infrastructure)\b/i, 'industry'],
  [/\b(tariffs?|sanctions|white house|european union|united nations|ceasefire|foreign minister|bilateral|federal reserve|nato)\b/i, 'global'],
  [/\b(supreme court|high court|parliament|lok sabha|rajya sabha|bill passed|ordinance|cabinet|ministry|sebi|election commission)\b/i, 'public'],
];

export function isOutOfScope(url: string): boolean {
  try { return SKIP.test(new URL(url).pathname.toLowerCase()); } catch { return true; }
}

export function sortCategory(item: { url: string; headline: string; body: string; section: string | null }, fixed?: string | null):
  { category: string | null; by: 'publisher' | 'rules' } {
  if (fixed) return { category: fixed, by: 'publisher' };
  let path = '';
  try { path = new URL(item.url).pathname.toLowerCase(); } catch { /* handled by the caller */ }
  const section = `/${(item.section ?? '').toLowerCase().trim().replace(/[^a-z]+/g, '-')}/`;
  // The last folder is the story's own slug, which is not a section.
  const folders = path.split('/').slice(0, -1).join('/') + '/';
  for (const place of [folders, section]) for (const [re, c] of PATHS) if (re.test(place)) return { category: c, by: 'publisher' };
  for (const [re, c] of WORDS) if (re.test(item.headline)) return { category: c, by: 'rules' };
  return { category: null, by: 'rules' };
}

const PLACE_WORDS: [string, RegExp][] = [
  ['India', /\b(india|indian|rbi|sebi|nse|bse|sensex|nifty|rupee|delhi|mumbai|bengaluru|chennai|hyderabad|kolkata|gujarat|maharashtra|tamil nadu|karnataka|lok sabha|crore|lakh|pib)\b|₹/i],
  ['United States', /\b(united states|u\.s\.|us (president|tariffs?|fed|economy|dollar|stocks|court|senate|congress)|american?|white house|federal reserve|wall street|washington|trump)\b/i],
  ['Europe', /\b(europe|european|eu|uk|britain|british|germany|german|france|french|italy|spain|ukraine|russia|russian|ecb|london|nato)\b/i],
  ['China', /\b(china|chinese|beijing|shanghai|hong kong)\b/i],
  ['Middle East', /\b(middle east|israel|israeli|iran|iranian|saudi|uae|dubai|qatar|gaza|iraq|yemen|syria|lebanon|opec)\b/i],
  ['Asia-Pacific', /\b(japan|japanese|south korea|korean|australia|singapore|indonesia|vietnam|thailand|malaysia|philippines|taiwan|asean|new zealand|bangladesh|sri lanka|pakistan)\b/i],
];
export function findPlaces(textIn: string, indianSource: boolean): string[] {
  const found = PLACE_WORDS.filter(([, re]) => re.test(textIn)).map(([p]) => p);
  if (indianSource && !found.length) found.push('India');
  return found.length ? found : ['Global'];
}

const STOP = new Set(('a an the of to in on for and or but with by from at as is are was be been its it this that after before over under into about amid says say said will may can could would than ' +
  'more most how why what who when here all new latest live update today check know you your his her their our not no also up vs per via').split(' '));
// Words so frequent in business news that sharing them proves nothing.
const COMMON = new Set(('profit revenue results result quarter net loss crore cr lakh share stock market index india indian bank company firm price rise fall gain slip jump surge drop decline high low ' +
  'percent rs billion million bn mn year month day growth sale rate cut hike raise hold deal stake buy sell plan launch get set see top government govt ministry minister ipo q1 q2 q3 q4 fy26 fy27 fy28 yoy record ' +
  'list open close trade investor fund rbi sebi nse bse sensex nifty report order issue approve board announce ltd limited press release').split(' '));
const stem = (w: string) => w.replace(/'s$/, '').replace(/(ies)$/, 'y').replace(/([^s])s$/, '$1').replace(/(ing|ed)$/, (e, _g, i) => (i > 3 ? '' : e));
const tokens = (h: string) => new Set(h.toLowerCase().replace(/[’']/g, "'").replace(/(\d),(\d)/g, '$1$2').split(/[^a-z0-9.'&]+/).map((w) => w.replace(/^[.']+|[.']+$/g, '')).filter((w) => w && !STOP.has(w)).map(stem));

const direction = (t: Set<string>) => {
  const has = (l: string) => l.split(' ').some((w) => t.has(stem(w)));
  const up = has('rise rises rose gain gains jump jumps surge surges hike hikes raise raises climb soar higher up');
  const down = has('fall falls fell slip slips drop drops cut cuts decline declines slump tumble lower down ease eases');
  const flat = has('hold holds unchanged flat pause pauses keeps steady');
  return `${up ? 'u' : ''}${down ? 'd' : ''}${flat ? 'f' : ''}`;
};

/** Careful by design: two reports stay apart unless they clearly describe the same event. */
export function sameStory(a: string, b: string, samePublisher = false): boolean {
  const ta = tokens(a), tb = tokens(b);
  const shared = [...ta].filter((w) => tb.has(w));
  const distinctive = shared.filter((w) => !COMMON.has(w) && !/^[\d.]+$/.test(w));
  if (shared.length < 3 || distinctive.length < 1) return false;
  const da = direction(ta), db = direction(tb);
  if (da && db && da !== db) return false;
  const jaccard = shared.length / (ta.size + tb.size - shared.length);
  // One publisher rarely writes the same event twice, but often reuses a headline pattern.
  if (samePublisher) return jaccard >= 0.8;
  const overlap = shared.length / Math.min(ta.size, tb.size);
  return jaccard >= 0.5 || (overlap >= 0.6 && shared.length >= 4 && distinctive.length >= 2);
}

/** The names and telling words of a headline, used to follow one matter over several days. */
export function keyWords(headline: string): { names: string[]; words: string[] } {
  const words = [...tokens(headline)].filter((w) => w.length > 2 && !/^[\d.]+$/.test(w));
  const parts = headline.replace(/[’']s\b/g, '').match(/[A-Za-z][\w&-]*/g) ?? [];
  // The first word is capitalised anyway, so it counts as a name only when it looks like one.
  const names = parts.filter((w, i) => (/^[A-Z]{2,}\d*$/.test(w) || (i > 0 && /^[A-Z][a-z]/.test(w)) || (i === 0 && /^[A-Z][a-z]/.test(w) && /^[A-Z]/.test(parts[1] ?? ''))) && !STOP.has(w.toLowerCase()) && !['India', 'Indian', 'US', 'UK', 'CEO', 'CFO', 'FY', 'Rs', 'IPO', 'GDP', 'AI'].includes(w));
  return { names: [...new Set(names)], words };
}
