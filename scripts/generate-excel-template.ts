import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  EXCEL_HEADERS,
  EXCEL_SHEET_NAME,
  EXCEL_TABLE_NAME,
  EXCEL_UNIQUE_KEY,
} from '../packages/shared/src/constants.js';

const workbookPath = path.resolve(process.cwd(), 'StayX_Final_Request_Integration.xlsx');

if (!fs.existsSync(workbookPath)) {
  console.error(`Missing workbook: ${workbookPath}`);
  process.exit(1);
}

const py = `
import json, zipfile, xml.etree.ElementTree as ET
ns = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
with zipfile.ZipFile(${JSON.stringify(workbookPath)}) as z:
    wb = ET.fromstring(z.read('xl/workbook.xml'))
    sheets = [s.attrib.get('name') for s in wb.findall('.//m:sheet', ns)]
    tbl = ET.fromstring(z.read('xl/tables/table1.xml'))
    table_name = tbl.attrib.get('name')
    cols = [c.attrib.get('name') for c in tbl.findall('.//m:tableColumn', ns)]
print(json.dumps({'sheets': sheets, 'tableName': table_name, 'columns': cols}))
`;

const parsed = JSON.parse(execFileSync('python3', ['-c', py], { encoding: 'utf8' })) as {
  sheets: string[];
  tableName: string;
  columns: string[];
};

const sheetOk = parsed.sheets.includes(EXCEL_SHEET_NAME);
const tableOk = parsed.tableName === EXCEL_TABLE_NAME;
const colsOk =
  parsed.columns.length === EXCEL_HEADERS.length &&
  parsed.columns.every((c, i) => c === EXCEL_HEADERS[i]);

console.log(`Workbook: ${workbookPath}`);
console.log(`Sheet (${EXCEL_SHEET_NAME}): ${sheetOk ? 'OK' : 'MISMATCH'} -> ${JSON.stringify(parsed.sheets)}`);
console.log(`Table (${EXCEL_TABLE_NAME}): ${tableOk ? 'OK' : 'MISMATCH'} -> ${parsed.tableName}`);
console.log(`Columns (${EXCEL_HEADERS.length}): ${colsOk ? 'OK' : 'MISMATCH'} -> ${parsed.columns.length}`);
console.log(`Unique key: ${EXCEL_UNIQUE_KEY}`);

if (!sheetOk || !tableOk || !colsOk) {
  console.error('Expected:', [...EXCEL_HEADERS]);
  console.error('Actual:  ', parsed.columns);
  process.exit(1);
}
