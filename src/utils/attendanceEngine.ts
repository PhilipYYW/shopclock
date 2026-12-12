import type {
  AttendanceRecord,
  AttendanceStatus,
  CalculatedHours,
  DayConfig,
  DayKindInfo,
  Employee,
  OtReason,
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
  { value: 'annual_leave', label: 'Vacation', shortLabel: 'Vacation', category: 'leave', tone: 'sky' },
  { value: 'family_day', label: 'Family Day', shortLabel: 'Family', category: 'leave', tone: 'purple' },
  { value: 'sick_leave', label: 'Sick Leave', shortLabel: 'Sick', category: 'leave', tone: 'sky' },
  { value: 'personal_leave', label: 'Personal Leave', shortLabel: 'Personal', category: 'leave', tone: 'slate' },
  { value: 'official_leave', label: 'Official Leave', shortLabel: 'Official', category: 'leave', tone: 'sky' },
  { value: 'marriage_leave', label: 'Marriage Leave', shortLabel: 'Marriage', category: 'leave', tone: 'sky' },
  { value: 'bereavement_leave', label: 'Bereavement Leave', shortLabel: 'Bereave', category: 'leave', tone: 'slate' },
  { value: 'work_injury', label: 'Work Injury (WCB)', shortLabel: 'WCB', category: 'leave', tone: 'orange' },
  { value: 'stat_holiday', label: 'Stat Holiday Off', shortLabel: 'Stat Off', category: 'leave', tone: 'sky' },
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

/** Night shifts starting at or after this time use the "after midnight is OT" rule. */
export const MIDNIGHT_OT_FROM_MINUTES = 16 * 60;

export const OT_REASON_LABELS: Record<OtReason, string> = {
  day: 'day',
  night: 'night',
  'night-after-midnight': 'night, after midnight',
  weekend: 'weekend',
  holiday: 'holiday',
  'fri-night': 'Fri night'
};

/**
 * Overtime meals: more than 2h of meal OT earns the 1st meal, then one more meal for every
 * further 4h started (2–6h = 1, 6–10h = 2, 10–14h = 3, ...).
 */
export function computeMeals(mealOtMinutes: number): number {
  if (mealOtMinutes <= 120) return 0;
  return Math.ceil((mealOtMinutes - 120) / 240);
}

/**
 * Calculates Regular, Weekday OT, Holiday OT and overtime meals according to shop rules
 * (first matching rule wins):
 * 1-2. Stat / custom holiday, weekend: all worked hours are holiday OT.
 *      Meals count only the hours past the normal shift (8h day / 10h night).
 * 3.   Friday night shift: all worked hours are weekday OT, and every hour counts for meals.
 * 4.   Night shift clocking in at 16:00 or later: OT = the larger of (hours past 10h) and
 *      (hours after midnight). Meals count only the hours past 10h.
 * 5.   Other night shift: hours past 10h.  6. Day shift: hours past 8h.
 * Optional unpaidBreakMinutes (No Paid Break) is subtracted from the day total first.
 * A manager OT override replaces the OT figure; for rules 3, 5 and 6 it also drives meals.
 */
export function calculateRecordHours(
  record: Pick<
    AttendanceRecord,
    'shift' | 'status' | 'clockIn' | 'clockOut' | 'unpaidBreakMinutes' | 'overtimeOverrideMinutes'
  >,
  dayInfo: DayKindInfo
): CalculatedHours {
  const isNight = record.shift === 'night';
  const fallbackReason: OtReason = dayInfo.isHoliday
    ? dayInfo.isWeekend && !dayInfo.isStatHoliday && !dayInfo.isCustomOverride
      ? 'weekend'
      : 'holiday'
    : dayInfo.isFriday && isNight
    ? 'fri-night'
    : isNight
    ? 'night'
    : 'day';

  if (!isWorkedStatus(record.status)) {
    return {
      grossMinutes: 0,
      workedMinutes: 0,
      regularMinutes: 0,
      weekdayOvertimeMinutes: 0,
      holidayOvertimeMinutes: 0,
      totalOvertimeMinutes: 0,
      mealOtMinutes: 0,
      meals: 0,
      otReason: fallbackReason
    };
  }

  const grossMinutes = computeGrossDurationMinutes(record.clockIn, record.clockOut);
  const breakDeduction = Math.max(0, Math.min(grossMinutes, record.unpaidBreakMinutes || 0));
  const workedMinutes = Math.max(0, grossMinutes - breakDeduction);
  const standardMinutes = SHIFT_DEFINITIONS[record.shift].standardMinutes;
  const pastStandard = Math.max(0, workedMinutes - standardMinutes);
  const override =
    record.overtimeOverrideMinutes !== null && record.overtimeOverrideMinutes !== undefined
      ? Math.max(0, record.overtimeOverrideMinutes)
      : null;

  let regularMinutes = 0;
  let weekdayOvertimeMinutes = 0;
  let holidayOvertimeMinutes = 0;
  let mealOtMinutes = 0;
  let otReason: OtReason = fallbackReason;

  if (dayInfo.isHoliday) {
    // Rules 1-2
    holidayOvertimeMinutes = override ?? workedMinutes;
    mealOtMinutes = pastStandard;
  } else if (dayInfo.isFriday && isNight) {
    // Rule 3
    weekdayOvertimeMinutes = override ?? workedMinutes;
    mealOtMinutes = weekdayOvertimeMinutes;
  } else if (isNight && (parseTimeToMinutes(record.clockIn) ?? 0) >= MIDNIGHT_OT_FROM_MINUTES) {
    // Rule 4: late-start night shift
    const start = parseTimeToMinutes(record.clockIn) ?? 0;
    const end = parseTimeToMinutes(record.clockOut) ?? 0;
    const crossesMidnight = end < start;
    const afterMidnight = crossesMidnight ? Math.min(end, workedMinutes) : 0;
    const autoOt = Math.min(workedMinutes, Math.max(pastStandard, afterMidnight));
    weekdayOvertimeMinutes = override ?? autoOt;
    regularMinutes = Math.max(0, workedMinutes - autoOt);
    mealOtMinutes = pastStandard;
    if (afterMidnight > pastStandard) otReason = 'night-after-midnight';
  } else {
    // Rules 5-6
    regularMinutes = Math.min(workedMinutes, standardMinutes);
    weekdayOvertimeMinutes = override ?? pastStandard;
    mealOtMinutes = weekdayOvertimeMinutes;
  }

  return {
    grossMinutes,
    workedMinutes,
    regularMinutes,
    weekdayOvertimeMinutes,
    holidayOvertimeMinutes,
    totalOvertimeMinutes: weekdayOvertimeMinutes + holidayOvertimeMinutes,
    mealOtMinutes,
    meals: computeMeals(mealOtMinutes),
    otReason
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
