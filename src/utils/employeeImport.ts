import type { AttendanceRecord, Employee, ShiftType } from '../types/attendance';

/**
 * Employee import: paste cells straight from Excel (tab separated) or load a CSV file.
 * Rows are matched to existing employees by Employee ID; nothing touches attendance records.
 */

export type ImportField = 'employeeId' | 'name' | 'department' | 'shift' | 'annualLeave' | 'familyDay' | 'active';

/** Column header synonyms (lower-case, spaces/underscores/dashes removed). */
const HEADER_SYNONYMS: Record<ImportField, string[]> = {
  employeeId: ['employeeid', 'empid', 'id', 'staffid', 'no', 'number', 'employeeno', '員工編號', '編號', '工號', '員編'],
  name: ['name', 'employeename', 'fullname', 'employee', 'staff', '姓名', '名字', '員工', '員工姓名'],
  department: ['department', 'dept', 'team', 'area', 'section', '部門', '單位', '組別'],
  shift: ['shift', 'defaultshift', 'shifttype', '班別', '班', '班次'],
  annualLeave: [
    'annualleave', 'annualleavedays', 'leave', 'leavedays', 'vacation', 'vacationdays', 'al',
    'allowance', 'vacationallowance', '年假', '特休', '可休假天數', '年假天數', '特休天數'
  ],
  familyDay: ['familyday', 'familydays', 'familydayallowance', 'fd', 'family', '家庭日', '家庭日天數'],
  active: ['active', 'status', '在職', '狀態']
};

/** Column order used when the first row is not a header row. */
const DEFAULT_ORDER: ImportField[] = ['employeeId', 'name', 'department', 'shift', 'annualLeave', 'familyDay'];

