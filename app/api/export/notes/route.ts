import { Document, ExternalHyperlink, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { loadNotes } from '@/lib/notes';
import { requireOwner } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

/** A Word file of your highlights and notes, with each story's source. */
export async function GET(req: Request) {
  await requireOwner();
  const { title, items } = await loadNotes(new URL(req.url).searchParams.get('c'));
  const children = [new Paragraph({ text: title, heading: HeadingLevel.TITLE })];
  if (!items.length) children.push(new Paragraph('There are no saved stories or notes here yet.'));
  for (const s of items) {
    children.push(new Paragraph({ text: s.headline, heading: HeadingLevel.HEADING_2, spacing: { before: 320 } }));
    children.push(new Paragraph({ children: [new TextRun({ text: `${s.publisher}, ${s.date}${s.url ? '. ' : ''}`, color: '565D66' }), ...(s.url ? [new ExternalHyperlink({ link: s.url, children: [new TextRun({ text: 'Open the article', style: 'Hyperlink' })] })] : [])], spacing: { after: 120 } }));
    for (const n of s.notes) {
      if (n.quote) children.push(new Paragraph({ children: [new TextRun({ text: `“${n.quote}”`, italics: true })], indent: { left: 360 }, spacing: { after: 100 } }));
      if (n.note) for (const line of n.note.split(/\n+/)) children.push(new Paragraph({ text: line, spacing: { after: 100 } }));
    }
  }
  const doc = new Document({ creator: 'Nuspaper', title, styles: { default: { document: { run: { font: 'Calibri', size: 23 } } } }, sections: [{ children }] });
  const name = title.replace(/[^\w .-]+/g, '').trim() || 'Notes';
  return new Response(new Uint8Array(await Packer.toBuffer(doc)), { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Content-Disposition': `attachment; filename="${name}.docx"`, 'Cache-Control': 'no-store' } });
}
