import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import type { AttendanceRecord, DayConfig, Employee } from '../types/attendance';
import {
  calculateRecordHours,
  formatMinutesToHours,
  getDayKind,
  isWorkedStatus,
  STATUS_MAP
} from '../utils/attendanceEngine';
import { formatDateISO, getBCHolidaysForYear } from '../utils/bcHolidays';

interface CalendarViewProps {
  year: number;
  monthIndex: number;
  employees: Employee[];
  records: Record<string, AttendanceRecord>;
  dayOverrides: Record<string, DayConfig>;
  onChangeMonth: (delta: number) => void;
  onJumpToday: () => void;
  onSelectDate: (dateStr: string) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

export function CalendarView({
  year,
  monthIndex,
  employees,
  records,
  dayOverrides,
  onChangeMonth,
  onJumpToday,
  onSelectDate
}: CalendarViewProps) {
  const activeEmployees = employees.filter((e) => e.active);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const firstWeekday = new Date(year, monthIndex, 1).getDay();

  const now = new Date();
  const todayISO = formatDateISO(now.getFullYear(), now.getMonth(), now.getDate());

  // Monthly KPI totals
  let monthWorkedMin = 0;
  let monthOtMin = 0;
  let monthMeals = 0;
  let monthAlertCount = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = formatDateISO(year, monthIndex, day);
    const dayInfo = getDayKind(dateStr, dayOverrides);
    for (const emp of employees) {
      const rec = records[`${dateStr}__${emp.id}`];
      if (!rec) continue;
      const hrs = calculateRecordHours(rec, dayInfo);
      monthWorkedMin += hrs.workedMinutes;
      monthOtMin += hrs.totalOvertimeMinutes;
      monthMeals += hrs.meals;
      if (
        rec.status === 'late' ||
        rec.status === 'early_leave' ||
        rec.status === 'late_early' ||
        rec.status === 'awol' ||
        rec.status === 'sick_leave' ||
        rec.status === 'work_injury'
      ) {
        monthAlertCount += 1;
      }
    }
  }

  const monthHolidays = getBCHolidaysForYear(year).filter(
    (h) => Number(h.date.split('-')[1]) === monthIndex + 1
  );

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <>
      <div className="card month-bar">
        <button
          type="button"
          className="icon-btn"
          aria-label="Previous month"
          onClick={() => onChangeMonth(-1)}
        >
          <ChevronLeft size={18} />
        </button>

        <div className="month-title-group">
          <span className="month-heading">
            {MONTH_NAMES[monthIndex]} {year}
          </span>
          <button type="button" className="today-btn" onClick={onJumpToday}>
            Today
          </button>
        </div>

        <button
          type="button"
          className="icon-btn"
          aria-label="Next month"
          onClick={() => onChangeMonth(1)}
        >
          <ChevronRight size={18} />
        </button>
      </div>

      <div className="kpi-strip">
        <div className="kpi-card">
          <span className="kpi-label">Active Crew</span>
          <span className="kpi-value mono">{activeEmployees.length}</span>
          <span className="kpi-sub">Shop roster</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Total OT</span>
          <span className="kpi-value mono" style={{ color: 'var(--accent-text)' }}>
            {formatMinutesToHours(monthOtMin)}
          </span>
          <span className="kpi-sub">
            Worked {formatMinutesToHours(monthWorkedMin)} · {monthMeals} meals
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Alerts</span>
          <span
            className="kpi-value mono"
            style={{ color: monthAlertCount > 0 ? 'var(--orange)' : 'var(--green)' }}
          >
            {monthAlertCount}
          </span>
          <span className="kpi-sub">Late / Sick / AWOL</span>
        </div>
      </div>

      <div className="card calendar-card">
        <div className="weekday-row">
          {WEEKDAYS.map((wd, idx) => (
            <div key={wd} className={`weekday-cell ${idx === 0 || idx === 6 ? 'weekend' : ''}`}>
              {wd}
            </div>
          ))}
        </div>

        <div className="calendar-grid">
          {cells.map((day, idx) => {
            if (day === null) {
              return <div key={`empty-${idx}`} className="cal-day empty" />;
            }

            const dateStr = formatDateISO(year, monthIndex, day);
            const dayInfo = getDayKind(dateStr, dayOverrides);
            const isToday = dateStr === todayISO;

            const dayRecords = employees
              .map((emp) => records[`${dateStr}__${emp.id}`])
              .filter((r): r is AttendanceRecord => Boolean(r));

            const workedCount = dayRecords.filter((r) => isWorkedStatus(r.status)).length;
            const tones = Array.from(new Set(dayRecords.map((r) => STATUS_MAP[r.status].tone))).slice(
              0,
              4
            );

            return (
              <button
                key={dateStr}
                type="button"
                onClick={() => onSelectDate(dateStr)}
                className={[
                  'cal-day',
                  dayInfo.isHoliday ? 'holiday' : '',
                  dayInfo.isWeekend && !dayInfo.isStatHoliday ? 'weekend-muted' : '',
                  isToday ? 'today' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <div className="cal-day-top">
                  <span className="cal-num mono">{day}</span>
                  {dayInfo.isStatHoliday || (dayInfo.isCustomOverride && dayInfo.isHoliday) ? (
                    <span className="cal-tag stat">STAT</span>
                  ) : dayInfo.isWeekend ? (
                    <span className="cal-tag wknd">OFF</span>
                  ) : dayInfo.isFriday ? (
                    <span className="cal-tag fri">FRI</span>
                  ) : null}
                </div>

                <div className="cal-day-bottom">
                  {dayRecords.length > 0 ? (
                    <>
                      <span className="cal-count mono">
                        {workedCount}/{activeEmployees.length || dayRecords.length}
                      </span>
                      <div className="dot-row">
                        {tones.map((t) => (
                          <span key={t} className={`dot ${t}`} />
                        ))}
                      </div>
                    </>
                  ) : (
                    <span className="cal-count" style={{ opacity: 0.45 }}>
                      —
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="card">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '8px'
          }}
        >
          <span className="field-label" style={{ margin: 0 }}>
            BC Statutory Holidays ({MONTH_NAMES[monthIndex]})
          </span>
          <span className="pill amber">
            <Sparkles size={12} /> Tap any day to log crew
          </span>
        </div>

        {monthHolidays.length === 0 ? (
          <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            No BC statutory holidays this month. Weekends (Sat–Sun) remain holiday OT days; Friday
            has Day Shift only.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {monthHolidays.map((h) => (
              <button
                key={h.date}
                type="button"
                onClick={() => onSelectDate(h.date)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 10px',
                  borderRadius: '10px',
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  textAlign: 'left'
                }}
              >
                <span style={{ fontWeight: 700, fontSize: '13px' }}>{h.name}</span>
                <span className="mono" style={{ fontSize: '12px', color: 'var(--accent-text)' }}>
                  {h.date}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
