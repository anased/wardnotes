import { capSections, headingCase, isCapsHeading, parseJatsSections, splitPdfSections } from './sections';

const JATS = `<article><front><article-meta>
<abstract><sec><title>BACKGROUND</title><p>Whether drug A works is unknown.</p></sec>
<sec><title>RESULTS</title><p>Events: 5.0% vs 6.5%.</p></sec></abstract>
<abstract abstract-type="graphical"><p>Graphical.</p></abstract>
</article-meta></front>
<body><p>Lead paragraph.</p>
<sec id="S1"><title>METHODS</title><p>We enrolled 4881 adults.<xref ref-type="bibr" rid="R12">12</xref></p>
  <sec id="S1a"><title>Trial Population</title><p>Adults within 12&#x00a0;h &amp; older than 40.</p></sec>
  <sec id="S1b"><title>Outcomes</title><p>Major ischemic events at 90 days.</p></sec>
</sec>
<sec id="S2"><title>RESULTS</title><p>HR 0.75 (95% CI, 0.59&#x2013;0.95).</p></sec>
<sec id="S3"><title>Supplementary Material</title><supplementary-material><p>Appendix</p></supplementary-material></sec>
</body>
<back><ref-list><ref><p>Smith 2010.</p></ref></ref-list></back>
<floats-group><table-wrap id="T1"><label>Table 1.</label><caption><p>Baseline.</p></caption>
<table><thead><tr><th>Characteristic</th><th>Drug A (N = 2432)</th></tr></thead>
<tbody><tr><td>Median age</td><td>65.0</td></tr></tbody></table>
<table-wrap-foot><fn><p>Footnote 99.</p></fn></table-wrap-foot></table-wrap></floats-group>
</article>`;

describe('parseJatsSections', () => {
  it('builds abstract, body (with nested ids) and table sections', () => {
    const sections = parseJatsSections(JATS);
    expect(sections.map((s) => [s.id, s.heading])).toEqual([
      ['abstract', 'Abstract'],
      ['s0', 'Introduction'],
      ['s1', 'METHODS'],
      ['s1.1', 'Trial Population'],
      ['s1.2', 'Outcomes'],
      ['s2', 'RESULTS'],
      ['t1', 'Table 1. Baseline.'],
    ]);
  });

  it('cleans text: entities, no citation numbers, tables as rows, no footnotes', () => {
    const byId = Object.fromEntries(parseJatsSections(JATS).map((s) => [s.id, s.text]));
    expect(byId.abstract).toBe('BACKGROUND: Whether drug A works is unknown.\nRESULTS: Events: 5.0% vs 6.5%.');
    expect(byId.s1).toBe('We enrolled 4881 adults.');
    expect(byId['s1.1']).toBe('Adults within 12 h & older than 40.');
    expect(byId.s2).toBe('HR 0.75 (95% CI, 0.59–0.95).');
    expect(byId.t1).toBe('Baseline.\nCharacteristic | Drug A (N = 2432)\nMedian age | 65.0');
  });

  it('returns nothing when PMC withholds the body', () => {
    expect(parseJatsSections(JATS.replace(/<body>[\s\S]*<\/body>/, ''))).toEqual([]);
  });
});

describe('splitPdfSections', () => {
  const page1 = [
    'Example Journal 2020',
    'Drug A versus Placebo',
    'ABSTRACT',
    'We randomly assigned 1,000 adults. Events occurred in 5.0% vs',
    '6.5% (HR 0.75).',
    '1. Introduction',
    'Example disease is com-',
    'mon in adults.',
    '1',
  ].join('\n');
  const page2 = ['Example Journal 2020', '2. Methods', 'A double-blind trial.', 'Results', 'HR 0.75.', '2'].join('\n');
  const page3 = [
    'Example Journal 2020',
    'Acknowledgments',
    'We thank 12 people.',
    'Discussion',
    'Bleeding rose.',
    'References',
    '1. Smith 2010;362:1-10.',
  ].join('\n');

  it('splits at headings, joins lines, drops running heads, page numbers, acknowledgements and references', () => {
    expect(splitPdfSections([page1, page2, page3])).toEqual([
      { id: 's0', heading: 'Opening', text: 'Drug A versus Placebo' },
      { id: 's1', heading: 'Abstract', text: 'We randomly assigned 1,000 adults. Events occurred in 5.0% vs 6.5% (HR 0.75).' },
      { id: 's2', heading: 'Introduction', text: 'Example disease is com-mon in adults.' },
      { id: 's3', heading: 'Methods', text: 'A double-blind trial.' },
      { id: 's4', heading: 'Results', text: 'HR 0.75.' },
      { id: 's5', heading: 'Discussion', text: 'Bleeding rose.' },
    ]);
  });

  it('falls back to pages without headings', () => {
    expect(splitPdfSections(['Some text here.', 'More text.']).map((s) => s.id)).toEqual(['p1', 'p2']);
  });
});

