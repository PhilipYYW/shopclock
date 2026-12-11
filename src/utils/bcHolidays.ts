export interface StatHoliday {
  date: string; // YYYY-MM-DD
  name: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatDateISO(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

/**
 * Anonymous Gregorian algorithm for Easter Sunday.
 */
function getEasterSunday(year: number): { monthIndex: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = March, 4 = April
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { monthIndex: month - 1, day };
}

function getNthWeekdayOfMonth(
  year: number,
  monthIndex: number,
  targetWeekday: number, // 0=Sun..6=Sat
  nth: number
): string {
  const firstDayWeekday = new Date(year, monthIndex, 1).getDay();
  const offset = (targetWeekday - firstDayWeekday + 7) % 7;
  const day = 1 + offset + (nth - 1) * 7;
  return formatDateISO(year, monthIndex, day);
}

/**
 * Victoria Day: Last Monday preceding May 25.
 */
function getVictoriaDay(year: number): string {
  const may24Weekday = new Date(year, 4, 24).getDay();
  const diffToMonday = (may24Weekday - 1 + 7) % 7;
  const day = 24 - diffToMonday;
  return formatDateISO(year, 4, day);
}

/**
 * Returns all British Columbia (BC) statutory holidays for a given calendar year.
 */
export function getBCHolidaysForYear(year: number): StatHoliday[] {
  const easter = getEasterSunday(year);
  const easterDate = new Date(year, easter.monthIndex, easter.day);
  const goodFriday = new Date(easterDate);
  goodFriday.setDate(easterDate.getDate() - 2);

  return [
    { date: formatDateISO(year, 0, 1), name: "New Year's Day" },
    { date: getNthWeekdayOfMonth(year, 1, 1, 3), name: 'Family Day' },
    {
      date: formatDateISO(goodFriday.getFullYear(), goodFriday.getMonth(), goodFriday.getDate()),
      name: 'Good Friday'
    },
    { date: getVictoriaDay(year), name: 'Victoria Day' },
    { date: formatDateISO(year, 6, 1), name: 'Canada Day' },
    { date: getNthWeekdayOfMonth(year, 7, 1, 1), name: 'BC Day' },
    { date: getNthWeekdayOfMonth(year, 8, 1, 1), name: 'Labour Day' },
    { date: formatDateISO(year, 8, 30), name: 'Truth & Reconciliation Day' },
    { date: getNthWeekdayOfMonth(year, 9, 1, 2), name: 'Thanksgiving Day' },
    { date: formatDateISO(year, 10, 11), name: 'Remembrance Day' },
    { date: formatDateISO(year, 11, 25), name: 'Christmas Day' }
  ];
}

export function getBCHolidayMapForYear(year: number): Map<string, string> {
  const map = new Map<string, string>();
  for (const h of getBCHolidaysForYear(year)) {
    map.set(h.date, h.name);
  }
  return map;
}
