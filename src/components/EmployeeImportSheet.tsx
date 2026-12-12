import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, ClipboardPaste, Download, FileUp, X } from 'lucide-react';
import type { AttendanceRecord, Employee } from '../types/attendance';
import {
  buildImportPlan,
  IMPORT_TEMPLATE_CSV,
  readCsvFile,
  type ImportField,
  type ImportPlan
} from '../utils/employeeImport';
import { triggerFileDownload } from '../utils/exportUtils';

interface EmployeeImportSheetProps {
  employees: Employee[];
  records: Record<string, AttendanceRecord>;
  sampleIds: string[];
  onImport: (plan: ImportPlan, removeSamples: boolean) => void;
  onClose: () => void;
}

const FIELD_LABELS: Record<ImportField, string> = {
  employeeId: 'Employee ID',
  name: 'Name',
  department: 'Department',
  shift: 'Shift',
  annualLeave: 'Vacation',
  familyDay: 'Family Day',
  active: 'Status'
};

const KIND_PILL: Record<string, { tone: string; label: string }> = {
  new: { tone: 'green', label: 'New' },
  update: { tone: 'sky', label: 'Update' },
  same: { tone: 'slate', label: 'No change' },
  error: { tone: 'red', label: 'Skip' }
};

export function EmployeeImportSheet({
  employees,
  records,
  sampleIds,
  onImport,
  onClose
}: EmployeeImportSheetProps) {
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [removeSamples, setRemoveSamples] = useState(true);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const plan = useMemo(
    () => (text.trim() ? buildImportPlan(text, employees, records, sampleIds) : null),
    [text, employees, records, sampleIds]
  );

  const changeCount = plan ? plan.counts.new + plan.counts.update : 0;
  const removing = plan && removeSamples ? plan.removableSamples.length : 0;

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (/\.xlsx?$/i.test(file.name)) {
      setFileName(`${file.name} — please save as CSV, or copy & paste the cells instead`);
      return;
    }
    setFileName(file.name);
    setText(await readCsvFile(file));
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-header">
          <strong style={{ fontSize: '16px' }}>Import Crew from Excel</strong>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="sheet-body">
          <div className="sched-hint">
            <ClipboardPaste size={14} style={{ verticalAlign: '-2px', marginRight: '4px' }} />
            In Excel, select the table <b>including the header row</b>, press Ctrl+C, then paste below.
            Columns: Employee ID · Name · Department · Shift (Day/Night) · Vacation · Family Day. Existing
            crew are matched by Employee ID. Attendance records are never changed.
          </div>

          <textarea
            className="input-field import-text mono"
            placeholder={'Employee ID\tName\tDepartment\tShift\tVacation\tFamily Day\nMF-101\tWang Xiaoming\tCNC Machining\tDay\t10\t1'}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setFileName(null);
            }}
            rows={6}
          />

          <div className="two-col">
            <button type="button" className="btn-secondary" onClick={() => fileRef.current?.click()}>
              <FileUp size={16} /> Open CSV file
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() =>
                triggerFileDownload('shopclock-crew-template.csv', '﻿' + IMPORT_TEMPLATE_CSV, 'text/csv;charset=utf-8;')
              }
            >
              <Download size={16} /> Template
            </button>
          </div>
          <input ref={fileRef} type="file" accept=".csv,.txt,.tsv,.xlsx,.xls" hidden onChange={handleFile} />
          {fileName && <div className="import-file mono">{fileName}</div>}

          {plan && (
            <>
              <div className="import-summary">
                <span className="pill green mono">New {plan.counts.new}</span>
                <span className="pill sky mono">Update {plan.counts.update}</span>
                <span className="pill slate mono">Same {plan.counts.same}</span>
                {plan.counts.error > 0 && <span className="pill red mono">Skip {plan.counts.error}</span>}
              </div>
              <div className="import-cols">
                {plan.hasHeader ? 'Columns found: ' : 'No header row — using order: '}
                {plan.detectedColumns.map((f) => FIELD_LABELS[f]).join(' · ')}
              </div>

              <div className="import-list">
                {plan.rows.map((r) => (
                  <div key={r.line} className={`import-row ${r.kind}`}>
                    <span className="import-line mono">#{r.line}</span>
                    <div className="import-main">
                      {r.employee ? (
                        <>
                          <div>
                            <span className="emp-id-badge mono">{r.employee.employeeId}</span>{' '}
                            <strong>{r.employee.name}</strong>
                          </div>
                          <div className="import-meta">
                            {r.employee.department} · {r.employee.defaultShift === 'day' ? 'Day' : 'Night'}
                            {r.employee.annualLeaveDays !== undefined && ` · ${r.employee.annualLeaveDays}d vacation`}
                            {r.employee.familyDayDays !== undefined && ` · ${r.employee.familyDayDays}d family day`}
                            {!r.employee.active && ' · Inactive'}
                          </div>
                          {r.kind === 'update' && r.changes && (
                            <div className="import-meta">{r.changes.join(', ')}</div>
                          )}
                        </>
                      ) : (
                        <div className="import-error">{r.error}</div>
                      )}
                      {r.warnings.map((w) => (
                        <div key={w} className="import-warn">
                          <AlertTriangle size={12} style={{ verticalAlign: '-1px' }} /> {w}
                        </div>
                      ))}
                    </div>
                    <span className={`pill ${KIND_PILL[r.kind].tone}`}>{KIND_PILL[r.kind].label}</span>
                  </div>
                ))}
              </div>

              {plan.removableSamples.length > 0 && (
                <label className="import-check">
                  <input
                    type="checkbox"
                    checked={removeSamples}
                    onChange={(e) => setRemoveSamples(e.target.checked)}
                  />
                  Remove {plan.removableSamples.length} sample crew (
                  {plan.removableSamples.map((e) => e.name).join(', ')})
                </label>
              )}
            </>
          )}
        </div>

        <div className="sheet-footer">
          <button type="button" className="btn-secondary" style={{ width: 'auto' }} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={!plan || changeCount + removing === 0}
            onClick={() => plan && onImport(plan, removeSamples)}
          >
            {plan ? `Import ${changeCount} crew${removing ? ` · remove ${removing} samples` : ''}` : 'Paste data to preview'}
          </button>
        </div>
      </div>
    </div>
  );
}
