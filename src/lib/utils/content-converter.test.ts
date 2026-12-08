import { convertTipTapToPlainText } from './content-converter';
import { markdownToTiptap } from './markdownToTiptap';

describe('convertTipTapToPlainText', () => {
  it('writes lists as Markdown with the marker before each item', () => {
    const doc = markdownToTiptap('## Plan\nIntro\n- one\n- two\n  - nested\n1. first\n2. second\nAfter');
    expect(convertTipTapToPlainText(doc)).toBe(
      'Plan\n\nIntro\n\n- one\n- two\n  - nested\n\n1. first\n2. second\n\nAfter'
    );
  });

  it('round-trips through markdownToTiptap', () => {
    const md = 'Causes:\n\n- Sepsis\n- Drugs';
    const doc = markdownToTiptap(md);
    expect(markdownToTiptap(convertTipTapToPlainText(doc))).toEqual(doc);
  });
});
