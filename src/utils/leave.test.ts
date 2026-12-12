import { describe, expect, it } from 'vitest';
import type { AttendanceRecord, Employee } from '../types/attendance';
import { countAnnualLeaveUsed, getAnnualLeaveSummary } from './leave';

const emp: Employee = {
  id: 'e1',
  employeeId: 'MF-1',
  name: 'Test',
  department: 'QC',
  defaultShift: 'day',
  active: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  annualLeaveDays: 2
};

function rec(date: string, status: AttendanceRecord['status'], employeeId = 'e1'): AttendanceRecord {
  return {
    id: `${date}__${employeeId}`,
    date,
    employeeId,
    shift: 'day',
    status,
    clockIn: '06:00',
    clockOut: '14:00',
    unpaidBreakMinutes: 0,
    lateMinutes: 0,
    earlyLeaveMinutes: 0,
    overtimeOverrideMinutes: null,
    notes: '',
    updatedAt: ''
  };
}

describe('annual leave', () => {
  const records = Object.fromEntries(
    [
      rec('2026-03-02', 'annual_leave'),
      rec('2026-03-03', 'annual_leave'),
      rec('2026-03-04', 'annual_leave'),
      rec('2026-03-05', 'sick_leave'),
      rec('2025-12-30', 'annual_leave'),
      rec('2026-03-02', 'annual_leave', 'e2')
    ].map((r) => [r.id, r])
  );

  it('counts only this employee, this year, annual leave', () => {
    expect(countAnnualLeaveUsed(records, 'e1', 2026)).toBe(3);
    expect(countAnnualLeaveUsed(records, 'e1', 2025)).toBe(1);
  });

  it('flags when over the allowance', () => {
    const s = getAnnualLeaveSummary(emp, records, 2026);
    expect(s).toMatchObject({ allowance: 2, used: 3, remaining: -1, over: true, overBy: 1 });
  });

  it('has no alert when allowance is not set', () => {
    const s = getAnnualLeaveSummary({ ...emp, annualLeaveDays: undefined }, records, 2026);
    expect(s.allowance).toBeNull();
    expect(s.over).toBe(false);
  });
});

import { countWcbDays, getLeaveSummary } from './leave';

describe('Vacation / Family Day / WCB', () => {
  const emp = { id: 'e1', employeeId: 'S-1', name: 'A', department: 'X', defaultShift: 'day', active: true, createdAt: '', annualLeaveDays: 10, familyDayDays: 1 } as never;
  const rec = (date: string, status: string) => ({ id: `${date}__e1`, date, employeeId: 'e1', status }) as never;
  const records = {
    a: rec('2026-03-02', 'annual_leave'),
    b: rec('2026-03-03', 'family_day'),
    c: rec('2026-03-04', 'family_day'),
    d: rec('2026-03-05', 'work_injury'),
    e: rec('2025-12-31', 'family_day')
  } as never;

  it('tracks each allowance separately and per calendar year', () => {
    expect(getLeaveSummary(emp, records, 2026, 'annual_leave')).toMatchObject({ used: 1, remaining: 9, over: false });
    expect(getLeaveSummary(emp, records, 2026, 'family_day')).toMatchObject({ used: 2, over: true, overBy: 1 });
  });

  it('counts WCB days with no limit', () => {
    expect(countWcbDays(records, 'e1', 2026)).toBe(1);
  });
});