describe('capSections', () => {
  it('cuts at the character budget', () => {
    const s = [
      { id: 'a', heading: 'A', text: '12345' },
      { id: 'b', heading: 'B', text: '67890' },
      { id: 'c', heading: 'C', text: 'xx' },
    ];
    expect(capSections(s, 7).map((x) => x.text)).toEqual(['12345', '67']);
  });
});

describe('splitPdfSections on a review laid out like Continuum', () => {
  const body = (topic: string) =>
    `${topic} is discussed here in detail with several sentences of body text that run on. `.repeat(3).trim();
  // Page 1: abstract, introduction, and a sidebar whose wrapped label ends in "DISCLOSURE:".
  const page1 = [
    'ABSTRACT',
    body('The abstract'),
    'INTRODUCTION',
    body('The introduction'),
    'UNLABELED USE OF',
    'PRODUCTS/',
    'INVESTIGATIONAL USE',
    'DISCLOSURE:',
    'Drs Field and Selvanathan report no disclosures.',
  ].join('\n');
  const runningHead = 'STROKE IN CHILDREN AND YOUNGER ADULTS';
  const page2 = [runningHead, 'EPIDEMIOLOGY', body('Epidemiology'), 'KEY POINTS', 'Key point sentence one.'].join('\n');
  const page3 = ['PERINATAL STROKE', body('Perinatal stroke'), 'FIGURE 5-1', 'Imaging of a neonate.'].join('\n');
  const page4 = [runningHead, 'CHILDHOOD STROKE', body('Childhood stroke')].join('\n');
  const page5 = ['CONCLUSION', body('The conclusion'), 'USEFUL WEBSITES', 'AMERICAN HEART ASSOCIATION', 'heart.org has resources.'].join('\n');
  const page6 = [runningHead, 'REFERENCES', '1. Smith J. Paper. Stroke 2020;1:1-2.'].join('\n');

  it('keeps the body despite an early "DISCLOSURE:" label, and uses the all-caps headings', () => {
    const sections = splitPdfSections([page1, page2, page3, page4, page5, page6]);
    expect(sections.map((s) => s.heading)).toEqual([
      'Abstract',
      'Introduction',
      'Epidemiology',
      'Perinatal stroke',
      'Childhood stroke',
      'Conclusion',
    ]);
    const text = sections.map((s) => s.text).join(' ');
    expect(text).toContain('Drs Field and Selvanathan report no disclosures.'); // sidebar text stays, only the label line goes
    expect(text).not.toContain('KEY POINTS');
    expect(text).not.toContain(runningHead);
    expect(text).toContain('FIGURE 5-1 Imaging of a neonate.'); // figure labels aren't headings
    expect(text).not.toContain('heart.org'); // nothing after "Useful websites" near the end
  });

  it('splits an oversized section into numbered parts at sentence ends', () => {
    const long = 'This sentence about arteriopathy is long enough to count for something here. '.repeat(400);
    const sections = splitPdfSections([['ABSTRACT', body('A'), 'MECHANISMS', long].join('\n'), 'CONCLUSION\nDone. Fine text here.']);
    const parts = sections.filter((s) => s.id.startsWith('s2.'));
    expect(parts.length).toBeGreaterThan(2);
    expect(parts[0].heading).toBe(`Mechanisms (part 1 of ${parts.length})`);
    expect(parts.every((p) => p.text.length <= 12_000 && /\.$/.test(p.text))).toBe(true);
  });
});

describe('isCapsHeading', () => {
  it.each([
    ['PERINATAL STROKE', 'Perinatal stroke includes…', true],
    ['2. METHODS', 'We enrolled…', true],
    ['DISCLOSURE:', 'Drs report…', false],
    ['UNLABELED USE OF', 'PRODUCTS/', false],
    ['FIGURE 5-1', 'Imaging…', false],
    ['KEY POINTS', 'Patients…', false],
    ['STROKEAHA.122.035498', 'Next', false],
    ['TABLE OF CONTENTS', 'Intro…', false],
  ])('%s', (line, next, expected) => {
    expect(isCapsHeading(line, next)).toBe(expected);
  });
});

describe('headingCase', () => {
  it('keeps acronyms and lowercases the rest', () => {
    expect(headingCase('PFO AND STROKE IN YOUNG ADULTS')).toBe('PFO and stroke in young adults');
    expect(headingCase('MENSTRUAL BLEEDING AND STROKE')).toBe('Menstrual bleeding and stroke');
    expect(headingCase('Already Mixed')).toBe('Already Mixed');
  });
});
