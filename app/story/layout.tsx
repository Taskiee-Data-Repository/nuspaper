import type { ReactNode } from 'react';
import { ListPane } from '@/components/reader';

/** The list stays in place while stories change beside it. */
export default function StoryLayout({ children }: { children: ReactNode }) {
  return <div className="reader"><ListPane />{children}</div>;
}
