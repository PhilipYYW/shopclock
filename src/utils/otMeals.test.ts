import { describe, expect, it } from 'vitest';
import type { ShiftType } from '../types/attendance';
import { calculateRecordHours, computeMeals, getDayKind } from './attendanceEngine';

// Examples from "OT 與 Add meal 規則說明" section 4.3
const TUE = '2026-12-08';
const SAT = '2026-12-05';
const SUN = '2026-12-06';
const FRI = '2026-12-04';
const HOLIDAY = '2026-12-25'; // Christmas Day

function calc(date: string, shift: ShiftType, clockIn: string, clockOut: string) {
  return calculateRecordHours(
    { shift, status: 'present', clockIn, clockOut, unpaidBreakMinutes: 0, overtimeOverrideMinutes: null },
    getDayKind(date)
  );
}

const h = (hours: number) => hours * 60;

describe('OT & meals (rules doc 4.3)', () => {
  it.each([
    ['weekday day 06:00–16:30', TUE, 'day', '06:00', '16:30', 10.5, 2.5, 2.5, 1, 'day'],
    ['weekday day 06:00–14:00', TUE, 'day', '06:00', '14:00', 8, 0, 0, 0, 'day'],
    ['weekday day 06:00–19:00', TUE, 'day', '06:00', '19:00', 13, 5, 5, 1, 'day'],
    ['weekday day 06:00–21:00', TUE, 'day', '06:00', '21:00', 15, 7, 7, 2, 'day'],
    ['Saturday day 06:00–16:30', SAT, 'day', '06:00', '16:30', 10.5, 10.5, 2.5, 1, 'weekend'],
    ['Sunday day 06:00–14:00', SUN, 'day', '06:00', '14:00', 8, 8, 0, 0, 'weekend'],
    ['Friday night 14:00–23:00', FRI, 'night', '14:00', '23:00', 9, 9, 9, 2, 'fri-night'],
    ['weekday night 17:00–03:00', TUE, 'night', '17:00', '03:00', 10, 3, 0, 0, 'night-after-midnight'],
    ['weekday night 17:00–04:30', TUE, 'night', '17:00', '04:30', 11.5, 4.5, 1.5, 0, 'night-after-midnight'],
    ['weekday night 17:00–05:30', TUE, 'night', '17:00', '05:30', 12.5, 5.5, 2.5, 1, 'night-after-midnight'],
    ['holiday night 17:00–05:30', HOLIDAY, 'night', '17:00', '05:30', 12.5, 12.5, 2.5, 1, 'holiday']
  ] as const)('%s', (_name, date, shift, inT, outT, total, ot, mealOt, meals, reason) => {
    const r = calc(date, shift, inT, outT);
    expect(r.workedMinutes).toBe(h(total));
    expect(r.totalOvertimeMinutes).toBe(h(ot));
    expect(r.mealOtMinutes).toBe(h(mealOt));
    expect(r.meals).toBe(meals);
    expect(r.otReason).toBe(reason);
  });

  it('late-start night uses hours past 10h when that is larger than after-midnight hours', () => {
    const r = calc(TUE, 'night', '16:00', '03:00'); // 11h, past 10h = 1h, after midnight = 3h
    expect(r.totalOvertimeMinutes).toBe(h(3));
    const r2 = calc(TUE, 'night', '16:00', '04:00'); // 12h: past 10h = 2h < after midnight 4h
    expect(r2.totalOvertimeMinutes).toBe(h(4));
    expect(r2.regularMinutes).toBe(h(8));
  });

  it('regular night shift starting before 16:00 only counts hours past 10h', () => {
    const r = calc(TUE, 'night', '14:00', '02:00'); // 12h
    expect(r.totalOvertimeMinutes).toBe(h(2));
    expect(r.otReason).toBe('night');
  });

  it('meal steps: >2h = 1, >6h = 2, >10h = 3', () => {
    expect([120, 121, 360, 361, 600, 601, 840, 841].map(computeMeals)).toEqual([0, 1, 1, 2, 2, 3, 3, 4]);
  });

  it('No Paid Break is deducted before OT and meals', () => {
    const r = calculateRecordHours(
      { shift: 'day', status: 'present', clockIn: '06:00', clockOut: '16:30', unpaidBreakMinutes: 30, overtimeOverrideMinutes: null },
      getDayKind(TUE)
    );
    expect(r.totalOvertimeMinutes).toBe(h(2));
    expect(r.meals).toBe(0);
  });
});
