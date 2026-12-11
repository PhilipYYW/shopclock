import { useState } from 'react';
import { X } from 'lucide-react';
import type { DayConfig, DayOverrideMode } from '../types/attendance';
import { getDayKind } from '../utils/attendanceEngine';

interface DayOverrideSheetProps {
  dateStr: string;
  currentConfig?: DayConfig;
  onClose: () => void;
  onSave: (config: DayConfig | null) => void;
}

export function DayOverrideSheet({
  dateStr,
  currentConfig,
  onClose,
  onSave
}: DayOverrideSheetProps) {
  const autoInfo = getDayKind(dateStr, {});
  const [mode, setMode] = useState<DayOverrideMode>(currentConfig?.mode ?? 'auto');
  const [label, setLabel] = useState<string>(currentConfig?.label ?? '');

  const handleSave = () => {
    if (mode === 'auto') {
      onSave(null);
      return;
    }
    onSave({
      date: dateStr,
      mode,
      label: label.trim() || undefined
    });
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-header">
          <div>
            <strong style={{ fontSize: '16px' }}>Day Schedule Override</strong>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{dateStr}</div>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="sheet-body">
          <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            Default BC Calendar:{' '}
            <strong>
              {autoInfo.isStatHoliday
                ? `BC Stat Holiday (${autoInfo.holidayName})`
                : autoInfo.isWeekend
                ? 'Weekend Holiday'
                : autoInfo.isFriday
                ? 'Friday (Day Shift Only)'
                : 'Regular Workday'}
            </strong>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {(
              [
                ['auto', 'Use Default BC Calendar'],
                ['holiday', 'Mark as Holiday / Plant Shutdown (100% Holiday OT)'],
                ['workday', 'Mark as Regular Workday']
              ] as [DayOverrideMode, string][]
            ).map(([m, text]) => (
              <button
                key={m}
                type="button"
                className={`seg-btn ${mode === m ? 'active' : ''}`}
                style={{ textAlign: 'left', padding: '12px' }}
                onClick={() => setMode(m)}
              >
                {text}
              </button>
            ))}
          </div>

          {mode !== 'auto' && (
            <div>
              <span className="field-label">Holiday / Shutdown Label</span>
              <input
                type="text"
                className="input-field"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Plant Shutdown, Observed Stat Holiday"
              />
            </div>
          )}
        </div>

        <div className="sheet-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" style={{ flex: 1 }} onClick={handleSave}>
            Apply Day Rule
          </button>
        </div>
      </div>
    </div>
  );
}
