import { generateStructured, type StructuredResult } from '@/lib/ai/providers';
import type { AiCallRecord } from '@/lib/ai/usage';
import type { TaskModelConfig } from '@/lib/ai/models';
import { HighlightsError, buildUserPrompt, checkHighlights, highlightArticle, trimReferences, type HighlightsOutput } from './highlights';

jest.mock('@/lib/ai/providers', () => ({ generateStructured: jest.fn() }));
const mockGenerate = generateStructured as jest.MockedFunction<typeof generateStructured>;

const PAGES = [
  'Stroke in Children\nMost infants with perinatal arterial ischemic stroke do not need anticoagulation for secondary prevention.',
  'Cervical artery dissection causes about 2% of ischemic strokes overall but 25% in adults younger than 50 years. Dissection is the most common cause in this age group overall. Thrombolysis is safe in dissection when patients are eligible.',
  'Birth trauma is not a risk factor for perinatal stroke.\nREFERENCES\n1. Smith J. Stroke 2020;51:1-9.',
];
const ARTICLE = { title: 'Stroke in Children', journal: 'Continuum', year: 2026, studyKind: 'review' as const };

const h = (p: Partial<HighlightsOutput['highlights'][number]>): HighlightsOutput['highlights'][number] => ({
  page: 1,
  quote: 'Most infants with perinatal arterial ischemic stroke do not need anticoagulation',
  kind: 'practice_point',
  importance: 'must',
  note: 'Recurrence is low.',
  question: null,
  answer: null,
  ...p,
});

const OUTPUT: HighlightsOutput = {
  highlights: [
    h({}),
    h({ page: 1, quote: 'Cervical artery dissection causes about 2% of ischemic strokes overall', kind: 'key_result', question: 'How common is dissection under 50?', answer: 'About 25% of ischemic strokes in adults younger than 50.' }),
    h({ page: 3, quote: 'Birth trauma is not a risk factor for perinatal stroke', kind: 'caveat', note: 'A myth; about 40% of parents ask.' }),
    h({ quote: 'This sentence is not in the article anywhere at all' }),
    h({ quote: 'most infants with perinatal arterial ischemic stroke do not need anticoagulation' }), // duplicate
    h({ quote: 'Birth trauma', page: 3 }), // too short
  ],
  note: {
    summary: 'A review of stroke in the young.',
    key_points: ['Dissection causes 25% of strokes under 50.', 'NNT is 12.'],
    main_caveat: 'Narrative review.',
    practice_implication: 'Think of dissection in young adults.',
  },
};

describe('checkHighlights', () => {
  it('keeps quotes found in the PDF, corrects their page, drops duplicates, short and missing quotes', () => {
    const { highlights } = checkHighlights(OUTPUT, PAGES);
    expect(highlights.map((x) => [x.page, x.kind])).toEqual([
      [1, 'practice_point'],
      [2, 'key_result'], // the model said page 1; it's on page 2
      [3, 'caveat'],
    ]);
    // Widened to whole sentences, without the page heading.
    expect(highlights[0].quote).toBe('Most infants with perinatal arterial ischemic stroke do not need anticoagulation for secondary prevention.');
    expect(highlights[1].quote).toBe('Cervical artery dissection causes about 2% of ischemic strokes overall but 25% in adults younger than 50 years.');
  });

  it('removes sentences with numbers not in the article, from notes, answers and the note', () => {
    const { highlights, note } = checkHighlights(OUTPUT, PAGES);
    expect(highlights[2].note).toBeNull(); // "40%" isn't in the article
    expect(highlights[1].question).toBe('How common is dissection under 50?');
    expect(note.keyPoints).toEqual(['Dissection causes 25% of strokes under 50.']);
  });
});

it('trimReferences drops the reference list on a late page', () => {
  expect(trimReferences(PAGES)[2]).toBe('Birth trauma is not a risk factor for perinatal stroke.');
});

it('buildUserPrompt numbers the pages', () => {
  expect(buildUserPrompt(ARTICLE, ['a', 'b'])).toContain('<page n="2">\nb\n</page>');
});

describe('highlightArticle', () => {
  const CONFIG: TaskModelConfig = { provider: 'anthropic', model: 'sonnet', effort: 'medium' };
  const rec = (success = true): AiCallRecord => ({ task: 'articleHighlights', provider: 'anthropic', model: 'sonnet', inputTokens: 1, outputTokens: 1, totalInputTokens: 1, costUsd: 0, success });
  const ok = (data: HighlightsOutput) => ({ ok: true, data, record: rec() }) as StructuredResult<unknown>;
  const many: HighlightsOutput = {
    ...OUTPUT,
    highlights: [
      h({}),
      h({ quote: 'Cervical artery dissection causes about 2% of ischemic strokes' }),
      h({ quote: 'Birth trauma is not a risk factor for perinatal stroke' }),
      h({ quote: 'Dissection is the most common cause in this age group overall', page: 2 }),
      h({ quote: 'Thrombolysis is safe in dissection when patients are eligible', page: 2 }),
    ],
  };
  beforeEach(() => mockGenerate.mockReset());

  it('sends the pages without the reference list and returns checked highlights', async () => {
    mockGenerate.mockResolvedValueOnce(ok(many));
    const calls: AiCallRecord[] = [];
    const result = await highlightArticle(ARTICLE, PAGES, calls, CONFIG);
    expect(result.highlights).toHaveLength(5);
    expect(mockGenerate.mock.calls[0][0].user).not.toContain('Smith J.');
    expect(mockGenerate.mock.calls[0][0].system).toContain('For a review');
    expect(calls).toHaveLength(1);
  });

  it('retries once when too few quotes match, keeping the better result', async () => {
    mockGenerate.mockResolvedValueOnce(ok(OUTPUT)).mockResolvedValueOnce(ok(many));
    const calls: AiCallRecord[] = [];
    const result = await highlightArticle(ARTICLE, PAGES, calls, CONFIG);
    expect(result.highlights).toHaveLength(5);
    expect(calls.map((c) => c.success)).toEqual([false, true]);
  });

  it('throws when nothing matches', async () => {
    mockGenerate.mockResolvedValue(ok({ ...OUTPUT, highlights: [h({ quote: 'nothing like the article text at all here' })] }));
    await expect(highlightArticle(ARTICLE, PAGES, [], CONFIG)).rejects.toBeInstanceOf(HighlightsError);
  });
});
