import { describe, it, expect } from 'vitest';

describe('Excel & CSV Instruction Row Filtering', () => {
  it('should correctly filter out metadata/instruction rows containing Type: and Display: keywords', () => {
    const rawRows = [
      ['dcspl_casenewid', 'name', 'parentcustomerid_account@odata.bind'],
      ['Type: Primary Key (GUID) | Required: Yes', 'Type: String (Max: 100) | Required: Yes', 'Type: Lookup to: account | Required: No'],
      ['Display: Case ID | Description: Primary Key', 'Display: Case Name | Description: Name', 'Display: Account | Description: Account lookup'],
      ['guid-1111-2222', 'Test Case A', '/accounts(guid-9999)'],
      ['guid-3333-4444', 'Test Case B', ''],
    ];

    // Extraction algorithm used in BulkOperations.tsx
    const dataRows = rawRows.slice(1).filter((row, idx) => {
      if (idx === 0 || idx === 1) {
        const firstCell = row[0];
        if (typeof firstCell === 'string' && (firstCell.trim().startsWith('Type:') || firstCell.trim().startsWith('Display:'))) {
          return false;
        }
      }
      return true;
    });

    expect(dataRows).toEqual([
      ['guid-1111-2222', 'Test Case A', '/accounts(guid-9999)'],
      ['guid-3333-4444', 'Test Case B', ''],
    ]);
  });

  it('should not filter out normal data rows even if values contain lookup targets or guid formats', () => {
    const rawRows = [
      ['name', 'description'],
      ['Type: Case B', 'This is display value'], // Should get filtered since first cell starts with "Type:" and idx is 0
      ['Real Name', 'Type: This is inside description text and should not filter'],
    ];

    const dataRows = rawRows.slice(1).filter((row, idx) => {
      if (idx === 0 || idx === 1) {
        const firstCell = row[0];
        if (typeof firstCell === 'string' && (firstCell.trim().startsWith('Type:') || firstCell.trim().startsWith('Display:'))) {
          return false;
        }
      }
      return true;
    });

    expect(dataRows).toEqual([
      ['Real Name', 'Type: This is inside description text and should not filter'],
    ]);
  });
});
