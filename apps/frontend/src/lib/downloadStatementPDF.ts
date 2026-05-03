'use client';
import type { StatementPDFData } from '@/components/pdf/StatementPDF';

async function buildStatementPDFBlob(data: StatementPDFData) {
  // Dynamic import to keep the heavy PDF lib out of the initial bundle
  const [{ pdf }, React, { StatementPDF }] = await Promise.all([
    import('@react-pdf/renderer'),
    import('react'),
    import('@/components/pdf/StatementPDF'),
  ]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return pdf(React.createElement(StatementPDF, { data }) as any).toBlob();
}

function safePdfFilename(filename: string) {
  return filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
}

export async function openStatementPDF(data: StatementPDFData, filename: string) {
  const blob = await buildStatementPDFBlob(data);
  const url = URL.createObjectURL(blob);

  const pdfWindow = window.open(url, '_blank');
  if (pdfWindow) {
    setTimeout(() => {
      try { pdfWindow.document.title = safePdfFilename(filename); } catch { /* ignored */ }
    }, 500);
  } else {
    const fallbackLink = document.createElement('a');
    fallbackLink.href = url;
    fallbackLink.target = '_blank';
    fallbackLink.rel = 'noopener noreferrer';
    document.body.appendChild(fallbackLink);
    fallbackLink.click();
    document.body.removeChild(fallbackLink);
  }

  setTimeout(() => URL.revokeObjectURL(url), 120000);
}

export async function downloadStatementPDF(data: StatementPDFData, filename: string) {
  const blob = await buildStatementPDFBlob(data);
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = safePdfFilename(filename);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);

  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
