/** Newspapers with their own section on Home. "publisher" must match the sources table. */
export const PAPERS = [
  { slug: 'economic-times', name: 'Economic Times', publisher: 'The Economic Times' },
  { slug: 'mint', name: 'Mint', publisher: 'Mint' },
  { slug: 'financial-express', name: 'Financial Express', publisher: 'Financial Express' },
];
export const paperBySlug = (slug?: string) => PAPERS.find((p) => p.slug === slug);

/** Feeds added after the first setup. The collector adds each one once, so a feed you switch off stays off. */
export const LATER_FEEDS = [
  { id: 'fe-all', publisher: 'Financial Express', section: 'All news', url: 'https://www.financialexpress.com/feed/', kind: 'press', category: null, max_items: 40, terms: 'Check terms before any public use' },
];
