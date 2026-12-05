import { registryFullName, titleExpandsAcronym, type RegistryStudy } from './clinicaltrials';

const study = (over: Partial<RegistryStudy>): RegistryStudy => ({
  nctId: 'NCT00000001',
  acronym: null,
  officialTitle: null,
  briefTitle: null,
  resultPmids: [],
  ...over,
});

// INTERACT2's registry record, as returned by ClinicalTrials.gov
const INTERACT2 = study({
  nctId: 'NCT00716079',
  acronym: 'INTERACT2',
  briefTitle: 'The Second Intensive Blood Pressure Reduction in Acute Cerebral Haemorrhage Trial',
  officialTitle:
    'An International Randomised Controlled Trial to Establish the Effects of Early Intensive Blood Pressure Lowering in Patients With Intracerebral Haemorrhage.',
});

describe('titleExpandsAcronym', () => {
  it.each([
    ['The Second Intensive Blood Pressure Reduction in Acute Cerebral Haemorrhage Trial', 'INTERACT2', true],
    ['Platelet-Oriented Inhibition in New TIA and Minor Ischemic Stroke', 'POINT', true],
    ['Clopidogrel in High-risk Patients With Acute Non-disabling Cerebrovascular Events II', 'CHANCE-2', true],
    ['Effects of Early Intensive Blood Pressure Lowering in Intracerebral Haemorrhage', 'POINT', false],
  ])('%s / %s -> %s', (title, acronym, expected) => {
    expect(titleExpandsAcronym(title, acronym)).toBe(expected);
  });
});

describe('registryFullName', () => {
  it('picks the title that spells out the acronym', () => {
    expect(registryFullName([INTERACT2], 'INTERACT2')).toBe(
      'The Second Intensive Blood Pressure Reduction in Acute Cerebral Haemorrhage Trial'
    );
  });

  it('prefers the study whose acronym matches among several', () => {
    const other = study({ nctId: 'NCT2', acronym: 'OTHER', briefTitle: 'Other Trial' });
    expect(registryFullName([other, INTERACT2], 'interact-2')).toMatch(/^The Second Intensive/);
  });

  it('uses the only study when the acronym is unknown, else the brief title', () => {
    const s = study({ briefTitle: 'Aspirin After Stroke', officialTitle: 'A Randomized Trial of Aspirin' });
    expect(registryFullName([s], null)).toBe('Aspirin After Stroke');
  });

  it('drops a trailing acronym and period', () => {
    const s = study({ acronym: 'FOO', briefTitle: 'Fast Oral Outcomes Trial (FOO).' });
    expect(registryFullName([s], 'FOO')).toBe('Fast Oral Outcomes Trial');
  });

  it('returns null when no study can be chosen', () => {
    expect(registryFullName([], 'FOO')).toBeNull();
    expect(registryFullName([study({ acronym: 'A' }), study({ acronym: 'B' })], 'FOO')).toBeNull();
  });
});
