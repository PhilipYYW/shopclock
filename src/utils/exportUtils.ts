import type { AttendanceRecord, DayConfig, Employee } from '../types/attendance';
import {
  calculateRecordHours,
  getDayKind,
  isWorkedStatus,
  OT_REASON_LABELS,
  STATUS_MAP
} from './attendanceEngine';
import { formatDateISO } from './bcHolidays';

export interface EmployeeMonthlyStats {
  employee: Employee;
  workedDays: number;
  regularHours: number;
  weekdayOtHours: number;
  holidayOtHours: number;
  totalOtHours: number;
  mealOtHours: number;
  meals: number;
  totalWorkedHours: number;
  lateCount: number;
  lateMinutes: number;
  earlyLeaveCount: number;
  earlyLeaveMinutes: number;
  unpaidBreakMinutes: number;
  annualLeaveDays: number;
  familyDayDays: number;
  sickLeaveDays: number;
  personalLeaveDays: number;
  wcbDays: number;
  statOffDays: number;
  otherLeaveDays: number;
  awolDays: number;
}

export function computeMonthlySummary(
  year: number,
  monthIndex: number,
  employees: Employee[],
  records: Record<string, AttendanceRecord>,
  dayOverrides: Record<string, DayConfig>
): EmployeeMonthlyStats[] {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  return employees.map((employee) => {
    let workedDays = 0;
    let regularMin = 0;
    let weekdayOtMin = 0;
    let holidayOtMin = 0;
    let totalWorkedMin = 0;
    let mealOtMin = 0;
    let meals = 0;
    let lateCount = 0;
    let lateMinutes = 0;
    let earlyLeaveCount = 0;
    let earlyLeaveMinutes = 0;
    let unpaidBreakMinutes = 0;
    let annualLeaveDays = 0;
    let familyDayDays = 0;
    let sickLeaveDays = 0;
    let personalLeaveDays = 0;
    let wcbDays = 0;
    let statOffDays = 0;
    let otherLeaveDays = 0;
    let awolDays = 0;

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = formatDateISO(year, monthIndex, day);
      const rec = records[`${dateStr}__${employee.id}`];
      if (!rec) continue;

      const dayInfo = getDayKind(dateStr, dayOverrides);
      const hours = calculateRecordHours(rec, dayInfo);

      if (isWorkedStatus(rec.status)) {
        workedDays += 1;
        regularMin += hours.regularMinutes;
        weekdayOtMin += hours.weekdayOvertimeMinutes;
        holidayOtMin += hours.holidayOvertimeMinutes;
        totalWorkedMin += hours.workedMinutes;
        mealOtMin += hours.mealOtMinutes;
        meals += hours.meals;
        unpaidBreakMinutes += rec.unpaidBreakMinutes || 0;

        if (rec.lateMinutes > 0 || rec.status === 'late' || rec.status === 'late_early') {
          lateCount += 1;
          lateMinutes += rec.lateMinutes || 0;
        }
        if (
          rec.earlyLeaveMinutes > 0 ||
          rec.status === 'early_leave' ||
          rec.status === 'late_early'
        ) {
          earlyLeaveCount += 1;
          earlyLeaveMinutes += rec.earlyLeaveMinutes || 0;
        }
      } else {
        switch (rec.status) {
          case 'annual_leave':
            annualLeaveDays += 1;
            break;
          case 'family_day':
            familyDayDays += 1;
            break;
          case 'sick_leave':
            sickLeaveDays += 1;
            break;
          case 'personal_leave':
            personalLeaveDays += 1;
            break;
          case 'work_injury':
            wcbDays += 1;
            break;
          case 'stat_holiday':
            statOffDays += 1;
            break;
          case 'awol':
            awolDays += 1;
            break;
          case 'official_leave':
          case 'marriage_leave':
          case 'bereavement_leave':
            otherLeaveDays += 1;
            break;
        }
      }
    }

    const toHours = (m: number) => Math.round((m / 60) * 100) / 100;

    return {
      employee,
      workedDays,
      regularHours: toHours(regularMin),
      weekdayOtHours: toHours(weekdayOtMin),
      holidayOtHours: toHours(holidayOtMin),
      totalOtHours: toHours(weekdayOtMin + holidayOtMin),
      mealOtHours: toHours(mealOtMin),
      meals,
      totalWorkedHours: toHours(totalWorkedMin),
      lateCount,
      lateMinutes,
      earlyLeaveCount,
      earlyLeaveMinutes,
      unpaidBreakMinutes,
      annualLeaveDays,
      familyDayDays,
      sickLeaveDays,
      personalLeaveDays,
      wcbDays,
      statOffDays,
      otherLeaveDays,
      awolDays
    };
  });
}

