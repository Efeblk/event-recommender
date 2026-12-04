import { Fragment, type ReactNode } from 'react';

function inline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*)/gu);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**'))
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('*') && part.endsWith('*'))
      return <em key={index}>{part.slice(1, -1)}</em>;
    return <Fragment key={index}>{part}</Fragment>;
  });
}

/** Renders a small safe Markdown subset. All source content stays in React text nodes. */
export function AssistantMarkdown({ text }: { text: string }) {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let items: string[] = [];
  let listStart: number | undefined;

  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push(
      <p className="agent-text" key={`p-${blocks.length}`}>
        {inline(paragraph.join('\n'))}
      </p>,
    );
    paragraph = [];
  };
  const flushItems = () => {
    if (!items.length) return;
    const List = listStart === undefined ? 'ul' : 'ol';
    blocks.push(
      <List className="agent-text agent-list" key={`list-${blocks.length}`} start={listStart}>
        {items.map((item, index) => (
          <li key={index}>{inline(item)}</li>
        ))}
      </List>,
    );
    items = [];
  };

  for (const line of lines) {
    const item = /^\s*(?:[*-]|(\d{1,9})\.)\s+(.+)$/u.exec(line);
    if (item) {
      flushParagraph();
      const start = item[1] === undefined ? undefined : Number(item[1]);
      if ((start === undefined) !== (listStart === undefined)) flushItems();
      if (!items.length) listStart = start;
      items.push(item[2]);
    } else {
      flushItems();
      if (line.trim()) paragraph.push(line);
      else flushParagraph();
    }
  }
  flushItems();
  flushParagraph();
  return <>{blocks}</>;
}
