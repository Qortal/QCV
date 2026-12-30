import { expect, it } from 'vitest';
import { cvPdfFilename } from './cvPdf';
import { A4_PT, buildPdf } from './pdfWriter';

it('names the file after the account, without what a file system refuses', () => {
  expect(cvPdfFilename('Ada Lane')).toBe('Ada Lane CV.pdf');
  expect(cvPdfFilename('../a:b?')).toBe('a b CV.pdf');
  expect(cvPdfFilename('//')).toBe('Qortal account CV.pdf');
});

it('writes an A4 PDF with its pages and title', async () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const page = { jpeg, pixelWidth: 2, pixelHeight: 3, text: [{ text: 'Ünal (1)', x: 10, baseline: 20, width: 40, size: 9 }] };
  const pdf = buildPdf([page, page], { title: 'Ünal · CV', subject: 'x' });
  const text = await new Promise<string>((done) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.readAsText(pdf, 'latin1');
  });
  expect(pdf.type).toBe('application/pdf');
  expect(text.startsWith('%PDF-1.')).toBe(true);
  expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  expect(text.match(/\/Type \/Page\b/g)).toHaveLength(2);
  expect(text).toContain(`${A4_PT.width}`);
});
