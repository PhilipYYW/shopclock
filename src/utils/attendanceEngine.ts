import type {
  AttendanceRecord,
  AttendanceStatus,
  CalculatedHours,
  DayConfig,
  DayKindInfo,
  Employee,
  ShiftType
} from '../types/attendance';
import { getBCHolidayMapForYear } from './bcHolidays';

export const SHIFT_DEFINITIONS: Record<
  ShiftType,
  { label: string; shortLabel: string; start: string; end: string; standardMinutes: number }
> = {
  day: {
    label: 'Day Shift (06:00–14:00)',
    shortLabel: 'Day 06–14',
    start: '06:00',
    end: '14:00',
    standardMinutes: 8 * 60
  },
  night: {
    label: 'Night Shift (14:00–00:00)',
    shortLabel: 'Night 14–00',
    start: '14:00',
    end: '00:00',
    standardMinutes: 10 * 60
  }
};

export interface StatusMeta {
  value: AttendanceStatus;
  label: string;
  shortLabel: string;
  category: 'worked' | 'leave' | 'absent';
  tone: 'green' | 'amber' | 'orange' | 'purple' | 'sky' | 'red' | 'slate';
}

export const STATUS_OPTIONS: StatusMeta[] = [
  { value: 'present', label: 'Present', shortLabel: 'Present', category: 'worked', tone: 'green' },
  { value: 'late', label: 'Late', shortLabel: 'Late', category: 'worked', tone: 'amber' },
  { value: 'early_leave', label: 'Early Leave', shortLabel: 'Early', category: 'worked', tone: 'orange' },
  { value: 'late_early', label: 'Late & Early', shortLabel: 'Late/Early', category: 'worked', tone: 'orange' },
  { value: 'overtime', label: 'Overtime', shortLabel: 'OT', category: 'worked', tone: 'purple' },
  { value: 'annual_leave', label: 'Annual Leave', shortLabel: 'Annual', category: 'leave', tone: 'sky' },
  { value: 'sick_leave', label: 'Sick Leave', shortLabel: 'Sick', category: 'leave', tone: 'sky' },
  { value: 'personal_leave', label: 'Personal Leave', shortLabel: 'Personal', category: 'leave', tone: 'slate' },
  { value: 'official_leave', label: 'Official Leave', shortLabel: 'Official', category: 'leave', tone: 'sky' },
  { value: 'marriage_leave', label: 'Marriage Leave', shortLabel: 'Marriage', category: 'leave', tone: 'sky' },
  { value: 'bereavement_leave', label: 'Bereavement Leave', shortLabel: 'Bereave', category: 'leave', tone: 'slate' },
  { value: 'work_injury', label: 'Work Injury (WCB)', shortLabel: 'WCB', category: 'leave', tone: 'orange' },
  { value: 'stat_holiday', label: 'Stat / Family Day Off', shortLabel: 'Stat Off', category: 'leave', tone: 'sky' },
  { value: 'awol', label: 'Absent (AWOL)', shortLabel: 'AWOL', category: 'absent', tone: 'red' }
];

export const STATUS_MAP: Record<AttendanceStatus, StatusMeta> = Object.fromEntries(
  STATUS_OPTIONS.map((item) => [item.value, item])
) as Record<AttendanceStatus, StatusMeta>;

export function isWorkedStatus(status: AttendanceStatus): boolean {
  return STATUS_MAP[status].category === 'worked';
}

