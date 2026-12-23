import React from 'react';

function renderInline(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  // Match **bold** or `code`
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      tokens.push(text.slice(lastIdx, match.index));
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(
        <strong key={key++} className="font-semibold text-slate-900">
          {raw.slice(2, -2)}
        </strong>
      );
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(
        <code
          key={key++}
          className="rounded bg-slate-100 px-1.5 py-0.5 text-[0.85em] font-mono text-slate-800"
        >
          {raw.slice(1, -1)}
        </code>
      );
    }
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < text.length) {
    tokens.push(text.slice(lastIdx));
  }

  return tokens;
}

interface RepnexMarkdownProps {
  content: string;
  className?: string;
}

export const RepnexMarkdown: React.FC<RepnexMarkdownProps> = ({ content, className = '' }) => {
  if (!content) return null;

  const lines = content.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let listItems: { ordered: boolean; text: string }[] = [];
  let key = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0].ordered;
    const Tag = isOrdered ? 'ol' : 'ul';
    elements.push(
      <Tag
        key={key++}
        className={`my-2 space-y-1.5 pl-5 ${
          isOrdered ? 'list-decimal' : 'list-disc'
        } text-slate-700`}
      >
        {listItems.map((item, idx) => (
          <li key={idx} className="leading-relaxed">
            {renderInline(item.text)}
          </li>
        ))}
      </Tag>
    );
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    // Match #{1,4} headings
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushList();
      const level = headingMatch[1].length;
      const headingText = headingMatch[2].replace(/\*\*/g, '');
      const headingClass =
        level <= 2
          ? 'mt-3 mb-1.5 text-sm font-bold tracking-tight text-slate-900'
          : 'mt-3 mb-1 text-xs font-bold uppercase tracking-wider text-blue-700';
      elements.push(
        <h4 key={key++} className={headingClass}>
          {headingText}
        </h4>
      );
      continue;
    }

    // Match bullet lists (- or * or "- -")
    const bulletMatch = line.match(/^(?:[-*•]\s+)+(.+)$/);
    if (bulletMatch) {
      if (listItems.length > 0 && listItems[0].ordered) flushList();
      listItems.push({ ordered: false, text: bulletMatch[1].trim() });
      continue;
    }

    // Match numbered lists (1. 2. etc)
    const numMatch = line.match(/^\d+[.)]\s+(.+)$/);
    if (numMatch) {
      if (listItems.length > 0 && !listItems[0].ordered) flushList();
      listItems.push({ ordered: true, text: numMatch[1].trim() });
      continue;
    }

    flushList();
    elements.push(
      <p key={key++} className="my-1.5 leading-relaxed text-slate-700">
        {renderInline(line)}
      </p>
    );
  }

  flushList();

  return <div className={`text-sm ${className}`}>{elements}</div>;
};

export interface ParsedExecutiveSummary {
  synthesis: string;
  findings: Array<{ title: string; body: string }>;
  followUps: string[];
}

export function parseExecutiveSummary(text: string): ParsedExecutiveSummary {
  if (!text) {
    return { synthesis: '', findings: [], followUps: [] };
  }

  const lines = text.split(/\r?\n/);
  let section: 'synthesis' | 'findings' | 'followups' = 'synthesis';
  const synthesisLines: string[] = [];
  const findings: Array<{ title: string; body: string }> = [];
  const followUps: string[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      const title = headingMatch[1].toLowerCase();
      if (title.includes('finding') || title.includes('insight')) {
        section = 'findings';
      } else if (title.includes('follow') || title.includes('next') || title.includes('recommend')) {
        section = 'followups';
      } else {
        section = 'synthesis';
      }
      continue;
    }

    const cleanedBullet = line.replace(/^(?:[-*•]\s+|\d+[.)]\s+)+/, '').trim();

    if (section === 'findings') {
      const labeled = cleanedBullet.match(/^\*\*([^*]+)\*\*:?\s*(.*)$/);
      if (labeled) {
        findings.push({
          title: labeled[1].replace(/:$/, '').trim(),
          body: labeled[2].replace(/\*\*/g, '').trim(),
        });
      } else {
        findings.push({
          title: `Key Finding ${String(findings.length + 1).padStart(2, '0')}`,
          body: cleanedBullet.replace(/\*\*/g, ''),
        });
      }
    } else if (section === 'followups') {
      followUps.push(cleanedBullet.replace(/\*\*/g, ''));
    } else {
      synthesisLines.push(cleanedBullet.replace(/\*\*/g, ''));
    }
  }

  return {
    synthesis: synthesisLines.join(' ').trim(),
    findings,
    followUps,
  };
}
