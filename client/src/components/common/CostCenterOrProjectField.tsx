import React from 'react';
import { SearchableSelect } from './SearchableSelect';

export type CostCenterMode = 'COST_CENTER' | 'PROJECT_ID';

interface CostCenterOption {
  code: string;
  description?: string;
}

interface CostCenterOrProjectFieldProps {
  id?: string;
  mode: CostCenterMode;
  onModeChange: (mode: CostCenterMode) => void;
  value: string;
  onChange: (value: string) => void;
  costCenters: CostCenterOption[];
  required?: boolean;
  labelClassName?: string;
  inputClassName?: string;
  emptyHighlight?: boolean;
}

export const CostCenterOrProjectField: React.FC<CostCenterOrProjectFieldProps> = ({
  id,
  mode,
  onModeChange,
  value,
  onChange,
  costCenters,
  required = true,
  labelClassName = 'text-xs font-semibold text-[#5A6472]',
  inputClassName = 'w-full border bg-white rounded-lg px-3 py-2 text-[13px] min-h-[44px] focus:outline-none focus:border-secondary shadow-2xs font-semibold',
  emptyHighlight = true
}) => {
  const isEmpty = !value.trim();

  const resolvedInputClass = emptyHighlight
    ? `${inputClassName} ${isEmpty ? 'border-amber-300 bg-amber-50/40 text-slate-700' : 'border-[#C5CED7] text-[#1B2430]'}`
    : inputClassName;

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <label className={labelClassName} htmlFor={id}>
          {mode === 'COST_CENTER' ? 'Cost Center' : 'Project ID'}
          {required ? ' *' : ''}
        </label>
        <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200/90 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (mode !== 'COST_CENTER') {
                onModeChange('COST_CENTER');
                onChange('');
              }
            }}
            className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold transition-all cursor-pointer ${
              mode === 'COST_CENTER'
                ? 'bg-primary text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Cost Center
          </button>
          <button
            type="button"
            onClick={() => {
              if (mode !== 'PROJECT_ID') {
                onModeChange('PROJECT_ID');
                onChange('');
              }
            }}
            className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold transition-all cursor-pointer ${
              mode === 'PROJECT_ID'
                ? 'bg-secondary text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Project ID
          </button>
        </div>
      </div>

      {mode === 'COST_CENTER' ? (
        <SearchableSelect
          id={id}
          value={value}
          onChange={onChange}
          placeholder="Select Cost Center from DB..."
          searchPlaceholder="Search cost center code or description..."
          options={costCenters.map((cc) => ({
            value: cc.code,
            label: cc.description ? `${cc.code} — ${cc.description}` : cc.code
          }))}
          className={resolvedInputClass}
        />
      ) : (
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Enter Project ID manually (e.g. PRJ-2026-0412)"
          className={resolvedInputClass}
        />
      )}
    </div>
  );
};
