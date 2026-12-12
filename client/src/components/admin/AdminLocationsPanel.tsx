import React, { useState, useEffect } from 'react';
import { api } from '../../api/client';

export interface DynamicLocation {
  id: string;
  name: string;
  region: string;
  code?: string;
  isActive: boolean;
  createdAt?: string;
}

interface AdminLocationsPanelProps {
  standalone?: boolean;
}

const REGION_OPTIONS = ['Eastern', 'Western', 'Central', 'Northern', 'Southern', 'Other'];

export const AdminLocationsPanel: React.FC<AdminLocationsPanelProps> = ({ standalone = false }) => {
  const [locations, setLocations] = useState<DynamicLocation[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [success, setSuccess] = useState<string>('');

  // Add form state
  const [newName, setNewName] = useState('');
  const [newRegion, setNewRegion] = useState('Eastern');
  const [newCode, setNewCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editRegion, setEditRegion] = useState('Eastern');
  const [editCode, setEditCode] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const loadLocations = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.admin.getLocations();
      setLocations(res.data?.locations || []);
    } catch (e: any) {
      setError(e.response?.data?.error || 'Failed to load dynamic locations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLocations();
  }, []);

  const flashSuccess = (msg: string) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(''), 5000);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setError('Please enter a location name.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await api.admin.createLocation({
        name: newName.trim(),
        region: newRegion,
        code: newCode.trim() || undefined
      });
      setNewName('');
      setNewCode('');
      setNewRegion('Eastern');
      flashSuccess(res.data?.message || 'Location added successfully.');
      await loadLocations();
    } catch (e: any) {
      setError(e.response?.data?.error || 'Failed to add location.');
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (loc: DynamicLocation) => {
    setEditingId(loc.id);
    setEditName(loc.name);
    setEditRegion(loc.region || 'Eastern');
    setEditCode(loc.code || '');
  };

  const handleSaveEdit = async (id: string) => {
    if (!editName.trim()) {
      setError('Location name cannot be empty.');
      return;
    }
    setSavingEdit(true);
    setError('');
    try {
      const res = await api.admin.updateLocation(id, {
        name: editName.trim(),
        region: editRegion,
        code: editCode.trim()
      });
      setEditingId(null);
      flashSuccess(res.data?.message || 'Location updated.');
      await loadLocations();
    } catch (e: any) {
      setError(e.response?.data?.error || 'Failed to update location.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (loc: DynamicLocation) => {
    setError('');
    try {
      await api.admin.updateLocation(loc.id, { isActive: !loc.isActive });
      flashSuccess(`Location "${loc.name}" ${loc.isActive ? 'disabled' : 'enabled'}.`);
      await loadLocations();
    } catch (e: any) {
      setError(e.response?.data?.error || 'Failed to toggle location status.');
    }
  };

  const handleDelete = async (loc: DynamicLocation) => {
    if (!window.confirm(`Remove location "${loc.name}"? It will no longer appear in request dropdowns.`)) {
      return;
    }
    setError('');
    try {
      const res = await api.admin.deleteLocation(loc.id);
      flashSuccess(res.data?.message || 'Location removed.');
      await loadLocations();
    } catch (e: any) {
      setError(e.response?.data?.error || 'Failed to delete location.');
    }
  };

  const regionBadgeClass = (region: string) => {
    switch (region) {
      case 'Eastern':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'Western':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'Central':
        return 'bg-purple-50 text-purple-700 border-purple-200';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  return (
    <div className={standalone ? 'p-6 max-w-6xl mx-auto space-y-6' : 'space-y-6'}>
      {standalone && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">KSA Locations Management</h1>
            <p className="text-sm text-slate-500 mt-1">
              Manage available employee work locations dynamically. Active locations immediately appear in Single Request, Bulk Import, and Slot Booking forms.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 bg-white border border-slate-200 px-3.5 py-2 rounded-xl shadow-xs">
            <span className="material-symbols-outlined text-[18px] text-secondary">location_on</span>
            <span>{locations.filter(l => l.isActive).length} Active / {locations.length} Total</span>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">error</span>
            <span>{error}</span>
          </div>
          <button onClick={() => setError('')} className="text-red-500 hover:text-red-700 text-xs font-bold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {success && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px] text-emerald-600">check_circle</span>
          <span>{success}</span>
        </div>
      )}

      {/* Add New Location Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
        <div className="flex items-center gap-2 mb-4">
          <span className="material-symbols-outlined text-secondary text-[20px]">add_location_alt</span>
          <h2 className="text-sm font-bold text-slate-900">Add New Location</h2>
        </div>
        <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-6">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Location Name *
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Central Region (KSA — Riyadh / Al-Kharj)"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary"
              required
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              KSA Region *
            </label>
            <select
              value={newRegion}
              onChange={(e) => setNewRegion(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary"
            >
              {REGION_OPTIONS.map(r => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Short Code
            </label>
            <input
              type="text"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="e.g. KSA-CENT"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full px-4 py-2 rounded-xl bg-secondary hover:bg-secondary-hover text-white text-sm font-semibold shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              {submitting ? 'Adding...' : 'Add Location'}
            </button>
          </div>
        </form>
      </div>

      {/* Locations Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Configured Locations</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Active locations are selectable across all medical request and slot booking workflows.
            </p>
          </div>
          <button
            onClick={loadLocations}
            className="text-xs font-semibold text-slate-600 hover:text-primary flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">refresh</span>
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading locations...</div>
        ) : locations.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No locations configured yet. Add a location above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Location Name</th>
                  <th className="py-3 px-4">Region</th>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {locations.map((loc) => {
                  const isEditing = editingId === loc.id;
                  return (
                    <tr key={loc.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-secondary"
                          />
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="material-symbols-outlined text-[18px] text-secondary">location_on</span>
                            <span>{loc.name}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {isEditing ? (
                          <select
                            value={editRegion}
                            onChange={(e) => setEditRegion(e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                          >
                            {REGION_OPTIONS.map(r => (
                              <option key={r} value={r}>{r}</option>
                            ))}
                          </select>
                        ) : (
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${regionBadgeClass(loc.region)}`}>
                            {loc.region}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editCode}
                            onChange={(e) => setEditCode(e.target.value)}
                            placeholder="CODE"
                            className="w-28 px-2 py-1 rounded-lg border border-slate-300 text-xs uppercase"
                          />
                        ) : (
                          loc.code || '—'
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          onClick={() => handleToggleActive(loc)}
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                            loc.isActive
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                              : 'bg-slate-100 text-slate-500 border border-slate-200 hover:bg-slate-200'
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${loc.isActive ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                          {loc.isActive ? 'Active' : 'Disabled'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {isEditing ? (
                            <>
                              <button
                                onClick={() => handleSaveEdit(loc.id)}
                                disabled={savingEdit}
                                className="px-2.5 py-1 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary/90 cursor-pointer"
                              >
                                {savingEdit ? 'Saving...' : 'Save'}
                              </button>
                              <button
                                onClick={() => setEditingId(null)}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                onClick={() => startEdit(loc)}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-[15px]">edit</span>
                                Edit
                              </button>
                              <button
                                onClick={() => handleDelete(loc)}
                                className="px-2.5 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-[15px]">delete</span>
                                Remove
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