function normalizeHeader(cell: string): string {
  return cell.toLowerCase().replace(/[\s_\-.#()（）]/g, '');
}

/** Splits CSV or tab-separated text into rows of trimmed cells (handles quoted cells). */
export function parseTable(text: string): string[][] {
  const clean = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const firstLine = clean.split('\n', 1)[0] ?? '';
  const delimiter = firstLine.includes('\t') ? '\t' : firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  rows.push(row);

  return rows.filter((r) => r.some((c) => c !== ''));
}

/** Works out which column holds which field; returns null mapping when row 0 is data, not headers. */
export function detectColumns(firstRow: string[]): { map: Partial<Record<ImportField, number>>; hasHeader: boolean } {
  const map: Partial<Record<ImportField, number>> = {};
  firstRow.forEach((cell, idx) => {
    const key = normalizeHeader(cell);
    (Object.keys(HEADER_SYNONYMS) as ImportField[]).forEach((field) => {
      if (map[field] === undefined && HEADER_SYNONYMS[field].includes(key)) map[field] = idx;
    });
  });
  if (map.employeeId !== undefined || map.name !== undefined) {
    return { map, hasHeader: true };
  }
  const fallback: Partial<Record<ImportField, number>> = {};
  DEFAULT_ORDER.forEach((f, i) => (fallback[f] = i));
  return { map: fallback, hasHeader: false };
}

export function parseShift(value: string): ShiftType | null {
  const v = value.trim().toLowerCase();
  if (!v) return null;
  if (['day', 'd', 'days', 'dayshift', 'am', '日', '日班', '早', '早班', '白班'].includes(v.replace(/\s/g, ''))) return 'day';
  if (['night', 'n', 'nights', 'nightshift', 'pm', 'swing', '夜', '夜班', '晚', '晚班', '小夜', '小夜班'].includes(v.replace(/\s/g, ''))) return 'night';
  return null;
}

function parseActive(value: string): boolean | null {
  const v = value.trim().toLowerCase();
  if (!v) return null;
  if (['active', 'yes', 'y', 'true', '1', '在職', '是'].includes(v)) return true;
  if (['inactive', 'no', 'n', 'false', '0', '離職', '否', 'terminated', 'left'].includes(v)) return false;
  return null;
}

export type ImportRowKind = 'new' | 'update' | 'same' | 'error';

export interface ImportRow {
  line: number; // 1-based row number as seen in Excel
  kind: ImportRowKind;
  employee?: Employee;
  changes?: string[];
  warnings: string[];
  error?: string;
}

export interface ImportPlan {
  rows: ImportRow[];
  hasHeader: boolean;
  detectedColumns: ImportField[];
  counts: Record<ImportRowKind, number>;
  /** sample employees that can safely be removed (not in the file, no attendance records) */
  removableSamples: Employee[];
}

let idCounter = 0;
function newEmployeeId(): string {
  idCounter += 1;
  return `emp-${Date.now().toString(36)}-${idCounter}-${Math.random().toString(36).slice(2, 6)}`;
}

export function buildImportPlan(
  text: string,
  existing: Employee[],
  records: Record<string, AttendanceRecord>,
  sampleIds: string[] = []
): ImportPlan {
  const table = parseTable(text);
  const counts: Record<ImportRowKind, number> = { new: 0, update: 0, same: 0, error: 0 };
  if (table.length === 0) {
    return { rows: [], hasHeader: false, detectedColumns: [], counts, removableSamples: [] };
  }

  const { map, hasHeader } = detectColumns(table[0]);
  const dataRows = hasHeader ? table.slice(1) : table;
  const byEmpId = new Map(existing.map((e) => [e.employeeId.trim().toLowerCase(), e]));
  const seen = new Set<string>();
  const rows: ImportRow[] = [];

  const get = (cells: string[], field: ImportField) => {
    const idx = map[field];
    return idx === undefined ? '' : (cells[idx] ?? '').trim();
  };

  dataRows.forEach((cells, i) => {
    const line = i + 1 + (hasHeader ? 1 : 0);
    const warnings: string[] = [];
    const employeeId = get(cells, 'employeeId');
    const name = get(cells, 'name');

    if (!employeeId || !name) {
      rows.push({ line, kind: 'error', warnings, error: !employeeId ? 'Missing Employee ID' : 'Missing name' });
      return;
    }
    const key = employeeId.toLowerCase();
    if (seen.has(key)) {
      rows.push({ line, kind: 'error', warnings, error: `Duplicate Employee ID ${employeeId} in this list` });
      return;
    }
    seen.add(key);

    const current = byEmpId.get(key);

    const shiftRaw = get(cells, 'shift');
    let shift = parseShift(shiftRaw);
    if (shiftRaw && !shift) warnings.push(`Shift "${shiftRaw}" not recognized`);
    if (!shift) shift = current?.defaultShift ?? 'day';

    const leaveRaw = get(cells, 'annualLeave');
    let annualLeaveDays = current?.annualLeaveDays;
    if (leaveRaw) {
      const n = Number(leaveRaw.replace(/[^\d.]/g, ''));
      if (Number.isFinite(n) && /\d/.test(leaveRaw) && n >= 0 && n <= 366) {
        annualLeaveDays = Math.round(n * 2) / 2;
      } else {
        warnings.push(`Annual leave "${leaveRaw}" not a number`);
      }
    }

    const familyRaw = get(cells, 'familyDay');
    let familyDayDays = current?.familyDayDays;
    if (familyRaw) {
      const n = Number(familyRaw.replace(/[^\d.]/g, ''));
      if (Number.isFinite(n) && /\d/.test(familyRaw) && n >= 0 && n <= 366) {
        familyDayDays = Math.round(n * 2) / 2;
      } else {
        warnings.push(`Family Day "${familyRaw}" not a number`);
      }
    }

    const activeRaw = get(cells, 'active');
    const activeParsed = parseActive(activeRaw);
    if (activeRaw && activeParsed === null) warnings.push(`Status "${activeRaw}" not recognized`);
    const active = activeParsed ?? current?.active ?? true;

    const department = get(cells, 'department') || current?.department || 'General';

    if (current) {
      const updated: Employee = { ...current, name, department, defaultShift: shift, active };
      if (annualLeaveDays !== undefined) updated.annualLeaveDays = annualLeaveDays;
      if (familyDayDays !== undefined) updated.familyDayDays = familyDayDays;
      const changes: string[] = [];
      if (current.name !== updated.name) changes.push(`name → ${updated.name}`);
      if (current.department !== updated.department) changes.push(`dept → ${updated.department}`);
      if (current.defaultShift !== updated.defaultShift) changes.push(`shift → ${updated.defaultShift}`);
      if (current.annualLeaveDays !== updated.annualLeaveDays) changes.push(`vacation → ${updated.annualLeaveDays}d`);
      if (current.familyDayDays !== updated.familyDayDays) changes.push(`family day → ${updated.familyDayDays}d`);
      if (current.active !== updated.active) changes.push(updated.active ? 'active' : 'inactive');
      rows.push({ line, kind: changes.length ? 'update' : 'same', employee: updated, changes, warnings });
    } else {
      const created: Employee = {
        id: newEmployeeId(),
        employeeId,
        name,
        department,
        defaultShift: shift,
        active,
        createdAt: new Date().toISOString()
      };
      if (annualLeaveDays !== undefined) created.annualLeaveDays = annualLeaveDays;
      if (familyDayDays !== undefined) created.familyDayDays = familyDayDays;
      rows.push({ line, kind: 'new', employee: created, warnings });
    }
  });

  rows.forEach((r) => (counts[r.kind] += 1));

  const usedIds = new Set(Object.values(records).map((r) => r.employeeId));
  const removableSamples = existing.filter(
    (e) => sampleIds.includes(e.id) && !seen.has(e.employeeId.trim().toLowerCase()) && !usedIds.has(e.id)
  );

  const detectedColumns = (Object.keys(map) as ImportField[]).filter((f) => map[f] !== undefined);
  return { rows, hasHeader, detectedColumns, counts, removableSamples };
}

/** Applies a plan: adds new employees, updates matched ones, optionally removes sample crew. */
export function applyImportPlan(
  employees: Employee[],
  plan: ImportPlan,
  removeSamples: boolean
): Employee[] {
  const updates = new Map<string, Employee>();
  const additions: Employee[] = [];
  for (const r of plan.rows) {
    if (r.kind === 'update' && r.employee) updates.set(r.employee.id, r.employee);
    if (r.kind === 'new' && r.employee) additions.push(r.employee);
  }
  const removeIds = new Set(removeSamples ? plan.removableSamples.map((e) => e.id) : []);
  return [
    ...employees.filter((e) => !removeIds.has(e.id)).map((e) => updates.get(e.id) ?? e),
    ...additions
  ];
}

export const IMPORT_TEMPLATE_CSV =
  'Employee ID,Name,Department,Shift,Vacation,Family Day\n' +
  'MF-101,Wang Xiaoming,CNC Machining,Day,10,1\n' +
  'MF-201,John Lee,Welding & Fab,Night,15,1\n';

/** Reads an uploaded CSV, falling back to Big5 for Excel "CSV (Comma delimited)" files saved on Traditional Chinese Windows. */
export async function readCsvFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    try {
      return new TextDecoder('big5').decode(buf);
    } catch {
      return new TextDecoder('utf-8').decode(buf);
    }
  }
}
