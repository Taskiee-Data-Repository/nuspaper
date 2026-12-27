export type Category = { slug: string; name: string; short: string; icon: string; covers: string; checklist: string };

// The checklist is what Nuspaper looks for in each category. The story decides which points apply.
export const CATEGORIES: Category[] = [
  { slug: 'economy', name: 'Economy & Policy', short: 'Economy', icon: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
    covers: 'GDP, inflation, interest rates, tax, Budget, government spending',
    checklist: 'the new figure against the previous one; what drove it; the effect on prices, loans and jobs' },
  { slug: 'markets', name: 'Markets & Investments', short: 'Markets', icon: 'M3 17l6-6 4 4 8-9M15 6h6v6',
    covers: 'shares, bonds, currencies, commodities, IPOs',
    checklist: 'what moved and by how much; the reported reason. Never give a buy, sell, hold or price-target view' },
  { slug: 'business', name: 'Business & Corporates', short: 'Business', icon: 'M4 8h16v12H4zM9 8V4h6v4',
    covers: 'company results, mergers, fundraising, leadership changes',
    checklist: 'revenue, profit, margin and debt where given; deal value and stated reason; what management said, attributed to the company' },
  { slug: 'industry', name: 'Industry & Manufacturing', short: 'Industry', icon: 'M3 20V10l6 4v-4l6 4V5h5v15z',
    covers: 'automobiles, FMCG, pharma, infrastructure, factories',
    checklist: 'demand; capacity; input costs; who in the supply chain is affected' },
  { slug: 'technology', name: 'Technology & Innovation', short: 'Technology', icon: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
    covers: 'AI, chips, cybersecurity, digital rules',
    checklist: 'what it does in plain words; who uses it; what is proven and what is only claimed' },
  { slug: 'global', name: 'Global Affairs', short: 'Global', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18',
    covers: 'trade, conflicts, foreign policy, foreign central banks',
    checklist: "background; each side's stated position, given equal care; the effect on India only if the source reports it" },
  { slug: 'public', name: 'India & Public Affairs', short: 'Public affairs', icon: 'M3 9l9-6 9 6zM5 9v9M10 9v9M14 9v9M19 9v9M3 21h18',
    covers: 'laws, government decisions, regulators, courts',
    checklist: 'what changed; its status (proposed, passed or in force); who it applies to; from when' },
  { slug: 'careers', name: 'Careers & Workforce', short: 'Careers', icon: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-5 4-7 8-7s8 2 8 7',
    covers: 'jobs, pay, hiring, labour rules',
    checklist: 'numbers against the previous period; sectors and skills affected; the size of any survey' },
  { slug: 'energy', name: 'Energy & Climate', short: 'Energy', icon: 'M13 2 5 14h6l-1 8 9-13h-7z',
    covers: 'oil, gas, power, renewables, climate rules',
    checklist: 'supply; price; effect on imports; target against actual progress' },
  { slug: 'startups', name: 'Startups & Entrepreneurship', short: 'Startups', icon: 'M12 3c4 3 5 8 3 13H9C7 11 8 6 12 3zM9 16l-3 4M15 16l3 4M12 9v2',
    covers: 'funding, new ventures, shutdowns, startup policy',
    checklist: 'amount and investors; business model; whether figures are confirmed or only attributed to unnamed sources' },
];

export const PLACES = ['India', 'United States', 'Europe', 'China', 'Middle East', 'Asia-Pacific', 'Global'];
export const categoryBySlug = (slug?: string | null) => CATEGORIES.find((c) => c.slug === slug);
