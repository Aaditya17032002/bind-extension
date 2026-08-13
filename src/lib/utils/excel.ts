// ═══════════════════════════════════════════════════════════════
// Excel & CSV Utility — SheetJS interface for xlsx/csv imports
// ═══════════════════════════════════════════════════════════════

import * as XLSX from 'xlsx';
import { parseCsv } from './csv';

/**
 * Generates and downloads an Excel (.xlsx) file with headers and metadata rows.
 */
export interface ExcelSheet {
  name: string;
  rows: (string | number | boolean | null)[][];
  columnWidths?: number[];
}

function isBlankCell(value: string | number | boolean | null | undefined): boolean {
  if (value === null || value === undefined) return true;
  return String(value).trim() === '';
}

/** Drop workbook columns that are empty in every data row (header row stays as the source of names). */
export function dropEmptyColumns(
  headers: string[],
  rows: string[][]
): { headers: string[]; rows: string[][] } {
  if (headers.length === 0) return { headers, rows };
  const keep = headers.map((_, colIdx) => rows.some(row => !isBlankCell(row[colIdx])));
  if (!keep.some(Boolean)) {
    return { headers: headers.slice(0, 1), rows: rows.map(row => [row[0] ?? '']) };
  }
  return {
    headers: headers.filter((_, i) => keep[i]),
    rows: rows.map(row => row.filter((_, i) => keep[i])),
  };
}

export function sanitizeExcelSheetName(name: string, used: Set<string>): string {
  let base = name.replace(/[:\\/?*\[\]]/g, '_').trim() || 'Sheet';
  base = base.slice(0, 31);
  let candidate = base;
  let n = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = `_${n++}`;
    candidate = `${base.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

export function downloadExcelWorkbook(filename: string, sheets: ExcelSheet[]): void {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  for (const sheet of sheets) {
    if (!sheet.rows.length) continue;
    const name = sanitizeExcelSheetName(sheet.name, usedNames);
    const ws = XLSX.utils.aoa_to_sheet(sheet.rows);
    const headerCount = sheet.rows[0]?.length ?? 0;
    ws['!cols'] = sheet.columnWidths?.map(wch => ({ wch }))
      ?? Array.from({ length: headerCount }, () => ({ wch: 22 }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  }

  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Generates and downloads an Excel (.xlsx) file with headers and metadata rows.
 */
export function generateExcelTemplate(
  filename: string,
  sheetName: string,
  headers: string[],
  metadataRows: string[][]
): void {
  // Combine headers and metadata rows
  const allRows = [headers, ...metadataRows];
  
  const ws = XLSX.utils.aoa_to_sheet(allRows);
  
  // Set default column widths to make text readable
  ws['!cols'] = headers.map(() => ({ wch: 25 }));
  
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  
  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Parses an Excel (.xlsx/.xls) or CSV file into a 2D array of strings.
 */
export function parseExcelOrCsvFile(file: File): Promise<string[][]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const fileNameLower = file.name.toLowerCase();
    
    if (fileNameLower.endsWith('.csv')) {
      reader.onload = (e) => {
        const text = e.target?.result as string;
        try {
          const parsed = parseCsv(text);
          resolve(parsed);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = () => reject(new Error('Failed to read CSV file.'));
      reader.readAsText(file);
    } else {
      reader.onload = (e) => {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        try {
          const workbook = XLSX.read(data, { type: 'array' });
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];
          if (!worksheet) {
            resolve([]);
            return;
          }
          
          // Convert sheet to json array of arrays (AOA)
          // raw: false formats cells as strings
          // defval: "" fills empty cells with empty string
          const rows = XLSX.utils.sheet_to_json<any[]>(worksheet, {
            header: 1,
            raw: false,
            defval: "",
          });
          
          // Map to string[][] and trim values
          const stringRows = rows.map(row => 
            (Array.isArray(row) ? row : []).map(val => (val === null || val === undefined ? '' : String(val).trim()))
          );
          
          // Filter out completely empty rows
          const filteredRows = stringRows.filter(r => r.length > 0 && r.some(v => v !== ''));
          resolve(filteredRows);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = () => reject(new Error('Failed to read Excel file.'));
      reader.readAsArrayBuffer(file);
    }
  });
}
