import { findDois, titleFromFileName, titleMatchesPdf } from './pdfIntake';

describe('findDois', () => {
  it('finds DOIs on the first pages, in order, trimmed and without duplicates', () => {
    const pages = [
      'N Engl J Med 2018;378:1-10.\nDOI: 10.1056/NEJMoa1800410.\nCopyright',
      'see https://doi.org/10.1056/nejmoa1800410 and (10.1016/S0140-6736(19)32499-0)',
      'References: 10.9999/never.seen',
    ];
    expect(findDois(pages)).toEqual(['10.1056/NEJMoa1800410', '10.1016/S0140-6736(19)32499-0']);
  });

  it('returns nothing when there is no DOI', () => {
    expect(findDois(['No identifiers here.'])).toEqual([]);
  });
});

describe('titleMatchesPdf', () => {
  const pages = ['ORIGINAL ARTICLE\nDapagliflozin in Patients with Heart Failure and Reduced Ejection Fraction\nJ.J.V. McMurray'];

  it('accepts the title printed on the first page', () => {
    expect(titleMatchesPdf('Dapagliflozin in Patients with Heart Failure and Reduced Ejection Fraction.', pages)).toBe(true);
  });

  it('rejects another article', () => {
    expect(titleMatchesPdf('Empagliflozin and Kidney Outcomes in Chronic Kidney Disease', pages)).toBe(false);
  });
});

describe('titleFromFileName', () => {
  it.each([
    ['my_paper  final.pdf', 'my paper final'],
    ['.pdf', 'Uploaded article'],
    [null, 'Uploaded article'],
  ])('%s -> %s', (name, title) => {
    expect(titleFromFileName(name)).toBe(title);
  });
});
