import React, { useState, useEffect } from 'react';
import { api } from '../../api/client';

type RbacRole = 'HR' | 'REQUESTER' | 'CENTRAL' | 'CLINIC' | 'FINANCE' | 'ADMIN';

interface RbacModuleDef {
  id: string;
  label: string;
  description: string;
}

const ROLE_COLUMNS: Array<{ key: RbacRole; label: string; locked?: boolean }> = [
  { key: 'HR', label: 'HR COORDINATOR' },
  { key: 'REQUESTER', label: 'HSE REQUESTER' },
  { key: 'CENTRAL', label: 'CENTRAL MEDICAL' },
  { key: 'CLINIC', label: 'CLINIC DESK' },
  { key: 'FINANCE', label: 'FINANCE CONTROLLER' },
  { key: 'ADMIN', label: 'SYSTEM ADMIN', locked: true }
];

export const AdminRbacMatrixPanel: React.FC = () => {
  const [modules, setModules] = useState<RbacModuleDef[]>([]);
  const [matrix, setMatrix] = useState<Record<string, Record<RbacRole, boolean>>>({});
  const [savedMatrix, setSavedMatrix] = useState<Record<string, Record<RbacRole, boolean>>>({});
  const [updatedAt, setUpdatedAt] = useState<string>('');
  const [updatedBy, setUpdatedBy] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [success, setSuccess] = useState<string>('');

  const loadMatrix = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.admin.getRbacMatrix();
      const m = res.data?.matrix || {};
      setModules(res.data?.modules || []);
      setMatrix(JSON.parse(JSON.stringify(m)));
      setSavedMatrix(JSON.parse(JSON.stringify(m)));
      setUpdatedAt(res.data?.updatedAt || '');
      setUpdatedBy(res.data?.updatedBy || '');
    } catch (e: any) {
      setError(e.response?.data?.error || 'Failed to load dynamic RBAC matrix.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMatrix();
  }, []);

  const flashSuccess = (msg: string) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(''), 5000);
  };

  const toggleCell = (moduleId: string, role: RbacRole) => {
    if (role === 'ADMIN') return; // Prevent admin self-lockout
    setMatrix((prev) => ({
      ...prev,
      [moduleId]: {
        ...(prev[moduleId] || { HR: false, REQUESTER: false, CENTRAL: false, CLINIC: false, FINANCE: false, ADMIN: true }),
        [role]: !prev[moduleId]?.[role]
      }
    }));
  };

  const changedCount = modules.reduce((acc, mod) => {
    let diff = 0;
    for (const col of ROLE_COLUMNS) {
      if (col.locked) continue;
      if (Boolean(matrix[mod.id]?.[col.key]) !== Boolean(savedMatrix[mod.id]?.[col.key])) {
        diff++;
      }
    }
    return acc + diff;
  }, 0);

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await api.admin.updateRbacMatrix(matrix);
      const next = res.data?.matrix || matrix;
      setMatrix(JSON.parse(JSON.stringify(next)));
      setSavedMatrix(JSON.parse(JSON.stringify(next)));
      setUpdatedAt(res.data?.updatedAt || new Date().toISOString());
      setUpdatedBy(res.data?.updatedBy || 'Administrator');
      window.dispatchEvent(new CustomEvent('ecc_rbac_updated', { detail: next }));
      flashSuccess(res.data?.message || 'Role Security Matrix saved and applied live.');
    } catch (e: any) {
      setError(e.response?.data?.error || 'Failed to save RBAC matrix.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    if (!window.confirm('Restore all role permissions back to enterprise defaults?')) return;
    setSaving(true);
    setError('');
    try {
      const res = await api.admin.resetRbacMatrix();
      const next = res.data?.matrix || {};
      setMatrix(JSON.parse(JSON.stringify(next)));
      setSavedMatrix(JSON.parse(JSON.stringify(next)));
      setUpdatedAt(res.data?.updatedAt || new Date().toISOString());
      setUpdatedBy(res.data?.updatedBy || 'Administrator');
      window.dispatchEvent(new CustomEvent('ecc_rbac_updated', { detail: next }));
      flashSuccess(res.data?.message || 'Role Security Matrix restored to defaults.');
    } catch (e: any) {
      setError(e.response?.data?.error || 'Failed to reset RBAC matrix.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 sm:p-6 space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="font-display font-bold text-base text-slate-900">
            Enterprise Role-Based Access Control (RBAC) Matrix
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Click any permission cell to grant or revoke workspace module access per role. Changes apply live to sidebar navigation and route guardrails.
          </p>
          {updatedAt && (
            <p className="text-[11px] text-slate-400 mt-1">
              Last updated {new Date(updatedAt).toLocaleString()} by <strong className="text-slate-600">{updatedBy}</strong>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {changedCount > 0 && (
            <button
              type="button"
              onClick={() => setMatrix(JSON.parse(JSON.stringify(savedMatrix)))}
              disabled={saving}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold cursor-pointer"
            >
              Discard ({changedCount})
            </button>
          )}
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={saving || loading}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[16px]">restart_alt</span>
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || loading || changedCount === 0}
            className="px-4 py-2 rounded-xl bg-secondary hover:bg-secondary-hover text-white text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <span className="material-symbols-outlined text-[16px]">save</span>
            <span>{saving ? 'Saving...' : changedCount > 0 ? `Save Changes (${changedCount})` : 'Saved'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
          {error}
        </div>
      )}

      {success && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
          <span className="material-symbols-outlined text-[16px] text-emerald-600">check_circle</span>
          <span>{success}</span>
        </div>
      )}

      {/* Interactive Matrix Table */}
      {loading ? (
        <div className="p-10 text-center text-xs text-slate-500">Loading dynamic RBAC permissions...</div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#0F172A] text-white text-[10.5px] uppercase tracking-wider font-bold">
                <th className="py-3.5 px-4 min-w-[240px]">Workspace Module</th>
                {ROLE_COLUMNS.map((col) => (
                  <th key={col.key} className="py-3.5 px-3 text-center whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <span>{col.label}</span>
                      {col.locked && (
                        <span className="material-symbols-outlined text-[13px] text-amber-400" title="Locked to prevent admin lockout">
                          lock
                        </span>
                      )}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {modules.map((mod) => (
                <tr key={mod.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-4">
                    <div className="font-bold text-slate-900">{mod.label}</div>
                    <div className="text-[11px] text-slate-400">{mod.description}</div>
                  </td>
                  {ROLE_COLUMNS.map((col) => {
                    const allowed = Boolean(matrix[mod.id]?.[col.key]);
                    const isDirty = !col.locked && allowed !== Boolean(savedMatrix[mod.id]?.[col.key]);
                    return (
                      <td key={col.key} className="py-3 px-3 text-center">
                        <button
                          type="button"
                          disabled={col.locked}
                          onClick={() => toggleCell(mod.id, col.key)}
                          title={
                            col.locked
                              ? 'System Administrator always retains full access'
                              : `${allowed ? 'Revoke' : 'Grant'} ${mod.label} for ${col.label}`
                          }
                          className={`inline-flex items-center justify-center h-7 w-7 rounded-full border transition-all ${
                            col.locked
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-600 cursor-not-allowed opacity-80'
                              : allowed
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-600 hover:bg-emerald-100 cursor-pointer'
                                : 'bg-slate-50 border-slate-200 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer'
                          } ${isDirty ? 'ring-2 ring-secondary ring-offset-1' : ''}`}
                        >
                          <span className="material-symbols-outlined text-[15px]">
                            {allowed ? 'check' : 'remove'}
                          </span>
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
    </div>
  );
};
