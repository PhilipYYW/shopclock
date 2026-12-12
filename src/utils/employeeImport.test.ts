import { describe, expect, it } from 'vitest';
import type { Employee } from '../types/attendance';
import { applyImportPlan, buildImportPlan, parseShift, parseTable } from './employeeImport';

const existing: Employee[] = [
  { id: 'emp-1', employeeId: 'MF-101', name: 'Marcus Vance', department: 'CNC', defaultShift: 'day', active: true, createdAt: 'x' },
  { id: 'emp-2', employeeId: 'MF-102', name: 'Devon Patel', department: 'Weld', defaultShift: 'day', active: true, createdAt: 'x' },
  { id: 'real-1', employeeId: 'S-001', name: '王小明', department: 'CNC', defaultShift: 'day', active: true, createdAt: 'x', annualLeaveDays: 10 }
];

describe('employee import', () => {
  it('parses Excel paste (tabs) and CSV with quotes', () => {
    expect(parseTable('A\tB\r\n1\t2\r\n')).toEqual([['A', 'B'], ['1', '2']]);
    expect(parseTable('﻿ID,Name\n1,"Lee, John"\n\n')).toEqual([['ID', 'Name'], ['1', 'Lee, John']]);
  });

  it('recognizes Chinese and English shift words', () => {
    expect(['Day', '日班', 'D', 'Night', '夜班', 'n'].map(parseShift)).toEqual(['day', 'day', 'day', 'night', 'night', 'night']);
    expect(parseShift('rotating')).toBeNull();
  });

  it('matches Chinese headers, adds new, updates by Employee ID and keeps blanks', () => {
    const text = '員工編號\t姓名\t部門\t班別\t年假\nS-001\t王小明\tCNC\t夜班\t\nS-002\t陳大文\tPress Brake\t日班\t12\n';
    const plan = buildImportPlan(text, existing, {}, ['emp-1', 'emp-2']);
    expect(plan.hasHeader).toBe(true);
    expect(plan.counts).toEqual({ new: 1, update: 1, same: 0, error: 0 });
    const upd = plan.rows[0].employee!;
    expect(upd.id).toBe('real-1');
    expect(upd.defaultShift).toBe('night');
    expect(upd.annualLeaveDays).toBe(10); // blank cell keeps existing value
    expect(plan.rows[1].employee!.annualLeaveDays).toBe(12);
    expect(plan.removableSamples.map((e) => e.id)).toEqual(['emp-1', 'emp-2']);

    const result = applyImportPlan(existing, plan, true);
    expect(result.map((e) => e.employeeId)).toEqual(['S-001', 'S-002']);
    expect(applyImportPlan(existing, plan, false)).toHaveLength(4);
  });

  it('works without a header row using the default column order', () => {
    const plan = buildImportPlan('S-010,Amy,QC,night,8', existing, {});
    expect(plan.hasHeader).toBe(false);
    expect(plan.rows[0].employee).toMatchObject({ employeeId: 'S-010', name: 'Amy', department: 'QC', defaultShift: 'night', annualLeaveDays: 8 });
  });

  it('reads a Family Day column and keeps it when blank', () => {
    const plan = buildImportPlan('ID,Name,Vacation,Family Day\nS-001,王小明,,\nS-050,Zed,10,1', existing, {});
    expect(plan.rows[1].employee).toMatchObject({ annualLeaveDays: 10, familyDayDays: 1 });
    const withFd = [{ ...existing[2], familyDayDays: 2 }];
    const again = buildImportPlan('ID,Name,Family Day\nS-001,王小明,', withFd, {});
    expect(again.rows[0].employee!.familyDayDays).toBe(2);
  });

  it('flags missing fields, duplicates and bad values', () => {
    const text = 'Employee ID,Name,Shift,Annual Leave\nS-1,,Day,5\nS-2,Bo,Day,5\ns-2,Bo again,Day,5\nS-3,Cy,rotating,abc\n';
    const plan = buildImportPlan(text, existing, {});
    expect(plan.rows.map((r) => r.kind)).toEqual(['error', 'new', 'error', 'new']);
    expect(plan.rows[2].error).toMatch(/Duplicate/);
    expect(plan.rows[3].warnings).toHaveLength(2);
    expect(plan.rows[3].employee!.defaultShift).toBe('day');
  });

  it('never removes sample employees that already have attendance records', () => {
    const records = { '2026-12-01__emp-1': { employeeId: 'emp-1' } } as never;
    const plan = buildImportPlan('ID,Name\nS-1,A', existing, records, ['emp-1', 'emp-2']);
    expect(plan.removableSamples.map((e) => e.id)).toEqual(['emp-2']);
  });
});