function csvCell(val: string | number): string {
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildMonthlySummaryCSV(
  year: number,
  monthIndex: number,
  stats: EmployeeMonthlyStats[],
  employees: Employee[],
  records: Record<string, AttendanceRecord>,
  dayOverrides: Record<string, DayConfig>
): string {
  const monthLabel = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const lines: string[] = [];

  lines.push(`ShopClock Monthly Attendance Summary (${monthLabel})`);
  lines.push(
    [
      'Employee ID',
      'Name',
      'Department',
      'Default Shift',
      'Worked Days',
      'Regular Hours',
      'Weekday OT Hours',
      'Holiday OT Hours',
      'Total OT Hours',
      'Meal OT Hours',
      'Meals',
      'Total Worked Hours',
      'Late Count',
      'Late Minutes',
      'Early Leave Count',
      'Early Leave Minutes',
      'Unpaid Break (min)',
      'Vacation (d)',
      'Family Day (d)',
      'Sick Leave (d)',
      'Personal Leave (d)',
      'WCB Injury (d)',
      'Stat Off (d)',
      'Other Leave (d)',
      'AWOL (d)'
    ].join(',')
  );

  for (const row of stats) {
    lines.push(
      [
        csvCell(row.employee.employeeId),
        csvCell(row.employee.name),
        csvCell(row.employee.department),
        csvCell(row.employee.defaultShift.toUpperCase()),
        row.workedDays,
        row.regularHours,
        row.weekdayOtHours,
        row.holidayOtHours,
        row.totalOtHours,
        row.mealOtHours,
        row.meals,
        row.totalWorkedHours,
        row.lateCount,
        row.lateMinutes,
        row.earlyLeaveCount,
        row.earlyLeaveMinutes,
        row.unpaidBreakMinutes,
        row.annualLeaveDays,
        row.familyDayDays,
        row.sickLeaveDays,
        row.personalLeaveDays,
        row.wcbDays,
        row.statOffDays,
        row.otherLeaveDays,
        row.awolDays
      ].join(',')
    );
  }

  lines.push('');
  lines.push(`Daily Detail Logs (${monthLabel})`);
  lines.push(
    [
      'Date',
      'Day Type',
      'Employee ID',
      'Name',
      'Shift',
      'Status',
      'Clock In',
      'Clock Out',
      'No Paid Break (min)',
      'Regular Hours',
      'Weekday OT Hours',
      'Holiday OT Hours',
      'OT Rule',
      'Meal OT Hours',
      'Meals',
      'Late (min)',
      'Early Leave (min)',
      'Notes'
    ].join(',')
  );

  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = formatDateISO(year, monthIndex, day);
    const dayInfo = getDayKind(dateStr, dayOverrides);
    const dayTypeLabel = dayInfo.isHoliday
      ? dayInfo.holidayName || 'Weekend/Holiday'
      : dayInfo.isFriday
      ? 'Friday (No Night Shift)'
      : 'Workday';

    for (const emp of employees) {
      const rec = records[`${dateStr}__${emp.id}`];
      if (!rec) continue;
      const hrs = calculateRecordHours(rec, dayInfo);
      lines.push(
        [
          dateStr,
          csvCell(dayTypeLabel),
          csvCell(emp.employeeId),
          csvCell(emp.name),
          rec.shift.toUpperCase(),
          csvCell(STATUS_MAP[rec.status].label),
          isWorkedStatus(rec.status) ? rec.clockIn : '',
          isWorkedStatus(rec.status) ? rec.clockOut : '',
          rec.unpaidBreakMinutes || 0,
          (hrs.regularMinutes / 60).toFixed(2),
          (hrs.weekdayOvertimeMinutes / 60).toFixed(2),
          (hrs.holidayOvertimeMinutes / 60).toFixed(2),
          isWorkedStatus(rec.status) ? csvCell(OT_REASON_LABELS[hrs.otReason]) : '',
          (hrs.mealOtMinutes / 60).toFixed(2),
          hrs.meals,
          rec.lateMinutes || 0,
          rec.earlyLeaveMinutes || 0,
          csvCell(rec.notes || '')
        ].join(',')
      );
    }
  }

  return lines.join('\n');
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
