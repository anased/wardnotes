import { europePmcPdfUrl, findFreePdf, parsePmcOaPdfLink, unpaywallPdfUrls } from './freePdf';

jest.mock('./pdf', () => ({ pdfToPages: jest.fn() }));

const PDF = Uint8Array.from('%PDF-1.7 x', (c) => c.charCodeAt(0));
const HTML = Uint8Array.from('<html>', (c) => c.charCodeAt(0));

function body(bytes: Uint8Array) {
  let done = false;
  return {
    getReader: () => ({
      read: async () => (done ? { done: true, value: undefined } : ((done = true), { done: false, value: bytes })),
      cancel: async () => undefined,
    }),
  };
}
const pdfResponse = (bytes: Uint8Array) => ({ ok: true, headers: new Headers(), body: body(bytes) });

describe('parsePmcOaPdfLink', () => {
  it('returns the pdf link as https', () => {
    const xml = `<OA><records><record id="PMC1" license="CC BY">
      <link format="tgz" href="ftp://ftp.ncbi.nlm.nih.gov/pub/pmc/oa_package/a.tar.gz" />
      <link format="pdf" updated="2024-01-01" href="ftp://ftp.ncbi.nlm.nih.gov/pub/pmc/oa_pdf/a.pdf" />
    </record></records></OA>`;
    expect(parsePmcOaPdfLink(xml)).toBe('https://ftp.ncbi.nlm.nih.gov/pub/pmc/oa_pdf/a.pdf');
  });
  it('returns null when the article is not open access', () => {
    expect(parsePmcOaPdfLink('<OA><error code="idIsNotOpenAccess">not Open Access</error></OA>')).toBeNull();
  });
});

describe('findFreePdf', () => {
  it('uses Europe PMC first for PMC articles', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(pdfResponse(PDF));
    const toPages = jest.fn().mockResolvedValue(['page one']);
    const found = await findFreePdf({ pmcid: 'PMC123', doi: '10.1/x' }, { fetchImpl: fetchImpl as never, toPages });
    expect(found).toMatchObject({ source: 'pmc', url: europePmcPdfUrl('PMC123'), pages: ['page one'] });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('skips HTML answers and scanned PDFs, then falls through to the PMC OA service', async () => {
    const oaXml = '<OA><record><link format="pdf" href="ftp://ftp.ncbi.nlm.nih.gov/pub/pmc/oa_pdf/b.pdf"/></record></OA>';
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(pdfResponse(HTML)) // Europe PMC: not a PDF
      .mockResolvedValueOnce({ ok: true, text: async () => oaXml }) // OA service
      .mockResolvedValueOnce(pdfResponse(PDF)); // the OA PDF
    const toPages = jest.fn().mockResolvedValue(['text']);
    const found = await findFreePdf({ pmcid: 'PMC123', doi: null }, { fetchImpl: fetchImpl as never, toPages });
    expect(found?.url).toBe('https://ftp.ncbi.nlm.nih.gov/pub/pmc/oa_pdf/b.pdf');
  });

  it('returns null with nothing to try', async () => {
    expect(await findFreePdf({ pmcid: null, doi: null }, { fetchImpl: jest.fn() as never })).toBeNull();
  });
});

describe('unpaywallPdfUrls', () => {
  const OLD = process.env;
  afterEach(() => {
    process.env = OLD;
  });
  it('needs a contact email', async () => {
    process.env = { ...OLD, UNPAYWALL_EMAIL: '', NCBI_EMAIL: '' };
    const fetchImpl = jest.fn();
    expect(await unpaywallPdfUrls('10.1/x', fetchImpl as never)).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it('returns https PDF links, best first, without duplicates', async () => {
    process.env = { ...OLD, UNPAYWALL_EMAIL: 'dev@example.org' };
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        is_oa: true,
        best_oa_location: { url_for_pdf: 'https://a.org/1.pdf' },
        oa_locations: [{ url_for_pdf: 'https://a.org/1.pdf' }, { url_for_pdf: 'http://x/2.pdf' }, { url_for_pdf: 'https://b.org/3.pdf' }],
      }),
    });
    expect(await unpaywallPdfUrls('10.1/x', fetchImpl as never)).toEqual(['https://a.org/1.pdf', 'https://b.org/3.pdf']);
  });
});
