import { useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Eraser, X } from 'lucide-react';
import type { AttendanceRecord, AttendanceStatus, DayConfig, Employee } from '../types/attendance';
import { getDayKind, STATUS_MAP, STATUS_OPTIONS } from '../utils/attendanceEngine';
import { formatDateISO } from '../utils/bcHolidays';
import { ALLOWANCE_KINDS, ALLOWANCE_LABELS, countWcbDays, getLeaveSummary, type AllowanceKind } from '../utils/leave';

interface EmployeeScheduleViewProps {
  employee: Employee;
  records: Record<string, AttendanceRecord>;
  dayOverrides: Record<string, DayConfig>;
  initialYear: number;
  initialMonthIndex: number;
  /** status = null clears the day's record */
  onApply: (dateStr: string, status: AttendanceStatus | null) => void;
  onClose: () => void;
}

type Brush = AttendanceStatus | 'erase';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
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

const LEAVE_OPTIONS = STATUS_OPTIONS.filter((o) => o.category === 'leave');

export function EmployeeScheduleView({
  employee,
  records,
  dayOverrides,
  initialYear,
  initialMonthIndex,
  onApply,
  onClose
}: EmployeeScheduleViewProps) {
  const [year, setYear] = useState(initialYear);
  const [monthIndex, setMonthIndex] = useState(initialMonthIndex);
  const [brush, setBrush] = useState<Brush>('annual_leave');
  const [hint, setHint] = useState<string | null>(null);

  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const now = new Date();
  const todayISO = formatDateISO(now.getFullYear(), now.getMonth(), now.getDate());
  const balances = ALLOWANCE_KINDS.map((kind) => ({ kind, leave: getLeaveSummary(employee, records, year, kind) }));
  const wcbDays = countWcbDays(records, employee.id, year);

  const changeMonth = (delta: number) => {
    const next = new Date(year, monthIndex + delta, 1);
    setYear(next.getFullYear());
    setMonthIndex(next.getMonth());
    setHint(null);
  };

  const handleTapDay = (dateStr: string) => {
    const existing = records[`${dateStr}__${employee.id}`];
    const dayInfo = getDayKind(dateStr, dayOverrides);

    if (brush === 'erase') {
      if (existing) {
        onApply(dateStr, null);
        setHint(`${dateStr} cleared`);
      }
      return;
    }

    if (existing && existing.status === brush) {
      onApply(dateStr, null);
      setHint(`${dateStr}: ${STATUS_MAP[brush].label} removed`);
      return;
    }

    if (dayInfo.isHoliday) {
      setHint(`${dateStr} is already a day off (${dayInfo.holidayName || 'weekend'}) — no leave needed`);
      return;
    }

    const brushLeave = balances.find((b) => b.kind === brush)?.leave;
    if (brushLeave && brushLeave.allowance !== null && brushLeave.used + 1 > brushLeave.allowance) {
      setHint(
        `Over ${ALLOWANCE_LABELS[brush as AllowanceKind]} allowance: ${brushLeave.used + 1} / ${brushLeave.allowance} days used in ${year}`
      );
    } else {
      setHint(null);
    }
    onApply(dateStr, brush);
  };

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  // Leave days this month (for the small list under the calendar)
  const monthLeave: { date: string; status: AttendanceStatus }[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = formatDateISO(year, monthIndex, d);
    const rec = records[`${dateStr}__${employee.id}`];
    if (rec && STATUS_MAP[rec.status].category !== 'worked') {
      monthLeave.push({ date: dateStr, status: rec.status });
    }
  }

  return (
    <div className="sheet-backdrop schedule-backdrop" onClick={onClose}>
      <div className="sheet-panel schedule-panel" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="emp-id-badge mono">{employee.employeeId}</span>
              <strong style={{ fontSize: '16px' }}>{employee.name}</strong>
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Schedule · Leave planner
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="sheet-body">
          {balances.map(({ kind, leave }) => (
            <div key={kind} className={`leave-balance ${leave.over ? 'over' : ''}`}>
              <div>
                <span className="field-label" style={{ margin: 0 }}>
                  {ALLOWANCE_LABELS[kind]} {year}
                </span>
                <strong className="mono" style={{ fontSize: '18px' }}>
                  {leave.allowance === null
                    ? `${leave.used} days used`
                    : `${leave.used} / ${leave.allowance} days`}
                </strong>
              </div>
              <div style={{ textAlign: 'right', fontSize: '12px', fontWeight: 700 }}>
                {leave.allowance === null ? (
                  <span style={{ color: 'var(--text-secondary)' }}>Set allowance in Crew</span>
                ) : leave.over ? (
                  <span style={{ color: 'var(--red)', display: 'inline-flex', gap: '4px', alignItems: 'center' }}>
                    <AlertTriangle size={14} /> Over by {leave.overBy}
                  </span>
                ) : (
                  <span style={{ color: 'var(--green)' }}>{leave.remaining} left</span>
                )}
              </div>
            </div>
          ))}
          {wcbDays > 0 && (
            <div className="sched-hint">WorkSafe (WCB) {year}: {wcbDays} days taken (no allowance limit)</div>
          )}

          {hint && (
            <div className={`sched-hint ${hint.startsWith('Over') ? 'danger' : ''}`}>{hint}</div>
          )}

          <div>
            <span className="field-label">1. Pick leave type</span>
            <div className="status-grid">
              {LEAVE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`status-chip ${brush === opt.value ? 'active' : ''}`}
                  onClick={() => setBrush(opt.value)}
                >
                  <span className={`dot ${opt.tone}`} style={{ display: 'inline-block', marginRight: '5px' }} />
                  {opt.label}
                </button>
              ))}
              <button
                type="button"
                className={`status-chip ${brush === 'erase' ? 'active' : ''}`}
                onClick={() => setBrush('erase')}
              >
                <Eraser size={13} style={{ marginRight: '4px', verticalAlign: '-2px' }} />
                Erase
              </button>
            </div>
          </div>

          <div>
            <span className="field-label">2. Tap days (tap again to remove)</span>
            <div className="month-bar" style={{ marginBottom: '8px' }}>
              <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => changeMonth(-1)}>
                <ChevronLeft size={18} />
              </button>
              <span className="month-heading">
                {MONTH_NAMES[monthIndex]} {year}
              </span>
              <button type="button" className="icon-btn" aria-label="Next month" onClick={() => changeMonth(1)}>
                <ChevronRight size={18} />
              </button>
            </div>

            <div className="weekday-row">
              {WEEKDAYS.map((wd, idx) => (
                <div key={idx} className={`weekday-cell ${idx === 0 || idx === 6 ? 'weekend' : ''}`}>
                  {wd}
                </div>
              ))}
            </div>

            <div className="calendar-grid">
              {cells.map((day, idx) => {
                if (day === null) return <div key={`e-${idx}`} className="cal-day empty" />;
                const dateStr = formatDateISO(year, monthIndex, day);
                const dayInfo = getDayKind(dateStr, dayOverrides);
                const rec = records[`${dateStr}__${employee.id}`];
                const meta = rec ? STATUS_MAP[rec.status] : null;
                return (
                  <button
                    key={dateStr}
                    type="button"
                    onClick={() => handleTapDay(dateStr)}
                    className={[
                      'cal-day',
                      'sched-day',
                      dayInfo.isHoliday ? 'holiday' : '',
                      dateStr === todayISO ? 'today' : '',
                      meta && meta.category !== 'worked' ? `leave-${meta.tone}` : ''
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <div className="cal-day-top">
                      <span className="cal-num mono">{day}</span>
                      {dayInfo.isHoliday && !dayInfo.isWeekend ? <span className="cal-tag stat">OFF</span> : null}
                    </div>
                    <div className="cal-day-bottom">
                      {meta ? (
                        <span className={`sched-label ${meta.tone}`}>{meta.shortLabel}</span>
                      ) : (
                        <span className="cal-count" style={{ opacity: 0.35 }}>
                          ·
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {monthLeave.length > 0 && (
            <div>
              <span className="field-label">This month</span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {monthLeave.map((item) => (
                  <div key={item.date} className="sched-list-row">
                    <span className="mono">{item.date}</span>
                    <span className={`pill ${STATUS_MAP[item.status].tone}`}>{STATUS_MAP[item.status].label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="sheet-footer">
          <button type="button" className="btn-primary" style={{ flex: 1 }} onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
