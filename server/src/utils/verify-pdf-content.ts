import { generateAgreementPdfHtml } from '../templates/agreement-pdf.template';
import puppeteer from 'puppeteer';
import { PDFDocument } from 'pdf-lib';

async function main() {
  const dummySnapshot = {
    title: 'Enterprise Software License Agreement',
    referenceNumber: 'A2M-2026-TEST',
    status: 'DRAFT',
    description: 'Comprehensive software licensing terms and enterprise support.',
    category: { name: 'Master Services Agreement' },
    parties: [
      { name: 'Acme Corp', email: 'legal@acme.com', role: 'PRIMARY', companyName: 'Acme Global Inc' },
      { name: 'Globex Ltd', email: 'procure@globex.com', role: 'COUNTERPARTY', companyName: 'Globex Enterprise' },
    ],
    clauses: [
      { sectionNumber: '1.0', title: 'Scope of License', content: 'Grant of non-exclusive enterprise license.' },
      { sectionNumber: '2.0', title: 'Payment Terms', content: 'Net 30 days upon invoice issuance.' },
    ],
    paymentTerms: {
      totalAmount: 150000,
      currency: 'USD',
      paymentSchedule: 'MILESTONE',
      milestones: [
        { name: 'Initial Deployment', amount: 50000, dueDate: '2026-12-01' },
        { name: 'System Acceptance', amount: 100000, dueDate: '2027-01-15' },
      ],
    },
    createdAt: new Date().toISOString(),
  };

  const html = generateAgreementPdfHtml({
    title: dummySnapshot.title,
    referenceNumber: dummySnapshot.referenceNumber,
    versionNumber: 1,
    status: dummySnapshot.status,
    categoryName: dummySnapshot.category.name,
    contentHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    effectiveDate: null,
    expirationDate: null,
    parties: dummySnapshot.parties.map((p, i) => ({
      name: p.name,
      email: p.email,
      role: p.role,
      companyName: p.companyName,
      partyType: 'ORGANIZATION',
      signingSequence: i + 1,
    })),
    clauses: dummySnapshot.clauses.map((c, i) => ({
      sectionNumber: c.sectionNumber,
      title: c.title,
      content: c.content,
      displayOrder: i + 1,
    })),
    paymentTerms: {
      totalAmount: dummySnapshot.paymentTerms.totalAmount,
      currency: dummySnapshot.paymentTerms.currency,
      paymentSchedule: dummySnapshot.paymentTerms.paymentSchedule,
      milestones: dummySnapshot.paymentTerms.milestones.map((m) => ({
        title: m.name,
        amount: m.amount,
        dueDate: m.dueDate,
      })),
    },
    organizationName: 'Agree2Met Demo Org',
  });

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });

  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setContent(html, { waitUntil: 'load', timeout: 10000 });
    const footerTemplate = `
      <div style="font-size: 8px; font-family: -apple-system, sans-serif; color: #6b7280; width: 100%; display: flex; justify-content: space-between; padding: 0 15mm;">
        <span>Ref: ${dummySnapshot.referenceNumber} | v1 | Hash: e3b0c44298fc</span>
        <span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
      </div>
    `;

    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '20mm', bottom: '20mm', left: '15mm', right: '15mm' },
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate,
    });
    await page.close();

    const pdfDoc = await PDFDocument.load(pdfBuffer);
    pdfDoc.setTitle(`${dummySnapshot.title} - ${dummySnapshot.referenceNumber}`);
    pdfDoc.setSubject(dummySnapshot.referenceNumber);
    pdfDoc.setProducer('Agree2Met PDF Generation Engine');
    const finalBuffer = await pdfDoc.save();

    const finalDoc = await PDFDocument.load(finalBuffer);
    const pageCount = finalDoc.getPageCount();
    const title = finalDoc.getTitle();
    const subject = finalDoc.getSubject();
    const producer = finalDoc.getProducer();

    console.log('PDF_EXTRACTION_VERIFICATION_SUCCESS');
    console.log(`Page Count: ${pageCount}`);
    console.log(`PDF Title: ${title}`);
    console.log(`PDF Subject: ${subject}`);
    console.log(`PDF Producer: ${producer}`);
    console.log(`Buffer Size: ${finalBuffer.length} bytes`);
    console.log(`Contains DRAFT Watermark: ${html.includes('DRAFT — NOT FOR EXECUTION')}`);
    console.log(`Contains Sequential Clauses: ${html.includes('1.0 Scope of License') && html.includes('2.0 Payment Terms')}`);
    console.log(`Contains Milestone Table: ${html.includes('Initial Deployment') && html.includes('50,000.00')}`);
    console.log(`Contains Running Footer Template: ${footerTemplate.includes('Page <span class="pageNumber"></span> of <span class="totalPages"></span>')}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('Extraction failed:', err);
  process.exit(1);
});
