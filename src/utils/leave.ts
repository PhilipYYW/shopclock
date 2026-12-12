import type { AttendanceRecord, AttendanceStatus, Employee } from '../types/attendance';

/** Leave types that have a yearly allowance the manager enters per person. */
export type AllowanceKind = 'annual_leave' | 'family_day';

export const ALLOWANCE_KINDS: AllowanceKind[] = ['annual_leave', 'family_day'];

export const ALLOWANCE_LABELS: Record<AllowanceKind, string> = {
  annual_leave: 'Vacation',
  family_day: 'Family Day'
};

export interface AnnualLeaveSummary {
  allowance: number | null; // null = not set by manager
  used: number;
  remaining: number | null;
  over: boolean;
  overBy: number;
}

/** Counts days marked with one status for one employee in one calendar year. */
export function countStatusDays(
  records: Record<string, AttendanceRecord>,
  employeeId: string,
  year: number,
  status: AttendanceStatus
): number {
  const prefix = `${year}-`;
  let used = 0;
  for (const rec of Object.values(records)) {
    if (rec.employeeId === employeeId && rec.status === status && rec.date.startsWith(prefix)) {
      used += 1;
    }
  }
  return used;
}

export function allowanceOf(employee: Employee, kind: AllowanceKind): number | null {
  const value = kind === 'annual_leave' ? employee.annualLeaveDays : employee.familyDayDays;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Vacation / Family Day balance for one calendar year. */
export function getLeaveSummary(
  employee: Employee,
  records: Record<string, AttendanceRecord>,
  year: number,
  kind: AllowanceKind
): AnnualLeaveSummary {
  const used = countStatusDays(records, employee.id, year, kind);
  const allowance = allowanceOf(employee, kind);
  const remaining = allowance === null ? null : allowance - used;
  const overBy = remaining !== null && remaining < 0 ? -remaining : 0;
  return { allowance, used, remaining, over: overBy > 0, overBy };
}

/** WorkSafe (WCB) days have no allowance; only the days taken are counted. */
export function countWcbDays(records: Record<string, AttendanceRecord>, employeeId: string, year: number): number {
  return countStatusDays(records, employeeId, year, 'work_injury');
}

export function countAnnualLeaveUsed(
  records: Record<string, AttendanceRecord>,
  employeeId: string,
  year: number
): number {
  return countStatusDays(records, employeeId, year, 'annual_leave');
}

export function getAnnualLeaveSummary(
  employee: Employee,
  records: Record<string, AttendanceRecord>,
  year: number
): AnnualLeaveSummary {
  return getLeaveSummary(employee, records, year, 'annual_leave');
}
