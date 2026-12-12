export type ShiftType = 'day' | 'night';

export type AttendanceStatus =
  | 'present'
  | 'late'
  | 'early_leave'
  | 'late_early'
  | 'overtime'
  | 'annual_leave'
  | 'family_day'
  | 'sick_leave'
  | 'personal_leave'
  | 'official_leave'
  | 'marriage_leave'
  | 'bereavement_leave'
  | 'work_injury'
  | 'stat_holiday'
  | 'awol';

export type DayOverrideMode = 'auto' | 'holiday' | 'workday';

export interface DayConfig {
  date: string; // YYYY-MM-DD
  mode: DayOverrideMode;
  label?: string;
}

export interface Employee {
  id: string;
  employeeId: string; // Shop Employee ID, e.g. MF-101
  name: string;
  department: string;
  defaultShift: ShiftType;
  active: boolean;
  createdAt: string;
  annualLeaveDays?: number; // Vacation allowance per calendar year (manager entered)
  familyDayDays?: number; // Family Day allowance per calendar year (manager entered)
}

export interface AttendanceRecord {
  id: string; // `${date}__${employeeId}`
  date: string; // YYYY-MM-DD
  employeeId: string; // references Employee.id
  shift: ShiftType;
  status: AttendanceStatus;
  clockIn: string; // HH:MM
  clockOut: string; // HH:MM
  unpaidBreakMinutes: number; // Exception: "no paid break" deduction
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeOverrideMinutes: number | null; // null = auto-calculated actual worked OT
  notes: string;
  updatedAt: string;
}

export interface CalculatedHours {
  grossMinutes: number;
  workedMinutes: number;
  regularMinutes: number;
  weekdayOvertimeMinutes: number;
  holidayOvertimeMinutes: number;
  totalOvertimeMinutes: number;
  /** OT hours used to count overtime meals (can differ from OT, see OT & Meals rules) */
  mealOtMinutes: number;
  /** number of overtime meals earned this day */
  meals: number;
  /** why the hours count as OT: day, night, night-after-midnight, weekend, holiday, fri-night */
  otReason: OtReason;
}

export type OtReason = 'day' | 'night' | 'night-after-midnight' | 'weekend' | 'holiday' | 'fri-night';

export interface DayKindInfo {
  date: string;
  dayOfWeek: number; // 0 = Sun ... 6 = Sat
  isWeekend: boolean;
  isFriday: boolean;
  isStatHoliday: boolean;
  isHoliday: boolean;
  holidayName?: string;
  isCustomOverride: boolean;
}

export interface AppBackupPayload {
  version: 1;
  exportedAt: string;
  employees: Employee[];
  records: Record<string, AttendanceRecord>;
  dayOverrides: Record<string, DayConfig>;
}

export type ThemeMode = 'dark' | 'light';
