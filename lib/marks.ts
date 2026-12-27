export const COLOURS = [['yellow', 'Yellow'], ['green', 'Green'], ['blue', 'Blue'], ['pink', 'Pink']] as const;
export type Colour = (typeof COLOURS)[number][0];
export type Mark = { id: string; quote: string; note: string; colour: Colour };
export const asColour = (v: unknown): Colour => (COLOURS.some(([k]) => k === v) ? (v as Colour) : 'yellow');