export function parseDateISO(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function parseTimeToMinutes(timeStr: string): number | null {
  if (!timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) return null;
  const [hh, mm] = timeStr.split(':').map(Number);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

export function formatMinutesToHours(minutes: number): string {
  const hrs = minutes / 60;
  return Number.isInteger(hrs) ? `${hrs}h` : `${hrs.toFixed(2).replace(/\.?0+$/, '')}h`;
}

export function formatMinutesAsClock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function getDayKind(
  dateStr: string,
  dayOverrides: Record<string, DayConfig> = {}
): DayKindInfo {
  const dt = parseDateISO(dateStr);
  const year = dt.getFullYear();
  const dayOfWeek = dt.getDay();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const isFriday = dayOfWeek === 5;
  const bcHolidays = getBCHolidayMapForYear(year);
  const statName = bcHolidays.get(dateStr);
  const override = dayOverrides[dateStr];

  if (override && override.mode === 'holiday') {
    return {
      date: dateStr,
      dayOfWeek,
      isWeekend,
      isFriday,
      isStatHoliday: Boolean(statName),
      isHoliday: true,
      holidayName: override.label?.trim() || statName || 'Plant Holiday',
      isCustomOverride: true
    };
  }

  if (override && override.mode === 'workday') {
    return {
      date: dateStr,
      dayOfWeek,
      isWeekend,
      isFriday,
      isStatHoliday: false,
      isHoliday: false,
      holidayName: override.label?.trim() || undefined,
      isCustomOverride: true
    };
  }

  const isStatHoliday = Boolean(statName);
  return {
    date: dateStr,
    dayOfWeek,
    isWeekend,
    isFriday,
    isStatHoliday,
    isHoliday: isWeekend || isStatHoliday,
    holidayName: statName,
    isCustomOverride: false
  };
}

/**
 * Computes raw duration between clockIn and clockOut.
 * Handles overnight wrap-around (e.g. 14:00 -> 00:00 = 10h, 14:00 -> 01:30 = 11.5h).
 */
export function computeGrossDurationMinutes(clockIn: string, clockOut: string): number {
  const start = parseTimeToMinutes(clockIn);
  const end = parseTimeToMinutes(clockOut);
  if (start === null || end === null) return 0;
  if (end === start) return 0;
  return end > start ? end - start : end + 1440 - start;
}

/**
 * Suggests late & early leave minutes based on standard shift schedule.
 * Note: On holidays or Friday Night Shift (no regular night shift on Fridays),
 * standard late/early deductions do not apply (defaults to 0).
 */
export function computeSuggestedPenalties(
  shift: ShiftType,
  clockIn: string,
  clockOut: string,
  dayInfo: DayKindInfo
): { lateMinutes: number; earlyLeaveMinutes: number } {
  if (dayInfo.isHoliday || (dayInfo.isFriday && shift === 'night')) {
    return { lateMinutes: 0, earlyLeaveMinutes: 0 };
  }

  const start = parseTimeToMinutes(clockIn);
  const end = parseTimeToMinutes(clockOut);
  if (start === null || end === null) {
    return { lateMinutes: 0, earlyLeaveMinutes: 0 };
  }

  const schedStart = shift === 'day' ? 6 * 60 : 14 * 60;
  const schedEnd = shift === 'day' ? 14 * 60 : 24 * 60;
  const adjustedEnd = end <= start ? end + 1440 : end;

  const lateMinutes = start > schedStart && start < schedEnd ? start - schedStart : 0;
  const earlyLeaveMinutes =
    adjustedEnd < schedEnd && adjustedEnd > start ? schedEnd - adjustedEnd : 0;

  return { lateMinutes, earlyLeaveMinutes };
}

/**
 * Calculates Regular, Weekday OT, and Holiday OT minutes according to shop rules:
 * - Mon–Thu Day Shift: 06:00–14:00 (8h regular, >8h weekday OT)
 * - Mon–Thu Night Shift: 14:00–00:00 (10h regular, >10h weekday OT)
 * - Friday Day Shift: 06:00–14:00 (8h regular, >8h weekday OT)
 * - Friday Night Shift: No night shift on Friday -> all worked hours are weekday OT
 * - Weekends & BC Stat / Custom Holidays: All worked hours are holiday OT
 * - No unpaid lunch break by default; optional unpaidBreakMinutes subtracted if set
 */
export function calculateRecordHours(
  record: Pick<
    AttendanceRecord,
    'shift' | 'status' | 'clockIn' | 'clockOut' | 'unpaidBreakMinutes' | 'overtimeOverrideMinutes'
  >,
  dayInfo: DayKindInfo
): CalculatedHours {
  if (!isWorkedStatus(record.status)) {
    return {
      grossMinutes: 0,
      workedMinutes: 0,
      regularMinutes: 0,
      weekdayOvertimeMinutes: 0,
      holidayOvertimeMinutes: 0,
      totalOvertimeMinutes: 0
    };
  }

  const grossMinutes = computeGrossDurationMinutes(record.clockIn, record.clockOut);
  const breakDeduction = Math.max(0, Math.min(grossMinutes, record.unpaidBreakMinutes || 0));
  const workedMinutes = Math.max(0, grossMinutes - breakDeduction);

  let regularMinutes = 0;
  let weekdayOvertimeMinutes = 0;
  let holidayOvertimeMinutes = 0;

  if (dayInfo.isHoliday) {
    holidayOvertimeMinutes =
      record.overtimeOverrideMinutes !== null && record.overtimeOverrideMinutes !== undefined
        ? Math.max(0, record.overtimeOverrideMinutes)
        : workedMinutes;
  } else if (dayInfo.isFriday && record.shift === 'night') {
    weekdayOvertimeMinutes =
      record.overtimeOverrideMinutes !== null && record.overtimeOverrideMinutes !== undefined
        ? Math.max(0, record.overtimeOverrideMinutes)
        : workedMinutes;
  } else {
    const standardMinutes = SHIFT_DEFINITIONS[record.shift].standardMinutes;
    regularMinutes = Math.min(workedMinutes, standardMinutes);
    const autoOt = Math.max(0, workedMinutes - standardMinutes);
    weekdayOvertimeMinutes =
      record.overtimeOverrideMinutes !== null && record.overtimeOverrideMinutes !== undefined
        ? Math.max(0, record.overtimeOverrideMinutes)
        : autoOt;
  }

  return {
    grossMinutes,
    workedMinutes,
    regularMinutes,
    weekdayOvertimeMinutes,
    holidayOvertimeMinutes,
    totalOvertimeMinutes: weekdayOvertimeMinutes + holidayOvertimeMinutes
  };
}

export function createDefaultRecordForEmployee(
  dateStr: string,
  employee: Employee,
  dayInfo: DayKindInfo
): AttendanceRecord {
  const isFridayNightFallback = dayInfo.isFriday && employee.defaultShift === 'night';
  const shift: ShiftType = employee.defaultShift;

  if (dayInfo.isHoliday) {
    return {
      id: `${dateStr}__${employee.id}`,
      date: dateStr,
      employeeId: employee.id,
      shift,
      status: dayInfo.isStatHoliday ? 'stat_holiday' : 'overtime',
      clockIn: shift === 'day' ? '06:00' : '14:00',
      clockOut: shift === 'day' ? '14:00' : '00:00',
      unpaidBreakMinutes: 0,
      lateMinutes: 0,
      earlyLeaveMinutes: 0,
      overtimeOverrideMinutes: null,
      notes: dayInfo.holidayName ? `${dayInfo.holidayName}` : '',
      updatedAt: new Date().toISOString()
    };
  }

  const def = SHIFT_DEFINITIONS[shift];
  return {
    id: `${dateStr}__${employee.id}`,
    date: dateStr,
    employeeId: employee.id,
    shift,
    status: isFridayNightFallback ? 'overtime' : 'present',
    clockIn: def.start,
    clockOut: def.end,
    unpaidBreakMinutes: 0,
    lateMinutes: 0,
    earlyLeaveMinutes: 0,
    overtimeOverrideMinutes: null,
    notes: isFridayNightFallback ? 'Friday night OT' : '',
    updatedAt: new Date().toISOString()
  };
}
