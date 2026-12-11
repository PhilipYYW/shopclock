import type { AttendanceRecord, Employee } from '../types/attendance';

export interface AnnualLeaveSummary {
  allowance: number | null; // null = not set by manager
  used: number;
  remaining: number | null;
  over: boolean;
  overBy: number;
}

/** Counts days marked as Annual Leave for one employee in one calendar year. */
export function countAnnualLeaveUsed(
  records: Record<string, AttendanceRecord>,
  employeeId: string,
  year: number
): number {
  const prefix = `${year}-`;
  let used = 0;
  for (const rec of Object.values(records)) {
    if (rec.employeeId === employeeId && rec.status === 'annual_leave' && rec.date.startsWith(prefix)) {
      used += 1;
    }
  }
  return used;
}

export function getAnnualLeaveSummary(
  employee: Employee,
  records: Record<string, AttendanceRecord>,
  year: number
): AnnualLeaveSummary {
  const used = countAnnualLeaveUsed(records, employee.id, year);
  const allowance =
    typeof employee.annualLeaveDays === 'number' && Number.isFinite(employee.annualLeaveDays)
      ? employee.annualLeaveDays
      : null;
  const remaining = allowance === null ? null : allowance - used;
  const overBy = remaining !== null && remaining < 0 ? -remaining : 0;
  return { allowance, used, remaining, over: overBy > 0, overBy };
}
