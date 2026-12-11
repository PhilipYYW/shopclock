import { describe, expect, it } from 'vitest';
import { getBCHolidayMapForYear } from './bcHolidays';
import {
  calculateRecordHours,
  computeGrossDurationMinutes,
  computeSuggestedPenalties,
  getDayKind
} from './attendanceEngine';

describe('BC Statutory Holidays', () => {
  it('computes 2026 BC holidays including Family Day and Truth & Reconciliation Day', () => {
    const map = getBCHolidayMapForYear(2026);
    expect(map.get('2026-01-01')).toBe("New Year's Day");
    expect(map.get('2026-02-16')).toBe('Family Day'); // 3rd Monday of Feb 2026
    expect(map.get('2026-04-03')).toBe('Good Friday');
    expect(map.get('2026-05-18')).toBe('Victoria Day');
    expect(map.get('2026-07-01')).toBe('Canada Day');
    expect(map.get('2026-08-03')).toBe('BC Day');
    expect(map.get('2026-09-07')).toBe('Labour Day');
    expect(map.get('2026-09-30')).toBe('Truth & Reconciliation Day');
    expect(map.get('2026-10-12')).toBe('Thanksgiving Day');
    expect(map.get('2026-11-11')).toBe('Remembrance Day');
    expect(map.get('2026-12-25')).toBe('Christmas Day');
  });
});

describe('Metal Shop Shift & Overtime Engine', () => {
  it('handles weekday Day Shift 06:00-14:00 as 8h regular and >8h as weekday OT', () => {
    const dayInfo = getDayKind('2026-12-08'); // Tuesday
    const normal = calculateRecordHours(
      {
        shift: 'day',
        status: 'present',
        clockIn: '06:00',
        clockOut: '14:00',
        unpaidBreakMinutes: 0,
        overtimeOverrideMinutes: null
      },
      dayInfo
    );
    expect(normal.regularMinutes).toBe(480);
    expect(normal.weekdayOvertimeMinutes).toBe(0);

    const ot = calculateRecordHours(
      {
        shift: 'day',
        status: 'overtime',
        clockIn: '06:00',
        clockOut: '16:30',
        unpaidBreakMinutes: 0,
        overtimeOverrideMinutes: null
      },
      dayInfo
    );
    expect(ot.regularMinutes).toBe(480);
    expect(ot.weekdayOvertimeMinutes).toBe(150);
  });

  it('handles Mon-Thu Night Shift 14:00-00:00 as 10h regular and >10h as weekday OT', () => {
    const dayInfo = getDayKind('2026-12-09'); // Wednesday
    expect(computeGrossDurationMinutes('14:00', '00:00')).toBe(600);

    const normal = calculateRecordHours(
      {
        shift: 'night',
        status: 'present',
        clockIn: '14:00',
        clockOut: '00:00',
        unpaidBreakMinutes: 0,
        overtimeOverrideMinutes: null
      },
      dayInfo
    );
    expect(normal.regularMinutes).toBe(600);
    expect(normal.weekdayOvertimeMinutes).toBe(0);

    const ot = calculateRecordHours(
      {
        shift: 'night',
        status: 'overtime',
        clockIn: '14:00',
        clockOut: '02:00',
        unpaidBreakMinutes: 0,
        overtimeOverrideMinutes: null
      },
      dayInfo
    );
    expect(ot.regularMinutes).toBe(600);
    expect(ot.weekdayOvertimeMinutes).toBe(120);
  });

  it('treats Friday Night Shift as 100% weekday overtime (no regular Friday night shift)', () => {
    const friday = getDayKind('2026-12-11'); // Friday
    expect(friday.isFriday).toBe(true);
    expect(friday.isHoliday).toBe(false);

    const fridayNight = calculateRecordHours(
      {
        shift: 'night',
        status: 'overtime',
        clockIn: '14:00',
        clockOut: '20:00',
        unpaidBreakMinutes: 0,
        overtimeOverrideMinutes: null
      },
      friday
    );
    expect(fridayNight.regularMinutes).toBe(0);
    expect(fridayNight.weekdayOvertimeMinutes).toBe(360);
    expect(fridayNight.holidayOvertimeMinutes).toBe(0);
  });

  it('treats weekends and BC stat holidays as 100% holiday overtime', () => {
    const saturday = getDayKind('2026-12-12');
    const christmas = getDayKind('2026-12-25'); // Friday, but BC Stat Holiday

    const satWork = calculateRecordHours(
      {
        shift: 'day',
        status: 'overtime',
        clockIn: '06:00',
        clockOut: '12:00',
        unpaidBreakMinutes: 0,
        overtimeOverrideMinutes: null
      },
      saturday
    );
    expect(satWork.regularMinutes).toBe(0);
    expect(satWork.holidayOvertimeMinutes).toBe(360);

    const xmasWork = calculateRecordHours(
      {
        shift: 'day',
        status: 'overtime',
        clockIn: '06:00',
        clockOut: '14:00',
        unpaidBreakMinutes: 0,
        overtimeOverrideMinutes: null
      },
      christmas
    );
    expect(xmasWork.regularMinutes).toBe(0);
    expect(xmasWork.holidayOvertimeMinutes).toBe(480);
  });

  it('deducts optional no-paid-break exception minutes and computes late/early penalties', () => {
    const tuesday = getDayKind('2026-12-08');
    const withBreak = calculateRecordHours(
      {
        shift: 'day',
        status: 'late',
        clockIn: '06:20',
        clockOut: '14:00',
        unpaidBreakMinutes: 30,
        overtimeOverrideMinutes: null
      },
      tuesday
    );
    expect(withBreak.grossMinutes).toBe(460);
    expect(withBreak.workedMinutes).toBe(430);
    expect(withBreak.regularMinutes).toBe(430);

    const penalties = computeSuggestedPenalties('day', '06:20', '13:45', tuesday);
    expect(penalties.lateMinutes).toBe(20);
    expect(penalties.earlyLeaveMinutes).toBe(15);
  });
});
