import { describe, it, expect } from 'vitest';
import { parseCsv, generateCsv } from '../../src/lib/utils/csv';

describe('CSV Utilities', () => {
  describe('parseCsv', () => {
    it('should parse simple rows and headers', () => {
      const csv = 'col1,col2,col3\nval1,val2,val3\nval4,val5,val6';
      const parsed = parseCsv(csv);
      expect(parsed).toEqual([
        ['col1', 'col2', 'col3'],
        ['val1', 'val2', 'val3'],
        ['val4', 'val5', 'val6'],
      ]);
    });

    it('should handle values wrapped in double quotes containing commas', () => {
      const csv = 'name,company\n"Doe, John",Microsoft\n"Smith, Jane",Google';
      const parsed = parseCsv(csv);
      expect(parsed).toEqual([
        ['name', 'company'],
        ['Doe, John', 'Microsoft'],
        ['Smith, Jane', 'Google'],
      ]);
    });

    it('should handle escaped quotes inside double quotes', () => {
      const csv = 'title,description\n"Developer","Works with ""Dataverse"" API"\n"Manager","Directs the ""Portal"" flow"';
      const parsed = parseCsv(csv);
      expect(parsed).toEqual([
        ['title', 'description'],
        ['Developer', 'Works with "Dataverse" API'],
        ['Manager', 'Directs the "Portal" flow'],
      ]);
    });

    it('should filter out empty rows', () => {
      const csv = 'col1,col2\n\nval1,val2\n  ,  \nval3,val4\n\n';
      const parsed = parseCsv(csv);
      expect(parsed).toEqual([
        ['col1', 'col2'],
        ['val1', 'val2'],
        ['val3', 'val4'],
      ]);
    });

    it('should parse CRLF newlines correctly', () => {
      const csv = 'col1,col2\r\nval1,val2\r\nval3,val4';
      const parsed = parseCsv(csv);
      expect(parsed).toEqual([
        ['col1', 'col2'],
        ['val1', 'val2'],
        ['val3', 'val4'],
      ]);
    });
  });

  describe('generateCsv', () => {
    it('should generate standard CSV strings', () => {
      const headers = ['col1', 'col2'];
      const rows = [
        ['val1', 'val2'],
        ['val3', 'val4'],
      ];
      const result = generateCsv(headers, rows);
      expect(result).toBe('col1,col2\nval1,val2\nval3,val4');
    });

    it('should automatically escape and quote values when needed', () => {
      const headers = ['name', 'details'];
      const rows = [
        ['Doe, John', 'Works with "OData" code'],
        ['Smith, Jane', 'Normal description'],
      ];
      const result = generateCsv(headers, rows);
      expect(result).toBe('name,details\n"Doe, John","Works with ""OData"" code"\n"Smith, Jane",Normal description');
    });

    it('should handle escaping correctly', () => {
      const headers = ['name', 'comment'];
      const rows = [
        ['Doe, John', 'Line 1\nLine 2'],
      ];
      const result = generateCsv(headers, rows);
      expect(result).toBe('name,comment\n"Doe, John","Line 1\nLine 2"');
    });
  });
});
