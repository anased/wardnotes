import { findQuotePage, looseText, mergeRects, quoteInText, rangeForQuote } from './textMatch';

describe('looseText / quoteInText', () => {
  it('ignores case, spacing, line breaks, hyphenation, dashes, curly quotes and ligatures', () => {
    const page = 'Most infants with peri-\nnatal arterial ischemic stroke do not need anti­coagulation — the ﬁrst “rule”.';
    expect(quoteInText('most infants with perinatal arterial ischemic stroke do not need anticoagulation - the first "rule"', page)).toBe(true);
  });

  it('still requires every other character, and at least 4 words', () => {
    const page = 'Recurrence was 4% to 7% per year.';
    expect(quoteInText('Recurrence was 5% to 7% per year', page)).toBe(false);
    expect(quoteInText('per year', page)).toBe(false);
    expect(looseText('A–B')).toBe('ab');
  });

  it('finds the page, preferring the suggested one', () => {
    const pages = ['alpha beta gamma delta epsilon', 'zeta eta theta iota kappa lambda', 'alpha beta gamma delta epsilon'];
    expect(findQuotePage('alpha beta gamma delta', pages, 3)).toBe(3);
    expect(findQuotePage('alpha beta gamma delta', pages, 2)).toBe(1);
    expect(findQuotePage('nothing like this here', pages)).toBeNull();
  });
});

describe('rangeForQuote', () => {
  it('maps a loose match across text-layer spans back to a DOM range', () => {
    document.body.innerHTML =
      '<div id="layer"><span>Cervical artery dis-</span><span>section causes about 2% of </span><span>ischemic strokes.</span></div>';
    const range = rangeForQuote(document.getElementById('layer')!, 'artery dissection causes about 2% of ischemic');
    expect(range).not.toBeNull();
    expect(range!.toString()).toBe('artery dis-section causes about 2% of ischemic');
  });

  it('returns null when the quote is not on the page', () => {
    document.body.innerHTML = '<div id="layer"><span>Some text</span></div>';
    expect(rangeForQuote(document.getElementById('layer')!, 'other words entirely here')).toBeNull();
  });
});

describe('mergeRects', () => {
  it('joins touching boxes on one line and keeps lines apart', () => {
    expect(
      mergeRects([
        { x: 0.1, y: 0.2, w: 0.1, h: 0.02 },
        { x: 0.2, y: 0.2, w: 0.15, h: 0.02 },
        { x: 0.1, y: 0.23, w: 0.3, h: 0.02 },
      ])
    ).toEqual([
      { x: 0.1, y: 0.2, w: 0.25, h: 0.02 },
      { x: 0.1, y: 0.23, w: 0.3, h: 0.02 },
    ]);
  });
});
