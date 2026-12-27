import { Document, HeadingLevel, Packer, Paragraph } from 'docx';
import { isPadId, readPad } from '@/lib/pad';
import { requireOwner } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

/** One notepad page as a Word file. */
export async function GET(req: Request) {
  await requireOwner();
  const id = new URL(req.url).searchParams.get('id');
  const page = isPadId(id) ? (await readPad(id))[0] : undefined;
  if (!page) return new Response('That page was not found.', { status: 404 });
  const lines = page.text.trim().split('\n'), title = lines[0]?.trim().slice(0, 120) || page.stories[0]?.headline || 'Notes';
  const children = [new Paragraph({ text: title, heading: HeadingLevel.TITLE }), ...lines.slice(1).map((t) => new Paragraph({ text: t, spacing: { after: 80 } }))];
  if (page.stories.length) children.push(new Paragraph({ text: 'Stories', heading: HeadingLevel.HEADING_2, spacing: { before: 320 } }), ...page.stories.map((s) => new Paragraph({ text: s.headline, bullet: { level: 0 } })));
  const doc = new Document({ creator: 'Nuspaper', title, styles: { default: { document: { run: { font: 'Calibri', size: 23 } } } }, sections: [{ children }] });
  const name = title.replace(/[^\w .-]+/g, '').trim().slice(0, 80) || 'Notes';
  return new Response(new Uint8Array(await Packer.toBuffer(doc)), { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Content-Disposition': `attachment; filename="${name}.docx"`, 'Cache-Control': 'no-store' } });
}
