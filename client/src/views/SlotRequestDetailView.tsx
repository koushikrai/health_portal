import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { SlotAllocationWorkspace } from '../components/slots/SlotAllocationWorkspace';
import { SearchableSelect } from '../components/common/SearchableSelect';

interface ClinicOption {
  id: string;
  code: string;
  name: string;
}

interface AllocationRow {
  vendorId: string;
  vendorName: string;
  slots: number;
}

export const SlotRequestDetailView: React.FC = () => {
  const { slotId: rawSlotId } = useParams<{ slotId: string }>();
  const navigate = useNavigate();
  const slotId = rawSlotId ? decodeURIComponent(rawSlotId) : '';

  const [slotReq, setSlotReq] = useState<any>(null);
  const [allClinics, setAllClinics] = useState<ClinicOption[]>([]);
  const [clinicRows, setClinicRows] = useState<AllocationRow[]>([]);
  const [addClinicId, setAddClinicId] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [workspaceRefreshKey, setWorkspaceRefreshKey] = useState<number>(0);

  const loadSlotData = async (silent = false) => {
    if (!slotId) return;
    try {
      if (!silent) setLoading(true);
      const [queueRes, clinicsRes] = await Promise.all([
        api.getSlotQueue({ includeExpired: true }),
        api.getClinics()
      ]);

      const fetchedClinics: ClinicOption[] = (clinicsRes.data?.clinics || []).map((c: any) => ({
        id: c.id,
        code: c.code || c.id,
        name: c.name
      }));
      setAllClinics(fetchedClinics);

      const list: any[] = queueRes.data?.requests || [];
      const found = list.find((r) => r.id === slotId) || null;
      setSlotReq(found);

      if (found) {
        const allocMap: Record<string, number> = {};
        if (found.allocations && !Array.isArray(found.allocations) && typeof found.allocations === 'object') {
          Object.entries(found.allocations).forEach(([vId, val]) => {
            const n = Number(val) || 0;
            if (n > 0) allocMap[vId] = n;
          });
        } else if (Array.isArray(found.allocations)) {
          found.allocations.forEach((a: any) => {
            const n = Number(a.allocatedSlots) || 0;
            if (a.vendorId && n > 0) allocMap[a.vendorId] = n;
          });
        }
        if (Array.isArray(found.activeAllocations)) {
          found.activeAllocations.forEach((a: any) => {
            const n = Number(a.allocatedSlots) || 0;
            if (a.vendorId && n > 0) allocMap[a.vendorId] = n;
          });
        }

        const savedEntries = Object.entries(allocMap);
        if (savedEntries.length > 0) {
          setClinicRows(
            savedEntries.map(([vId, slots]) => ({
              vendorId: vId,
              vendorName:
                fetchedClinics.find((c) => c.id === vId)?.name ||
                (Array.isArray(found.activeAllocations)
                  ? found.activeAllocations.find((a: any) => a.vendorId === vId)?.vendorName
                  : undefined) ||
                vId,
              slots
            }))
          );
        } else if (fetchedClinics.length > 0) {
          setClinicRows(
            fetchedClinics.slice(0, 2).map((c) => ({
              vendorId: c.id,
              vendorName: c.name,
              slots: 0
            }))
          );
        }
      }
    } catch (e: any) {
      setBanner({ type: 'error', text: e?.response?.data?.error || e?.message || 'Failed to load slot request.' });
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadSlotData();
  }, [slotId]);

  const totalAllocated = clinicRows.reduce((sum, r) => sum + (Number(r.slots) || 0), 0);
  const requestedSlots = Number(slotReq?.requestedSlots) || 0;
  const assignedWorkforce = Number(slotReq?.assignedSlots ?? slotReq?.assignedCount ?? 0);
  const isFinalized = slotReq?.status === 'FINALIZED';
  const canFinalize =
    !isFinalized && requestedSlots > 0 && totalAllocated >= requestedSlots && assignedWorkforce >= requestedSlots;

  const availableClinicsToAdd = allClinics.filter(
    (c) => !clinicRows.some((r) => r.vendorId === c.id)
  );

  const handleSlotChange = (vendorId: string, val: string) => {
    const parsed = Math.max(0, parseInt(val, 10) || 0);
    setClinicRows((prev) =>
      prev.map((r) => (r.vendorId === vendorId ? { ...r, slots: parsed } : r))
    );
  };

  const handleAssignAllHere = (vendorId: string) => {
    setClinicRows((prev) =>
      prev.map((r) => ({
        ...r,
        slots: r.vendorId === vendorId ? requestedSlots : 0
      }))
    );
  };

  const handleRemoveClinic = (vendorId: string) => {
    setClinicRows((prev) => prev.filter((r) => r.vendorId !== vendorId));
  };

  const handleAddClinic = (vendorId: string) => {
    if (!vendorId) return;
    const found = allClinics.find((c) => c.id === vendorId);
    if (!found) return;
    setClinicRows((prev) => [
      ...prev,
      { vendorId: found.id, vendorName: found.name, slots: 0 }
    ]);
    setAddClinicId('');
  };

  const handleSplitEvenly = () => {
    if (clinicRows.length === 0 || requestedSlots <= 0) return;
    const base = Math.floor(requestedSlots / clinicRows.length);
    let rem = requestedSlots % clinicRows.length;
    setClinicRows((prev) =>
      prev.map((r) => {
        const extra = rem > 0 ? 1 : 0;
        if (rem > 0) rem -= 1;
        return { ...r, slots: base + extra };
      })
    );
  };

  const handleConfirmAllocation = async () => {
    if (!slotReq) return;
    const allocationsMap: Record<string, number> = {};
    let sum = 0;
    clinicRows.forEach((r) => {
      if (r.vendorId && r.slots > 0) {
        allocationsMap[r.vendorId] = (allocationsMap[r.vendorId] || 0) + r.slots;
        sum += r.slots;
      }
    });

    if (sum === 0) {
      setBanner({ type: 'error', text: 'Please allocate at least 1 slot to a clinic before confirming.' });
      return;
    }

    try {
      setSaving(true);
      setBanner(null);
      const res = await api.allocateSlots(slotReq.id, {
        allocations: allocationsMap,
        status: sum >= requestedSlots ? 'CONFIRMED' : 'ALLOCATED'
      });
      setBanner({
        type: 'success',
        text:
          res.data?.message ||
          `Allocation confirmed & saved: ${sum} of ${requestedSlots} slots distributed across ${Object.keys(allocationsMap).length} clinic(s).`
      });
      await loadSlotData(true);
      setWorkspaceRefreshKey((k) => k + 1);
    } catch (e: any) {
      setBanner({
        type: 'error',
        text: e?.response?.data?.error || e?.message || 'Failed to save clinic allocation.'
      });
    } finally {
      setSaving(false);
    }
  };

  const handleFinalizeAllocation = async () => {
    if (!slotReq || isFinalized) return;
    if (!canFinalize) {
      setBanner({
        type: 'error',
        text: `Please ensure all ${requestedSlots} slots are allocated and all ${requestedSlots} employees are assigned before finalizing.`
      });
      return;
    }

    const ok = window.confirm(
      `Finalize and lock allocation for ${slotReq.id}?\n\nOnce submitted to the hospitals, clinic allocations and employee assignments can no longer be changed or overridden.`
    );
    if (!ok) return;

    const allocationsMap: Record<string, number> = {};
    clinicRows.forEach((r) => {
      if (r.vendorId && r.slots > 0) {
        allocationsMap[r.vendorId] = (allocationsMap[r.vendorId] || 0) + r.slots;
      }
    });

    try {
      setSaving(true);
      setBanner(null);
      await api.allocateSlots(slotReq.id, {
        allocations: allocationsMap,
        status: 'FINALIZED'
      });
      setBanner({
        type: 'success',
        text: `Allocation ${slotReq.id} finalized & submitted to hospitals. Clinic allocations are now locked.`
      });
      await loadSlotData(true);
      setWorkspaceRefreshKey((k) => k + 1);
    } catch (e: any) {
      setBanner({
        type: 'error',
        text: e?.response?.data?.error || e?.message || 'Failed to finalize allocation.'
      });
    } finally {
      setSaving(false);
    }
  };

  const formatNeedBy = (iso?: string) => {
    if (!iso) return 'Flexible';
    try {
      return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return iso;
    }
  };

  const inferRegion = (plant?: string, note?: string) => {
    const hay = `${plant || ''} ${note || ''}`;
    if (/(western|yanbu|jeddah|rabigh)/i.test(hay)) return 'Western Region';
    if (/(central|riyadh)/i.test(hay)) return 'Central Region';
    if (/(southern|abha|jazan|jizan|najran)/i.test(hay)) return 'Southern Region';
    return 'Eastern Region';
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5 bg-[#F8FAFC] min-h-screen">
      {/* Top Navigation Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/requests')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs shadow-2xs transition-colors cursor-pointer self-start"
        >
          <span className="material-symbols-outlined text-[16px]">arrow_back</span>
          <span>Back to Requests Queue</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              loadSlotData(true);
              setWorkspaceRefreshKey((k) => k + 1);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs shadow-2xs cursor-pointer"
          >
            <span className="material-symbols-outlined text-[15px]">refresh</span>
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-xs font-semibold text-slate-500">
          Loading slot allocation &amp; workforce workspace...
        </div>
      ) : !slotReq ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3">
          <div className="text-base font-bold text-slate-800">Slot Request "{slotId}" not found</div>
          <p className="text-xs text-slate-500">This slot reservation may have been removed or expired.</p>
          <button
            type="button"
            onClick={() => navigate('/requests')}
            className="px-4 py-2 rounded-xl bg-secondary text-white font-semibold text-xs cursor-pointer"
          >
            Return to Requests Queue
          </button>
        </div>
      ) : (
        <>
          {/* SECTION 1 (TOP): CLINIC SLOT ALLOCATION QUEUE (Matching Img 1) */}
          <div className="bg-white border-2 border-primary/15 rounded-2xl shadow-2xs overflow-hidden">
            {/* Slot Header Strip */}
            <div className="px-5 py-4 bg-slate-50/80 border-b border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono text-xs font-extrabold px-2.5 py-1 rounded-lg bg-primary text-white">
                  {slotReq.id}
                </span>
                <h1 className="text-base font-extrabold text-slate-900 m-0">
                  {slotReq.title || slotReq.test?.name || 'Medical Slot Quota'}
                </h1>
                {slotReq.department && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-200/70 text-slate-700">
                    {slotReq.department}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  <span className="material-symbols-outlined text-[13px]">location_on</span>
                  {inferRegion(slotReq.plant, slotReq.note)}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                    isFinalized
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : totalAllocated >= requestedSlots && requestedSlots > 0
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {isFinalized && <span className="material-symbols-outlined text-[13px]">lock</span>}
                  {isFinalized
                    ? 'Finalized & Locked'
                    : totalAllocated >= requestedSlots && requestedSlots > 0
                    ? `Allocated (${totalAllocated}/${requestedSlots})`
                    : `Pending Allocation (${totalAllocated}/${requestedSlots})`}
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-600 font-semibold flex-wrap">
                <span>
                  <strong className="text-slate-900">{requestedSlots}</strong> slots requested
                </span>
                <span>&bull;</span>
                <span>
                  <strong className="text-emerald-700">{assignedWorkforce}/{requestedSlots}</strong> workforce assigned
                </span>
                <span>&bull;</span>
                <span>Need-by {formatNeedBy(slotReq.needByDate)}</span>
              </div>
            </div>

            {/* Allocation Editor Body */}
            <div className="p-5 space-y-4">
              {isFinalized && (
                <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2">
                  <span className="material-symbols-outlined text-[16px] text-emerald-700">lock</span>
                  <span>
                    Finalized &amp; Submitted to Hospitals — Hospital clinic allocations and employee assignments are permanently locked and cannot be overridden.
                  </span>
                </div>
              )}

              {banner && (
                <div
                  className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
                    banner.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[16px]">
                      {banner.type === 'success' ? 'check_circle' : 'error'}
                    </span>
                    <span>{banner.text}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBanner(null)}
                    className="text-current opacity-60 hover:opacity-100 cursor-pointer"
                  >
                    &times;
                  </button>
                </div>
              )}

              {/* Clinic Split Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {clinicRows.map((row) => (
                  <div
                    key={row.vendorId}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2"
                  >
                    <div className="text-xs font-bold text-slate-800 truncate" title={row.vendorName}>
                      {row.vendorName}
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={requestedSlots}
                      value={row.slots}
                      disabled={isFinalized}
                      onChange={(e) => handleSlotChange(row.vendorId, e.target.value)}
                      className={`w-full px-3 py-2 rounded-lg border text-sm font-bold focus:outline-none ${
                        isFinalized
                          ? 'border-slate-200 bg-slate-100 text-slate-600 cursor-not-allowed'
                          : 'border-slate-300 bg-white text-slate-900 focus:border-secondary'
                      }`}
                    />
                    {!isFinalized && (
                      <div className="flex items-center justify-between text-[11px]">
                        <button
                          type="button"
                          onClick={() => handleAssignAllHere(row.vendorId)}
                          className="text-slate-500 hover:text-secondary font-semibold cursor-pointer"
                        >
                          All {requestedSlots} here
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveClinic(row.vendorId)}
                          className="text-slate-400 hover:text-rose-600 font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Action Footer Bar */}
              <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-wrap">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold ${
                      totalAllocated === requestedSlots
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : totalAllocated > requestedSlots
                        ? 'bg-rose-50 text-rose-700 border border-rose-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {totalAllocated} of {requestedSlots} allocated
                  </span>

                  {!isFinalized && availableClinicsToAdd.length > 0 && (
                    <div className="w-56">
                      <SearchableSelect
                        value={addClinicId}
                        onChange={handleAddClinic}
                        placeholder="+ Add Clinic..."
                        searchPlaceholder="Search clinic..."
                        options={availableClinicsToAdd.map((c) => ({
                          value: c.id,
                          label: c.name
                        }))}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                      />
                    </div>
                  )}
                </div>

                {isFinalized ? (
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-xs">
                    <span className="material-symbols-outlined text-[15px]">verified</span>
                    <span>Submitted &amp; Locked</span>
                  </span>
                ) : (
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={handleSplitEvenly}
                      disabled={clinicRows.length === 0}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 font-bold text-xs cursor-pointer transition-colors"
                    >
                      Split evenly
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmAllocation}
                      disabled={saving || totalAllocated <= 0}
                      className="px-4 py-2 rounded-xl bg-secondary hover:bg-secondary-hover disabled:opacity-50 text-white font-bold text-xs shadow-xs cursor-pointer transition-colors"
                    >
                      {saving
                        ? 'Saving...'
                        : totalAllocated > 0 && (slotReq?.allocatedSlots > 0 || (slotReq?.allocations && Object.keys(slotReq.allocations).length > 0))
                        ? 'Update allocation'
                        : 'Confirm allocation'}
                    </button>
                    <button
                      type="button"
                      onClick={handleFinalizeAllocation}
                      disabled={saving || !canFinalize}
                      title={
                        canFinalize
                          ? 'Finalize and lock hospital allocations so they cannot be overridden'
                          : `Assign all ${requestedSlots} employees first (${assignedWorkforce}/${requestedSlots} assigned)`
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 disabled:opacity-40 text-white font-bold text-xs shadow-xs cursor-pointer transition-colors"
                    >
                      <span className="material-symbols-outlined text-[15px]">lock</span>
                      <span>Submit Finalized Allocation</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* SECTION 2 (BOTTOM): BOOKED SLOTS & WORKFORCE (Single unified header on top) */}
          <SlotAllocationWorkspace
            key={`${slotReq.id}-${workspaceRefreshKey}`}
            slotId={slotReq.id}
            isActive={true}
            inline={true}
            hideHeader={true}
            isFinalized={isFinalized}
            onAssignmentUpdated={() => loadSlotData(true)}
          />
        </>
      )}
    </div>
  );
};
