import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, Upload } from 'lucide-react';
import type { AttendanceRecord, AttendanceStatus, DayConfig, Employee } from '../types/attendance';
import { getDayKind, STATUS_MAP } from '../utils/attendanceEngine';
import { formatDateISO } from '../utils/bcHolidays';
import { buildMonthlySummaryCSV, computeMonthlySummary, triggerFileDownload } from '../utils/exportUtils';
import { createBackupPayload, parseBackupPayload, type PersistedState } from '../utils/storage';

interface SummaryViewProps {
  year: number;
  monthIndex: number;
  employees: Employee[];
  records: Record<string, AttendanceRecord>;
  dayOverrides: Record<string, DayConfig>;
  onChangeMonth: (delta: number) => void;
  onJumpToDate: (dateStr: string) => void;
  onRestoreBackup: (state: PersistedState) => void;
  onNotify: (msg: string) => void;
}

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

const MATRIX_CODES: Record<AttendanceStatus, string> = {
  present: 'P',
  late: 'L',
  early_leave: 'E',
  late_early: 'LE',
  overtime: 'OT',
  annual_leave: 'VA',
  family_day: 'FD',
  sick_leave: 'SL',
  personal_leave: 'PL',
  official_leave: 'OL',
  marriage_leave: 'ML',
  bereavement_leave: 'BL',
  work_injury: 'WCB',
  stat_holiday: 'ST',
  awol: 'AW'
};

