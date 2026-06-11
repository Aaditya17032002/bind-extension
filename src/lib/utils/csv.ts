// ═══════════════════════════════════════════════════════════════
// CSV Utilities — RFC 4180 compliant parser and generator
// ═══════════════════════════════════════════════════════════════

/**
 * Parses raw CSV string contents into a 2D array of rows and values.
 * Handles commas in quotes, escaped double quotes (""), and multiline values.
 */
export function parseCsv(csvText: string): string[][] {
  const result: string[][] = [];
  let row: string[] = [];
  let inQuotes = false;
  let currentValue = '';

  for (let i = 0; i < csvText.length; i++) {
    const char = csvText[i];
    const nextChar = csvText[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        // Escaped quote: "" inside a quoted string resolves to a single "
        currentValue += '"';
        i++; // skip next quote
      } else {
        // Toggle quote block
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      row.push(currentValue);
      currentValue = '';
    } else if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') {
        i++; // skip LF of CRLF
      }
      row.push(currentValue);
      result.push(row);
      row = [];
      currentValue = '';
    } else {
      currentValue += char;
    }
  }

  // Handle final row if there's no trailing newline
  if (currentValue || row.length > 0) {
    row.push(currentValue);
    result.push(row);
  }

  // Filter out completely empty rows
  return result
    .map(r => r.map(val => val.trim()))
    .filter(r => r.length > 0 && r.some(v => v !== ''));
}

/**
 * Generates an RFC-compliant CSV string from headers and data rows.
 * Automatically wraps values in double quotes if they contain commas, newlines, or double quotes.
 */
export function generateCsv(headers: string[], rows: string[][]): string {
  const escapeValue = (val: string | number | boolean | null | undefined) => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headerRow = headers.map(escapeValue).join(',');
  const dataRows = rows.map(row => row.map(escapeValue).join(','));
  return [headerRow, ...dataRows].join('\n');
}

/**
 * Triggers a client-side browser file download for a CSV string payload.
 */
export function downloadCsvFile(filename: string, content: string): void {
  const blob = new Blob([new Uint8Array([0xEF, 0xBB, 0xBF]), content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
