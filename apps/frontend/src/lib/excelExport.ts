'use client';

import type { CellObject, SheetData, SheetOptions } from 'write-excel-file/browser';

export interface ExcelExportColumn {
  header: string;
  width: number;
  align?: 'left' | 'right' | 'center';
  isAmount?: boolean;
}

export interface ExcelExportConfig {
  filename: string;
  sheetName: string;
  title: string;
  company: {
    name?: string | null;
    gstin?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
  } | null | undefined;
  metadata: Array<[string, string]>;
  columns: ExcelExportColumn[];
  rows: Array<Array<string | number | null>>;
  totals?: Array<string | number | null>;
}

interface ExcelStyledCell extends Omit<CellObject, 'value' | 'type'> {
  value?: string | number;
  type?: StringConstructor | NumberConstructor;
}

type ExcelCell = string | number | null | undefined | ExcelStyledCell;

const INDIAN_NUM = '#,##,##0';
const BORDER = '#D1D5DB';
const DARK = '#1A1D23';

function emptySpans(size: number) {
  return Array.from({ length: Math.max(0, size - 1) }, () => null);
}

function fullWidthCell(value: string, span: number, extra?: Omit<ExcelStyledCell, 'value' | 'columnSpan'>): ExcelCell[] {
  return [
    {
      value,
      columnSpan: span,
      ...extra,
    },
    ...emptySpans(span),
  ];
}

function dataCell(value: string | number | null, column: ExcelExportColumn, bold = false): ExcelStyledCell {
  const isNumber = typeof value === 'number';
  const cell: ExcelStyledCell = {
    align: column.isAmount ? 'right' : (column.align ?? 'left'),
    alignVertical: 'center',
    fontSize: bold ? 11 : 10.5,
    fontWeight: bold ? 'bold' : undefined,
    textColor: DARK,
    borderColor: BORDER,
    borderStyle: 'thin',
    format: column.isAmount && isNumber ? INDIAN_NUM : undefined,
  };

  if (value !== null) {
    cell.value = value;
    cell.type = isNumber ? Number : String;
  }

  return cell;
}

export async function downloadStyledExcel(cfg: ExcelExportConfig): Promise<void> {
  const { default: writeExcelFile } = await import('write-excel-file/browser');

  const today = new Date();
  const fmtDate = (value: Date) =>
    value.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  const addressBlock = [
    (cfg.company?.address ?? '').trim(),
    [cfg.company?.city, cfg.company?.state].filter(Boolean).join(', '),
  ]
    .filter(Boolean)
    .join('\n');

  const data: SheetData = [
    fullWidthCell(cfg.title, cfg.columns.length, {
      height: 28,
      fontFamily: 'Calibri',
      fontSize: 16,
      fontWeight: 'bold',
      textColor: DARK,
      align: 'center',
      alignVertical: 'center',
    }),
    fullWidthCell(cfg.company?.name ?? '—', cfg.columns.length, {
      fontFamily: 'Calibri',
      fontSize: 12,
      fontWeight: 'bold',
      textColor: DARK,
      align: 'left',
      alignVertical: 'center',
    }),
    fullWidthCell(cfg.company?.gstin ? `GSTIN: ${cfg.company.gstin}` : '', cfg.columns.length, {
      fontFamily: 'Calibri',
      fontSize: 11,
      fontWeight: 'bold',
      textColor: DARK,
      align: 'left',
      alignVertical: 'center',
    }),
    fullWidthCell(addressBlock, cfg.columns.length, {
      height: Math.max(18, addressBlock.split('\n').filter(Boolean).length * 14),
      fontFamily: 'Calibri',
      fontSize: 10,
      textColor: '#6B7280',
      align: 'left',
      alignVertical: 'top',
      wrap: true,
    }),
    [],
  ];

  cfg.metadata.forEach(([label, value]) => {
    data.push([
      {
        value: label,
        fontFamily: 'Calibri',
        fontSize: 10.5,
        fontWeight: 'bold',
        textColor: DARK,
      },
      {
        value,
        fontFamily: 'Calibri',
        fontSize: 10.5,
        fontWeight: 'bold',
        textColor: DARK,
      },
    ]);
  });

  if (!cfg.metadata.some(([label]) => /generated/i.test(label))) {
    data.push([
      {
        value: 'Generated on',
        fontFamily: 'Calibri',
        fontSize: 10.5,
        fontWeight: 'bold',
        textColor: DARK,
      },
      {
        value: fmtDate(today),
        fontFamily: 'Calibri',
        fontSize: 10.5,
        fontWeight: 'bold',
        textColor: DARK,
      },
    ]);
  }

  data.push([]);

  data.push(
    cfg.columns.map((column) => ({
      value: column.header,
      fontFamily: 'Calibri',
      fontSize: 11,
      fontWeight: 'bold',
      textColor: DARK,
      backgroundColor: '#F3F4F6',
      borderColor: BORDER,
      borderStyle: 'thin',
      align: column.isAmount ? 'right' : (column.align ?? 'center'),
      alignVertical: 'center',
    })),
  );

  const stickyRowsCount = data.length + 1;

  cfg.rows.forEach((row) => {
    data.push(row.map((value, index) => dataCell(value, cfg.columns[index])));
  });

  if (cfg.totals && cfg.rows.length > 0) {
    data.push([]);
    data.push(
      cfg.totals.map((value, index) => ({
        ...dataCell(value, cfg.columns[index], true),
        backgroundColor: '#F9FAFB',
        topBorderColor: DARK,
        topBorderStyle: 'medium',
      })),
    );
  }

  const sheetOptions: SheetOptions<Blob> = {
    sheet: cfg.sheetName,
    columns: cfg.columns.map((column) => ({ width: column.width })),
    stickyRowsCount,
  };

  await writeExcelFile(
    data,
    sheetOptions,
    {
      fontFamily: 'Calibri',
      fontSize: 11,
    },
  ).toFile(cfg.filename.endsWith('.xlsx') ? cfg.filename : `${cfg.filename}.xlsx`);
}