export function SummaryView({
  year,
  monthIndex,
  employees,
  records,
  dayOverrides,
  onChangeMonth,
  onJumpToDate,
  onRestoreBackup,
  onNotify
}: SummaryViewProps) {
  const [subView, setSubView] = useState<'totals' | 'matrix'>('totals');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stats = computeMonthlySummary(year, monthIndex, employees, records, dayOverrides);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const monthTag = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;

  const totalRegHours = stats.reduce((acc, s) => acc + s.regularHours, 0);
  const totalWeekdayOt = stats.reduce((acc, s) => acc + s.weekdayOtHours, 0);
  const totalHolidayOt = stats.reduce((acc, s) => acc + s.holidayOtHours, 0);
  const totalMeals = stats.reduce((acc, s) => acc + s.meals, 0);
  const totalLateOrAwol = stats.reduce((acc, s) => acc + s.lateCount + s.awolDays, 0);

  const handleExportCSV = () => {
    const csv = buildMonthlySummaryCSV(year, monthIndex, stats, employees, records, dayOverrides);
    triggerFileDownload(`shopclock-summary-${monthTag}.csv`, csv, 'text/csv;charset=utf-8;');
    onNotify(`Exported CSV for ${monthTag}`);
  };

  const handleExportBackup = () => {
    const payload = createBackupPayload({ employees, records, dayOverrides });
    triggerFileDownload(
      `shopclock-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
    onNotify('Backup JSON downloaded');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const restored = parseBackupPayload(text);
      onRestoreBackup(restored);
      onNotify(`Restored ${restored.employees.length} employees from backup`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to import backup file');
    } finally {
      e.target.value = '';
    }
  };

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

        <span className="month-heading">
          {MONTH_NAMES[monthIndex]} {year}
        </span>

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
          <span className="kpi-label">Reg Hours</span>
          <span className="kpi-value mono">{totalRegHours.toFixed(1)}h</span>
          <span className="kpi-sub">Standard</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Wkd / Hol OT</span>
          <span className="kpi-value mono" style={{ color: 'var(--accent-text)' }}>
            {(totalWeekdayOt + totalHolidayOt).toFixed(1)}h
          </span>
          <span className="kpi-sub mono">
            {totalWeekdayOt.toFixed(1)}w · {totalHolidayOt.toFixed(1)}h
          </span>
          <span className="kpi-sub">{totalMeals} meals</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Late / AWOL</span>
          <span
            className="kpi-value mono"
            style={{ color: totalLateOrAwol > 0 ? 'var(--red)' : 'var(--green)' }}
          >
            {totalLateOrAwol}
          </span>
          <span className="kpi-sub">Incidents</span>
        </div>
      </div>

      <div className="segmented">
        <button
          type="button"
          className={`seg-btn ${subView === 'totals' ? 'active' : ''}`}
          onClick={() => setSubView('totals')}
        >
          Employee Totals
        </button>
        <button
          type="button"
          className={`seg-btn ${subView === 'matrix' ? 'active' : ''}`}
          onClick={() => setSubView('matrix')}
        >
          Daily Matrix
        </button>
      </div>

      {subView === 'totals' ? (
        <div className="roster-list">
          {stats.map((row) => (
            <div key={row.employee.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span className="emp-id-badge mono">{row.employee.employeeId}</span>
                    <strong style={{ fontSize: '15px' }}>{row.employee.name}</strong>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    {row.employee.department} · {row.employee.defaultShift.toUpperCase()}
                  </div>
                </div>
                <span className="pill green mono">{row.workedDays}d worked</span>
              </div>

              <div className="calc-preview">
                <div className="calc-cell">
                  <span>Regular</span>
                  <strong className="mono">{row.regularHours}h</strong>
                </div>
                <div className="calc-cell">
                  <span>Weekday OT</span>
                  <strong className="mono" style={{ color: 'var(--purple)' }}>
                    {row.weekdayOtHours}h
                  </strong>
                </div>
                <div className="calc-cell">
                  <span>Holiday OT</span>
                  <strong className="mono" style={{ color: 'var(--accent-text)' }}>
                    {row.holidayOtHours}h
                  </strong>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {row.meals > 0 && (
                  <span className="pill green mono">
                    Meals {row.meals}
                    {row.mealOtHours !== row.totalOtHours ? ` · meal OT ${row.mealOtHours}h` : ''}
                  </span>
                )}
                {row.lateCount > 0 && (
                  <span className="pill amber mono">
                    Late {row.lateCount}x ({row.lateMinutes}m)
                  </span>
                )}
                {row.earlyLeaveCount > 0 && (
                  <span className="pill orange mono">
                    Early {row.earlyLeaveCount}x ({row.earlyLeaveMinutes}m)
                  </span>
                )}
                {row.unpaidBreakMinutes > 0 && (
                  <span className="pill slate mono">No Paid Break -{row.unpaidBreakMinutes}m</span>
                )}
                {row.annualLeaveDays > 0 && (
                  <span className="pill sky mono">Vacation {row.annualLeaveDays}d</span>
                )}
                {row.familyDayDays > 0 && (
                  <span className="pill purple mono">Family Day {row.familyDayDays}d</span>
                )}
                {row.sickLeaveDays > 0 && (
                  <span className="pill sky mono">Sick {row.sickLeaveDays}d</span>
                )}
                {row.personalLeaveDays > 0 && (
                  <span className="pill slate mono">Personal {row.personalLeaveDays}d</span>
                )}
                {row.wcbDays > 0 && <span className="pill orange mono">WCB {row.wcbDays}d</span>}
                {row.statOffDays > 0 && (
                  <span className="pill sky mono">Stat Off {row.statOffDays}d</span>
                )}
                {row.otherLeaveDays > 0 && (
                  <span className="pill slate mono">Other Leave {row.otherLeaveDays}d</span>
                )}
                {row.awolDays > 0 && <span className="pill red mono">AWOL {row.awolDays}d</span>}
                {row.lateCount === 0 &&
                  row.earlyLeaveCount === 0 &&
                  row.awolDays === 0 &&
                  row.sickLeaveDays === 0 &&
                  row.annualLeaveDays === 0 &&
                  row.wcbDays === 0 && (
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      Clean attendance record this month
                    </span>
                  )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="matrix-wrap">
          <table className="matrix-table">
            <thead>
              <tr>
                <th className="matrix-sticky-col">Crew</th>
                {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
                  const dateStr = formatDateISO(year, monthIndex, day);
                  const dayInfo = getDayKind(dateStr, dayOverrides);
                  return (
                    <th key={day} className={dayInfo.isHoliday ? 'holiday-col mono' : 'mono'}>
                      {day}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {employees.map((emp) => (
                <tr key={emp.id}>
                  <td className="matrix-sticky-col">
                    <span className="mono" style={{ color: 'var(--accent-text)', fontWeight: 800 }}>
                      {emp.employeeId}
                    </span>{' '}
                    <span>{emp.name}</span>
                  </td>
                  {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
                    const dateStr = formatDateISO(year, monthIndex, day);
                    const dayInfo = getDayKind(dateStr, dayOverrides);
                    const rec = records[`${dateStr}__${emp.id}`];
                    const tone = rec ? STATUS_MAP[rec.status].tone : null;
                    return (
                      <td key={day} className={dayInfo.isHoliday ? 'holiday-col' : ''}>
                        <button
                          type="button"
                          className={`matrix-cell-btn mono ${tone ? `pill ${tone}` : ''}`}
                          onClick={() => onJumpToDate(dateStr)}
                          title={`${emp.name} (${dateStr})`}
                        >
                          {rec ? MATRIX_CODES[rec.status] : '·'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Export & Local Backup Card */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <span className="field-label" style={{ margin: 0 }}>
          Reports & Local Backup
        </span>
        <button type="button" className="btn-primary" onClick={handleExportCSV}>
          <FileSpreadsheet size={18} /> Export Monthly CSV Report ({monthTag})
        </button>

        <div className="two-col">
          <button type="button" className="btn-secondary" onClick={handleExportBackup}>
            <Download size={16} /> Backup JSON
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={16} /> Restore JSON
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          style={{ display: 'none' }}
          onChange={handleImportFile}
        />
      </div>
    </>
  );
}
