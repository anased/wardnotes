import { markdownToTiptap, normalizeListParagraphs, parseInlineMarkdown } from './markdownToTiptap';

const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const li = (text: string) => ({ type: 'listItem', content: [p(text)] });

describe('parseInlineMarkdown', () => {
  it('parses bold, italic and code', () => {
    expect(parseInlineMarkdown('a **b** *c* `d`')).toEqual([
      { type: 'text', text: 'a ' },
      { type: 'text', text: 'b', marks: [{ type: 'bold' }] },
      { type: 'text', text: ' ' },
      { type: 'text', text: 'c', marks: [{ type: 'italic' }] },
      { type: 'text', text: ' ' },
      { type: 'text', text: 'd', marks: [{ type: 'code' }] },
    ]);
  });

  it('leaves a lone asterisk alone', () => {
    expect(parseInlineMarkdown('5 * 3 = 15')).toEqual([{ type: 'text', text: '5 * 3 = 15' }]);
  });
});

describe('markdownToTiptap', () => {
  it('turns "- " and "* " lines into one bullet list', () => {
    expect(markdownToTiptap('Causes:\n- one\n* two\n• three').content).toEqual([
      p('Causes:'),
      { type: 'bulletList', content: [li('one'), li('two'), li('three')] },
    ]);
  });

  it('parses numbered lists and nesting', () => {
    const doc = markdownToTiptap('1. first\n   - sub a\n   - sub b\n2. second');
    expect(doc.content).toEqual([
      {
        type: 'orderedList',
        content: [
          { type: 'listItem', content: [p('first'), { type: 'bulletList', content: [li('sub a'), li('sub b')] }] },
          li('second'),
        ],
      },
    ]);
  });

  it('parses headings, rules and bold list items without empty paragraphs', () => {
    const doc = markdownToTiptap('## Plan\n\n- **Start** cefepime\n\n---\nDone');
    expect(doc.content).toEqual([
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Plan' }] },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'text', text: 'Start', marks: [{ type: 'bold' }] },
                  { type: 'text', text: ' cefepime' },
                ],
              },
            ],
          },
        ],
      },
      { type: 'horizontalRule' },
      p('Done'),
    ]);
  });

  it('does not treat a bold line as a bullet', () => {
    expect(markdownToTiptap('**Key point**').content).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'Key point', marks: [{ type: 'bold' }] }] },
    ]);
  });
});

describe('normalizeListParagraphs', () => {
  it('returns the same object when there is nothing to fix', () => {
    const doc = { type: 'doc', content: [p('hello'), { type: 'bulletList', content: [li('x')] }] };
    expect(normalizeListParagraphs(doc)).toBe(doc);
  });

  it('merges consecutive "- " paragraphs into one list', () => {
    const doc = { type: 'doc', content: [p('Intro'), p('- one'), p('* two'), p('After')] };
    expect(normalizeListParagraphs(doc).content).toEqual([
      p('Intro'),
      { type: 'bulletList', content: [li('one'), li('two')] },
      p('After'),
    ]);
  });

  it('splits a paragraph with hard-break lines and keeps marks', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Causes:' },
            { type: 'hardBreak' },
            { type: 'text', text: '- ' },
            { type: 'text', text: 'Sepsis', marks: [{ type: 'bold' }] },
            { type: 'hardBreak' },
            { type: 'text', text: '- Drugs' },
          ],
        },
      ],
    };
    expect(normalizeListParagraphs(doc).content).toEqual([
      p('Causes:'),
      {
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Sepsis', marks: [{ type: 'bold' }] }] }] },
          li('Drugs'),
        ],
      },
    ]);
  });

  it('ignores "**bold**" and "-5" at the start of a paragraph', () => {
    const doc = { type: 'doc', content: [p('**not a list**'), p('-5 mmHg')] };
    expect(normalizeListParagraphs(doc)).toBe(doc);
  });
});
