import React, { useEffect, useState, useMemo } from 'react';
import { api } from '../api/client';

interface CentralDashboardViewProps {
  onNavigateToTab?: (tab: string) => void;
}

export const CentralDashboardView: React.FC<CentralDashboardViewProps> = ({ onNavigateToTab }) => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [requests, setRequests] = useState<any[]>([]);
  const [slotQueue, setSlotQueue] = useState<any[]>([]);
  const [clinics, setClinics] = useState<any[]>([]);
  const [clearanceKpis, setClearanceKpis] = useState<any>(null);

  const loadData = async (silent = false) => {
    try {
      if (silent) setRefreshing(true);
      else setLoading(true);

      const [reqRes, slotRes, clinicRes, clearanceRes] = await Promise.all([
        api.getRequests(),
        api.getSlotQueue().catch(() => ({ data: { slots: [], queue: [] } })),
        api.getClinics().catch(() => ({ data: { clinics: [] } })),
        api.getWorkforceClearance().catch(() => ({ data: { kpis: null } }))
      ]);

      setRequests(reqRes.data?.requests || []);
      setSlotQueue(slotRes.data?.requests || slotRes.data?.slots || slotRes.data?.queue || []);
      setClinics(clinicRes.data?.clinics || []);
      if (clearanceRes.data?.kpis) setClearanceKpis(clearanceRes.data.kpis);
    } catch (e) {
      console.error('Failed to load Central Medical dashboard:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Safe helpers to normalize slot.allocations (supports both array and Record<vendorId, number>)
  const getAllocationEntries = (slot: any): Array<{ vendorId: string; slots: number }> => {
    const allocs = slot?.allocations;
    if (Array.isArray(allocs)) {
      return allocs.map((a: any) => ({
        vendorId: a.vendorId || a.clinicId || a.id || '',
        slots: Number(a.allocatedSlots ?? a.slots ?? 0) || 0
      }));
    }
    if (allocs && typeof allocs === 'object') {
      return Object.entries(allocs).map(([vendorId, val]) => ({
        vendorId,
        slots: Number(val) || 0
      }));
    }
    return [];
  };

  const getAllocatedTotal = (slot: any): number => {
    if (typeof slot?.allocatedTotal === 'number') return slot.allocatedTotal;
    return getAllocationEntries(slot).reduce((sum, entry) => sum + entry.slots, 0);
  };

  // Operational Metrics
  const stats = useMemo(() => {
    const unassigned = requests.filter(
      (r) => !r.vendorId && r.status !== 'COMPLETED' && r.status !== 'CANCELLED' && r.status !== 'REJECTED'
    );
    const activeDispatch = requests.filter(
      (r) => r.vendorId && r.status !== 'COMPLETED' && r.status !== 'CANCELLED' && r.status !== 'REJECTED'
    );
    const completed = requests.filter((r) => r.status === 'COMPLETED' || Boolean(r.report?.result));

    const slotsNeedingAllocation = slotQueue.filter((s: any) => {
      const allocated = getAllocatedTotal(s);
      return allocated < (Number(s.requestedSlots) || 0);
    });

    const totalSlotsRequested = slotQueue.reduce((sum: number, s: any) => sum + (Number(s.requestedSlots) || 0), 0);
    const totalSlotsAllocated = slotQueue.reduce((sum: number, s: any) => sum + getAllocatedTotal(s), 0);

    return {
      unassignedCount: unassigned.length,
      unassignedList: unassigned,
      activeDispatchCount: activeDispatch.length,
      completedCount: completed.length,
      slotsNeedingAllocationCount: slotsNeedingAllocation.length,
      totalSlotsRequested,
      totalSlotsAllocated
    };
  }, [requests, slotQueue]);

  // Clinic Workload Distribution
  const clinicWorkload = useMemo(() => {
    const map: Record<
      string,
      { id: string; name: string; code: string; active: number; completed: number; allocatedSlots: number }
    > = {};

    clinics.forEach((c: any) => {
      map[c.id] = {
        id: c.id,
        name: c.name,
        code: c.code || 'CLN',
        active: 0,
        completed: 0,
        allocatedSlots: 0
      };
    });

    requests.forEach((r: any) => {
      if (!r.vendorId) return;
      if (!map[r.vendorId]) {
        map[r.vendorId] = {
          id: r.vendorId,
          name: r.vendor?.name || 'Clinic',
          code: r.vendor?.code || 'CLN',
          active: 0,
          completed: 0,
          allocatedSlots: 0
        };
      }
      const isDone = r.status === 'COMPLETED' || Boolean(r.report?.result);
      if (isDone) map[r.vendorId].completed += 1;
      else if (r.status !== 'CANCELLED' && r.status !== 'REJECTED') map[r.vendorId].active += 1;
    });

    slotQueue.forEach((s: any) => {
      getAllocationEntries(s).forEach((entry) => {
        if (entry.vendorId && map[entry.vendorId]) {
          map[entry.vendorId].allocatedSlots += entry.slots;
        }
      });
    });

    return Object.values(map).sort((a, b) => b.active + b.allocatedSlots - (a.active + a.allocatedSlots));
  }, [clinics, requests, slotQueue]);

  const formatDate = (iso?: string) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return iso;
    }
  };

  return (
    <div className="p-4 lg:p-6 max-w-7xl mx-auto space-y-5 text-slate-900">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="h-11 w-11 rounded-xl bg-primary text-white flex items-center justify-center shadow-xs shrink-0">
            <span className="material-symbols-outlined text-[24px] text-secondary">medical_services</span>
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-slate-900 m-0 leading-tight">Central Medical Operations</h1>
              <span className="text-[10.5px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-primary/10 text-primary">
                Triage &amp; Dispatch Hub
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 m-0">
              Monitor incoming slot reservations, assign clinics, and track live medical screening throughput
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs cursor-pointer transition-colors"
          >
            <span className={`material-symbols-outlined text-[16px] ${refreshing ? 'animate-spin' : ''}`}>refresh</span>
            <span>Refresh</span>
          </button>
          {onNavigateToTab && (
            <>
              <button
                type="button"
                onClick={() => onNavigateToTab('slots')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-secondary hover:bg-secondary-hover text-white font-semibold text-xs shadow-xs cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]">calendar_month</span>
                <span>Slot Allocation Queue</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateToTab('requests')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary/90 text-white font-semibold text-xs shadow-xs cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]">assignment</span>
                <span>Requests Queue</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* 4 Operational KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div
          onClick={() => onNavigateToTab?.('requests')}
          className="bg-white border border-slate-200 hover:border-secondary rounded-2xl p-4 shadow-2xs cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Unassigned Triage</span>
            <span className="material-symbols-outlined text-[18px] text-amber-600">pending_actions</span>
          </div>
          <div className="text-3xl font-bold text-slate-900 mt-1.5">{stats.unassignedCount}</div>
          <div className="text-[11.5px] text-slate-500 mt-1">Requests awaiting clinic assignment</div>
        </div>

        <div
          onClick={() => onNavigateToTab?.('slots')}
          className="bg-white border border-slate-200 hover:border-secondary rounded-2xl p-4 shadow-2xs cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Slots to Allocate</span>
            <span className="material-symbols-outlined text-[18px] text-secondary">calendar_month</span>
          </div>
          <div className="text-3xl font-bold text-secondary mt-1.5">{stats.slotsNeedingAllocationCount}</div>
          <div className="text-[11.5px] text-slate-500 mt-1">
            {stats.totalSlotsAllocated} / {stats.totalSlotsRequested} total slots split
          </div>
        </div>

        <div
          onClick={() => onNavigateToTab?.('requests')}
          className="bg-white border border-slate-200 hover:border-secondary rounded-2xl p-4 shadow-2xs cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Active at Clinics</span>
            <span className="material-symbols-outlined text-[18px] text-sky-600">local_hospital</span>
          </div>
          <div className="text-3xl font-bold text-primary mt-1.5">{stats.activeDispatchCount}</div>
          <div className="text-[11.5px] text-slate-500 mt-1">Assigned &amp; in clinic screening</div>
        </div>

        <div
          onClick={() => onNavigateToTab?.('reports')}
          className="bg-white border border-slate-200 hover:border-secondary rounded-2xl p-4 shadow-2xs cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Clearance Completed</span>
            <span className="material-symbols-outlined text-[18px] text-emerald-600">verified_user</span>
          </div>
          <div className="text-3xl font-bold text-emerald-700 mt-1.5">{stats.completedCount}</div>
          <div className="text-[11.5px] text-slate-500 mt-1">
            {clearanceKpis ? `${clearanceKpis.expiringWithin60 || 0} expiring soon` : 'Verified medical certificates'}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
          Loading Central Medical Operations telemetry...
        </div>
      ) : (
        <>
          {/* Main 2-Column Grid: Slot Allocation Watchlist + Clinic Workload */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-4">
            {/* Left: Slot Allocation Watchlist */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3.5">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 m-0">Slot Allocation Watchlist</h2>
                    <p className="text-xs text-slate-500 m-0 mt-0.5">
                      Pre-booked HR slot quotas and clinic distribution status
                    </p>
                  </div>
                  {onNavigateToTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateToTab('slots')}
                      className="text-xs font-semibold text-secondary hover:underline cursor-pointer bg-transparent border-0"
                    >
                      Manage Queue →
                    </button>
                  )}
                </div>

                {slotQueue.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">No active slot requests in queue.</div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {slotQueue.slice(0, 6).map((slot: any) => {
                      const allocated = getAllocatedTotal(slot);
                      const assigned = Number(slot.assignedCount ?? slot.totalAssigned ?? 0);
                      const requested = Number(slot.requestedSlots || 0);
                      const needsAlloc = allocated < requested;
                      const pctAllocated = requested > 0 ? Math.min(100, Math.round((allocated / requested) * 100)) : 0;

                      return (
                        <div
                          key={slot.id}
                          onClick={() => onNavigateToTab?.('slots')}
                          className="py-3 first:pt-1 last:pb-1 hover:bg-slate-50 -mx-2 px-2 rounded-lg cursor-pointer transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-primary/10 text-primary shrink-0">
                                {slot.id}
                              </span>
                              <span className="font-bold text-xs text-slate-900 truncate">
                                {slot.title || slot.test?.name || 'Medical Slot Reservation'}
                              </span>
                            </div>
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                needsAlloc
                                  ? 'bg-[#fff1d6] text-[#a15c00]'
                                  : 'bg-[#e2f5e8] text-[#17803d]'
                              }`}
                            >
                              {needsAlloc ? 'Needs Allocation' : 'Allocated'}
                            </span>
                          </div>

                          <div className="flex items-center justify-between text-[11.5px] text-slate-500 mt-1.5">
                            <span>
                              {allocated}/{requested} slots allocated · {assigned}/{requested} personnel assigned
                            </span>
                            <span>Need-by {formatDate(slot.needByDate)}</span>
                          </div>

                          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2">
                            <div
                              className={`h-full transition-all ${needsAlloc ? 'bg-secondary' : 'bg-emerald-600'}`}
                              style={{ width: `${pctAllocated}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Clinic Workload Distribution */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
              <div className="mb-3.5">
                <h2 className="text-base font-bold text-slate-900 m-0">Clinic Workload &amp; Capacity</h2>
                <p className="text-xs text-slate-500 m-0 mt-0.5">
                  Active screening load and allocated slot quotas by medical center
                </p>
              </div>

              {clinicWorkload.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">No clinic dispatch data available.</div>
              ) : (
                <div className="space-y-3">
                  {clinicWorkload.map((c) => {
                    const totalLoad = c.active + c.completed;
                    const completionPct = totalLoad > 0 ? Math.round((c.completed / totalLoad) * 100) : 0;
                    return (
                      <div key={c.id} className="p-3 rounded-xl border border-slate-200/80 bg-slate-50/60">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-primary text-white shrink-0">
                              {c.code}
                            </span>
                            <span className="font-bold text-xs text-slate-900 truncate">{c.name}</span>
                          </div>
                          <span className="text-[11px] font-bold text-primary bg-white border border-slate-200 px-2 py-0.5 rounded-full shrink-0">
                            {c.allocatedSlots} slots
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11.5px] text-slate-600 mt-2">
                          <span>
                            Active: <strong className="text-secondary">{c.active}</strong> · Completed:{' '}
                            <strong className="text-emerald-700">{c.completed}</strong>
                          </span>
                          <span className="text-slate-500 font-semibold">{completionPct}% done</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Section: Incoming Triage Queue (Unassigned Requests) */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <div className="p-4 sm:px-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 m-0">Incoming Triage Queue</h2>
                <p className="text-xs text-slate-500 m-0 mt-0.5">
                  Requests waiting for Central Medical Team clinic assignment
                </p>
              </div>
              {onNavigateToTab && (
                <button
                  type="button"
                  onClick={() => onNavigateToTab('requests')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FFF3EA] hover:bg-secondary text-[#9A4603] hover:text-white font-semibold text-xs transition-colors cursor-pointer"
                >
                  <span>Triage All Requests</span>
                  <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="py-2.5 px-4">Request ID</th>
                    <th className="py-2.5 px-3">Employee</th>
                    <th className="py-2.5 px-3">SAP ID</th>
                    <th className="py-2.5 px-3">Medical Test</th>
                    <th className="py-2.5 px-3">Department</th>
                    <th className="py-2.5 px-3">Need-By Date</th>
                    <th className="py-2.5 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stats.unassignedList.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500 text-xs">
                        All incoming requests have been triaged and assigned to clinics.
                      </td>
                    </tr>
                  ) : (
                    stats.unassignedList.slice(0, 8).map((r: any) => (
                      <tr
                        key={r.id}
                        onClick={() => onNavigateToTab?.('requests')}
                        className="hover:bg-[#FFF3EA]/40 cursor-pointer transition-colors"
                      >
                        <td className="py-2.5 px-4 font-mono font-bold text-primary">{r.id}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{r.employee?.name || 'Employee'}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-700">{r.employee?.employeeNo || '—'}</td>
                        <td className="py-2.5 px-3 text-slate-700">{r.test?.name || 'Medical Test'}</td>
                        <td className="py-2.5 px-3 text-slate-600">{r.department || r.employee?.department || '—'}</td>
                        <td className="py-2.5 px-3 text-slate-600">{formatDate(r.needByDate)}</td>
                        <td className="py-2.5 px-4 text-right">
                          <span className="inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#fff1d6] text-[#a15c00]">
                            Awaiting Clinic
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
