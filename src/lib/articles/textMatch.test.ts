import { expandToSentences, sentenceRepairs, findQuotePage, looseText, mergeRects, quoteInText, rangeForQuote } from './textMatch';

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

describe('expandToSentences', () => {
  const page =
    'Participants were eligible if they were 18 years of age or older, had had an ischemic stroke,\nwere in a clinically stable condition for at least 48 hours before enrollment, and had a systolic blood pressure of 130 to 180 mm Hg. ' +
    'Formal testing was stopped at the first nonsignificant comparison. Ischemic stroke recurred in 4.7% vs. 6.4% of patients (Smith et al. 2020).10,11 ' +
    'The target was revised to 4060 participants and 689 primary-outcome events.\nStroke 102 (4.7) 1.39 140 (6.4) 1.91 0.73 (0.56–0.94)';

  it('widens a mid-sentence quote back to the sentence start', () => {
    expect(expandToSentences('were in a clinically stable condition for at least 48 hours before enrollment, and had a systolic blood pressure of 130 to 180 mm Hg.', page)).toBe(
      'Participants were eligible if they were 18 years of age or older, had had an ischemic stroke, were in a clinically stable condition for at least 48 hours before enrollment, and had a systolic blood pressure of 130 to 180 mm Hg.'
    );
  });

  it('widens to the sentence end, past decimals, "vs." and "et al."', () => {
    expect(expandToSentences('Ischemic stroke recurred in 4.7%', page)).toBe('Ischemic stroke recurred in 4.7% vs. 6.4% of patients (Smith et al. 2020).');
    expect(expandToSentences('target was revised to 4060 participants', page)).toBe('The target was revised to 4060 participants and 689 primary-outcome events.');
  });

  it('starts after a citation number glued to the previous full stop', () => {
    expect(expandToSentences('revised to 4060 participants and 689 primary-outcome events.', page)).toBe(
      'The target was revised to 4060 participants and 689 primary-outcome events.'
    );
  });

  it('leaves whole sentences and table rows alone', () => {
    expect(expandToSentences('Formal testing was stopped at the first nonsignificant comparison.', page)).toBe('Formal testing was stopped at the first nonsignificant comparison.');
    expect(expandToSentences('Stroke 102 (4.7) 1.39 140 (6.4) 1.91 0.73 (0.56–0.94)', page)).toBe('Stroke 102 (4.7) 1.39 140 (6.4) 1.91 0.73 (0.56–0.94)');
  });

  it('does not pull a heading line into the sentence', () => {
    expect(expandToSentences('do not need anticoagulation', 'PERINATAL STROKE\nMost infants do not need anticoagulation for secondary prevention.')).toBe(
      'Most infants do not need anticoagulation for secondary prevention.'
    );
  });

  it('keeps the quote when it is not on the page', () => {
    expect(expandToSentences('not on this page at all', page)).toBe('not on this page at all');
  });
});

it('sentenceRepairs widens only AI highlights that start or stop mid-sentence', () => {
  const pages = ['First sentence here is fine. The second one has a key part in the middle of it. End.'];
  expect(
    sentenceRepairs(
      [
        { id: 'a', source: 'ai', page: 1, quote: 'has a key part in the middle' },
        { id: 'b', source: 'ai', page: 1, quote: 'First sentence here is fine.' },
        { id: 'c', source: 'user', page: 1, quote: 'key part in the' },
      ],
      pages
    )
  ).toEqual([{ id: 'a', quote: 'The second one has a key part in the middle of it.' }]);
});
