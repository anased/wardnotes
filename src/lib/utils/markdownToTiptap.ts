// Converts AI-written Markdown into TipTap JSON, and repairs notes whose
// "- item" lines were stored as plain paragraphs instead of list nodes.

export interface TipTapMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface TipTapJSON {
  type: string;
  text?: string;
  marks?: TipTapMark[];
  attrs?: Record<string, unknown>;
  content?: TipTapJSON[];
  [key: string]: unknown;
}

const textNode = (text: string, marks?: TipTapMark[]): TipTapJSON =>
  marks && marks.length ? { type: 'text', text, marks } : { type: 'text', text };

/**
 * Inline Markdown: **bold**, __bold__, *italic*, _italic_ and `code`.
 * A lone "*" (e.g. "5 * 3") stays literal text.
 */
export function parseInlineMarkdown(text: string): TipTapJSON[] {
  const nodes: TipTapJSON[] = [];
  const pattern =
    /(\*\*|__)(?=\S)(.+?)(?<=\S)\1|(?<![*\w])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?!\*)|(?<![\w_])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![\w_])|`([^`]+)`/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(textNode(text.slice(last, match.index)));
    if (match[2] !== undefined) {
      // Bold may itself contain italic/code
      parseInlineMarkdown(match[2]).forEach((n) =>
        nodes.push({ ...n, marks: [...(n.marks ?? []), { type: 'bold' }] })
      );
    } else if (match[3] !== undefined || match[4] !== undefined) {
      nodes.push(textNode(match[3] ?? match[4], [{ type: 'italic' }]));
    } else if (match[5] !== undefined) {
      nodes.push(textNode(match[5], [{ type: 'code' }]));
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) nodes.push(textNode(text.slice(last)));
  return nodes;
}

const paragraph = (text: string): TipTapJSON => {
  const content = parseInlineMarkdown(text);
  return content.length ? { type: 'paragraph', content } : { type: 'paragraph' };
};

const BULLET_LINE = /^(\s*)[-*+•]\s+(.*)$/;
const ORDERED_LINE = /^(\s*)(\d+)[.)]\s+(.*)$/;
const HEADING_LINE = /^(#{1,6})\s+(.*)$/;
const RULE_LINE = /^\s*([-*_])(\s*\1){2,}\s*$/;

interface OpenList {
  indent: number;
  node: TipTapJSON;
}

/** Markdown (as returned by the AI endpoints) → TipTap document JSON. */
export function markdownToTiptap(markdown: string): TipTapJSON {
  const blocks: TipTapJSON[] = [];
  // Stack of currently open lists, outermost first
  let lists: OpenList[] = [];

  for (const rawLine of markdown.replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.replace(/\s+$/, '');

    const bullet = line.match(BULLET_LINE);
    const ordered = !bullet ? line.match(ORDERED_LINE) : null;
    if ((bullet || ordered) && !RULE_LINE.test(line)) {
      const indent = (bullet ? bullet[1] : ordered![1]).replace(/\t/g, '    ').length;
      const text = bullet ? bullet[2] : ordered![3];
      const type = bullet ? 'bulletList' : 'orderedList';

      // Close lists that are deeper than this item
      while (lists.length && indent < lists[lists.length - 1].indent) lists.pop();
      let current = lists[lists.length - 1];

      if (current && indent > current.indent) {
        // Nested list inside the previous item
        const parentItems = current.node.content!;
        const parentItem = parentItems[parentItems.length - 1];
        const nested: TipTapJSON = { type, content: [] };
        if (type === 'orderedList' && ordered![2] !== '1') nested.attrs = { start: Number(ordered![2]) };
        parentItem.content!.push(nested);
        current = { indent, node: nested };
        lists.push(current);
      } else if (!current || current.node.type !== type) {
        // New top-level list (or a switch between bullet and numbered)
        if (current) lists.pop();
        const list: TipTapJSON = { type, content: [] };
        if (type === 'orderedList' && ordered![2] !== '1') list.attrs = { start: Number(ordered![2]) };
        if (lists.length) {
          const parentItems = lists[lists.length - 1].node.content!;
          parentItems[parentItems.length - 1].content!.push(list);
        } else {
          blocks.push(list);
        }
        current = { indent, node: list };
        lists.push(current);
      }

      current.node.content!.push({ type: 'listItem', content: [paragraph(text)] });
      continue;
    }

    if (line.trim() === '') {
      // A blank line ends the current list; paragraphs are spaced by CSS.
      lists = [];
      continue;
    }

    // An indented continuation line belongs to the open list item
    if (lists.length && /^\s+\S/.test(rawLine)) {
      const items = lists[lists.length - 1].node.content!;
      items[items.length - 1].content!.push(paragraph(line.trim()));
      continue;
    }

    lists = [];

    if (RULE_LINE.test(line)) {
      blocks.push({ type: 'horizontalRule' });
      continue;
    }

    const heading = line.match(HEADING_LINE);
    if (heading) {
      const content = parseInlineMarkdown(heading[2].trim());
      blocks.push({
        type: 'heading',
        attrs: { level: Math.min(heading[1].length, 3) },
        ...(content.length ? { content } : {}),
      });
      continue;
    }

    blocks.push(paragraph(line.trim()));
  }

  return { type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] };
}

// ---------------------------------------------------------------------------
// Repairing stored notes
// ---------------------------------------------------------------------------

/** "- ", "* " or "• " at the start of a line (no "**bold**" false positives). */
const LIST_MARKER = /^\s*[-*•]\s+/;

const isListLine = (line: TipTapJSON[]): boolean => {
  const first = line[0];
  return !!first && first.type === 'text' && LIST_MARKER.test(first.text ?? '');
};

const stripMarker = (line: TipTapJSON[]): TipTapJSON[] => {
  const [first, ...rest] = line;
  const text = (first.text ?? '').replace(LIST_MARKER, '');
  return text ? [{ ...first, text }, ...rest] : rest;
};

/** Split a paragraph's inline content at hard breaks (Shift+Enter lines). */
const splitLines = (inline: TipTapJSON[]): TipTapJSON[][] => {
  const lines: TipTapJSON[][] = [[]];
  for (const node of inline) {
    if (node.type === 'hardBreak') lines.push([]);
    else lines[lines.length - 1].push(node);
  }
  return lines;
};

const joinLines = (lines: TipTapJSON[][]): TipTapJSON[] =>
  lines.flatMap((line, i) => (i === 0 ? line : [{ type: 'hardBreak' }, ...line]));

const listItem = (line: TipTapJSON[]): TipTapJSON => {
  const content = stripMarker(line);
  return { type: 'listItem', content: [content.length ? { type: 'paragraph', content } : { type: 'paragraph' }] };
};

function normalizeBlocks(blocks: TipTapJSON[]): { blocks: TipTapJSON[]; changed: boolean } {
  const out: TipTapJSON[] = [];
  // The bulletList most recently created here, so following "- " paragraphs join it
  let openList: TipTapJSON | null = null;
  let changed = false;

  for (const block of blocks) {
    if (block.type === 'blockquote' && block.content) {
      const inner = normalizeBlocks(block.content);
      out.push(inner.changed ? { ...block, content: inner.blocks } : block);
      changed ||= inner.changed;
      openList = null;
      continue;
    }

    if (block.type !== 'paragraph' || !block.content?.length) {
      out.push(block);
      openList = null;
      continue;
    }

    const lines = splitLines(block.content);
    if (!lines.some(isListLine)) {
      out.push(block);
      openList = null;
      continue;
    }

    changed = true;
    // Group consecutive lines into paragraph runs and list runs
    let textRun: TipTapJSON[][] = [];
    const flushText = () => {
      if (!textRun.length) return;
      out.push({ ...block, content: joinLines(textRun) });
      textRun = [];
      openList = null;
    };
    for (const line of lines) {
      if (isListLine(line)) {
        flushText();
        if (!openList) {
          openList = { type: 'bulletList', content: [] };
          out.push(openList);
        }
        openList.content!.push(listItem(line));
      } else if (line.length) {
        textRun.push(line);
      }
    }
    flushText();
  }

  return { blocks: out, changed };
}

/**
 * Turns top-level paragraphs whose lines start with "- ", "* " or "• " into
 * real bullet lists. Returns the same object when nothing needs changing, so
 * it is safe to call on every render.
 */
export function normalizeListParagraphs<T extends Record<string, unknown>>(doc: T): T {
  const content = (doc as unknown as TipTapJSON).content;
  if (!Array.isArray(content)) return doc;
  const { blocks, changed } = normalizeBlocks(content);
  return changed ? ({ ...doc, content: blocks } as T) : doc;
}
