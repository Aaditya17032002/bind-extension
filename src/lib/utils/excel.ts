// ═══════════════════════════════════════════════════════════════
// Excel & CSV Utility — SheetJS interface for xlsx/csv imports
// ═══════════════════════════════════════════════════════════════

import * as XLSX from 'xlsx';
import { parseCsv } from './csv';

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
