// Check what text the Deep Read reader gets from a real PDF (unpdf can't run under Jest).
// Usage: npx tsx scripts/articles/check-pdf.mjs path/to/article.pdf [...]
import { readFile } from 'node:fs/promises';
import { pdfToPages } from '../../src/lib/articles/pdf.ts';

for (const file of process.argv.slice(2)) {
  try {
    const pages = await pdfToPages(new Uint8Array(await readFile(file)));
    console.log(`${file}: ${pages.length} pages, ${pages.join('').length} characters`);
    pages.forEach((p, i) => console.log(`  p${String(i + 1).padEnd(4)} ${p.length} chars: ${p.slice(0, 70).replace(/\n/g, ' ')}…`));
  } catch (err) {
    console.log(`${file}: ${err.name}: ${err.message}`);
  }
}
