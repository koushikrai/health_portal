import React, { useEffect, useState, useMemo } from 'react';
import { api } from '../api/client';

interface FinanceDashboardViewProps {
  onNavigateToTab?: (tab: string) => void;
}

export const FinanceDashboardView: React.FC<FinanceDashboardViewProps> = ({ onNavigateToTab }) => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [clinics, setClinics] = useState<any[]>([]);

  const loadData = async (silent = false) => {
    try {
      if (silent) setRefreshing(true);
      else setLoading(true);

      const [invRes, clinicRes] = await Promise.all([
        api.getInvoices().catch(() => ({ data: { invoices: [] } })),
        api.getClinics().catch(() => ({ data: { clinics: [] } }))
      ]);

      setInvoices(invRes.data?.invoices || []);
      setClinics(clinicRes.data?.clinics || []);
    } catch (e) {
      console.error('Failed to load Finance dashboard:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const formatSar = (val: number) =>
    `SAR ${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const formatDate = (iso?: string) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return iso;
    }
  };

  // Financial KPIs
  const metrics = useMemo(() => {
    const pending = invoices.filter((i) => i.status === 'SUBMITTED');
    const cleared = invoices.filter((i) => i.status === 'CLEARED');
    const rejected = invoices.filter((i) => i.status === 'REJECTED');

    const pendingAmount = pending.reduce((sum, i) => sum + Number(i.totalAmount || 0), 0);
    const clearedAmount = cleared.reduce((sum, i) => sum + Number(i.totalAmount || 0), 0);
    const rejectedAmount = rejected.reduce((sum, i) => sum + Number(i.totalAmount || 0), 0);
    const totalBilled = invoices.reduce((sum, i) => sum + Number(i.totalAmount || 0), 0);
    const totalVat = invoices.reduce((sum, i) => sum + Number(i.vatAmount || 0), 0);

    return {
      pending,
      cleared,
      rejected,
      pendingAmount,
      clearedAmount,
      rejectedAmount,
      totalBilled,
      totalVat
    };
  }, [invoices]);

  // Spend Breakdown by Medical Center
  const vendorSpend = useMemo(() => {
    const map: Record<
      string,
      { id: string; name: string; code: string; total: number; cleared: number; pending: number; count: number }
    > = {};

    clinics.forEach((c: any) => {
      map[c.id] = {
        id: c.id,
        name: c.name,
        code: c.code || 'CLN',
        total: 0,
        cleared: 0,
        pending: 0,
        count: 0
      };
    });

    invoices.forEach((inv: any) => {
      const vId = inv.vendorId || inv.vendor?.id || 'UNKNOWN';
      if (!map[vId]) {
        map[vId] = {
          id: vId,
          name: inv.vendor?.name || 'Medical Center',
          code: inv.vendor?.code || 'CLN',
          total: 0,
          cleared: 0,
          pending: 0,
          count: 0
        };
      }
      const amt = Number(inv.totalAmount || 0);
      map[vId].total += amt;
      map[vId].count += 1;
      if (inv.status === 'CLEARED') map[vId].cleared += amt;
      else if (inv.status === 'SUBMITTED') map[vId].pending += amt;
    });

    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [invoices, clinics]);

  const maxVendorTotal = useMemo(
    () => Math.max(1, ...vendorSpend.map((v) => v.total)),
    [vendorSpend]
  );

  return (
    <div className="p-4 lg:p-6 max-w-7xl mx-auto space-y-5 text-slate-900">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="h-11 w-11 rounded-xl bg-primary text-white flex items-center justify-center shadow-xs shrink-0">
            <span className="material-symbols-outlined text-[24px] text-secondary">account_balance</span>
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-slate-900 m-0 leading-tight">Finance &amp; Billing Overview</h1>
              <span className="text-[10.5px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-primary/10 text-primary">
                3-Way Match &amp; SES Control
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 m-0">
              Monitor clinic invoices, VAT totals, vendor spend exposure, and SAP ERP clearance status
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
            <button
              type="button"
              onClick={() => onNavigateToTab('finance')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-secondary hover:bg-secondary-hover text-white font-semibold text-xs shadow-xs cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]">receipt_long</span>
              <span>Open Invoice Clearance</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 Financial KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div
          onClick={() => onNavigateToTab?.('finance')}
          className="bg-white border border-slate-200 hover:border-secondary rounded-2xl p-4 shadow-2xs cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Pending 3-Way Audit</span>
            <span className="material-symbols-outlined text-[18px] text-amber-600">pending_actions</span>
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-1.5">{formatSar(metrics.pendingAmount)}</div>
          <div className="text-[11.5px] text-slate-500 mt-1">
            {metrics.pending.length} invoice{metrics.pending.length === 1 ? '' : 's'} awaiting review
          </div>
        </div>

        <div
          onClick={() => onNavigateToTab?.('finance')}
          className="bg-white border border-slate-200 hover:border-secondary rounded-2xl p-4 shadow-2xs cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Cleared &amp; SES Issued</span>
            <span className="material-symbols-outlined text-[18px] text-emerald-600">check_circle</span>
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1.5">{formatSar(metrics.clearedAmount)}</div>
          <div className="text-[11.5px] text-slate-500 mt-1">
            {metrics.cleared.length} approved for SAP payment
          </div>
        </div>

        <div
          onClick={() => onNavigateToTab?.('finance')}
          className="bg-white border border-slate-200 hover:border-secondary rounded-2xl p-4 shadow-2xs cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Billed Value</span>
            <span className="material-symbols-outlined text-[18px] text-primary">payments</span>
          </div>
          <div className="text-2xl font-bold text-primary mt-1.5">{formatSar(metrics.totalBilled)}</div>
          <div className="text-[11.5px] text-slate-500 mt-1">
            Includes {formatSar(metrics.totalVat)} (15% VAT)
          </div>
        </div>

        <div
          onClick={() => onNavigateToTab?.('finance')}
          className="bg-white border border-slate-200 hover:border-secondary rounded-2xl p-4 shadow-2xs cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Rejected / Disputed</span>
            <span className="material-symbols-outlined text-[18px] text-red-600">cancel</span>
          </div>
          <div className="text-2xl font-bold text-red-700 mt-1.5">{formatSar(metrics.rejectedAmount)}</div>
          <div className="text-[11.5px] text-slate-500 mt-1">
            {metrics.rejected.length} returned to clinic
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
          Loading financial metrics and clinic invoices...
        </div>
      ) : (
        <>
          {/* 2-Column Section: Action Queue + Vendor Spend Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-4">
            {/* Left: Invoices Awaiting Clearance */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
              <div className="flex items-center justify-between mb-3.5">
                <div>
                  <h2 className="text-base font-bold text-slate-900 m-0">Invoices Awaiting Clearance</h2>
                  <p className="text-xs text-slate-500 m-0 mt-0.5">
                    Submitted clinic billing statements pending 3-way match verification
                  </p>
                </div>
                {onNavigateToTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateToTab('finance')}
                    className="text-xs font-semibold text-secondary hover:underline cursor-pointer bg-transparent border-0"
                  >
                    Audit All →
                  </button>
                )}
              </div>

              {metrics.pending.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
                  <span className="material-symbols-outlined text-[28px] text-emerald-600 block mb-1">task_alt</span>
                  All submitted clinic invoices have been audited and cleared.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {metrics.pending.slice(0, 6).map((inv: any) => (
                    <div
                      key={inv.id}
                      onClick={() => onNavigateToTab?.('finance')}
                      className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3 hover:bg-slate-50 -mx-2 px-2 rounded-lg cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-secondary">{inv.invoiceNo || inv.id}</span>
                          <span className="font-bold text-xs text-slate-900 truncate">
                            {inv.vendor?.name || 'Medical Center'}
                          </span>
                        </div>
                        <div className="text-[11.5px] text-slate-500 mt-0.5">
                          Invoice Date: {formatDate(inv.invoiceDate)} · Ref {inv.id}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono font-bold text-xs text-slate-900">{formatSar(inv.totalAmount)}</div>
                        <span className="inline-flex mt-0.5 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-[#fff1d6] text-[#a15c00]">
                          Pending Audit
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Right: Spend Breakdown by Medical Center */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
              <div className="mb-3.5">
                <h2 className="text-base font-bold text-slate-900 m-0">Spend by Medical Center</h2>
                <p className="text-xs text-slate-500 m-0 mt-0.5">
                  Cumulative billed and cleared amounts across contracted clinics
                </p>
              </div>

              {vendorSpend.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">No billing records yet.</div>
              ) : (
                <div className="space-y-3">
                  {vendorSpend.map((v) => {
                    const barPct = v.total > 0 ? Math.max(6, Math.round((v.total / maxVendorTotal) * 100)) : 0;
                    return (
                      <div key={v.id} className="p-3 rounded-xl border border-slate-200/80 bg-slate-50/60">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-primary text-white shrink-0">
                              {v.code}
                            </span>
                            <span className="font-bold text-xs text-slate-900 truncate">{v.name}</span>
                          </div>
                          <span className="font-mono font-bold text-xs text-slate-900 shrink-0">
                            {formatSar(v.total)}
                          </span>
                        </div>

                        <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden mt-2">
                          <div className="h-full bg-secondary rounded-full" style={{ width: `${barPct}%` }} />
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1.5">
                          <span>
                            {v.count} invoice{v.count === 1 ? '' : 's'}
                          </span>
                          <span>
                            Cleared: <strong className="text-emerald-700">{formatSar(v.cleared)}</strong>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Section: Recent Invoice & SES Ledger */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <div className="p-4 sm:px-5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900 m-0">Recent Invoice &amp; SES Ledger</h2>
                <p className="text-xs text-slate-500 m-0 mt-0.5">Latest processed clinic billing statements</p>
              </div>
              <span className="text-xs font-semibold text-slate-500">{invoices.length} Total</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="py-2.5 px-4">Invoice ID</th>
                    <th className="py-2.5 px-3">Clinic Ref</th>
                    <th className="py-2.5 px-3">Medical Center</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3 text-right">Subtotal</th>
                    <th className="py-2.5 px-3 text-right">15% VAT</th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                    <th className="py-2.5 px-3">SES Ref</th>
                    <th className="py-2.5 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoices.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-500 text-xs">
                        No invoices recorded yet.
                      </td>
                    </tr>
                  ) : (
                    invoices.slice(0, 8).map((inv: any) => (
                      <tr
                        key={inv.id}
                        onClick={() => onNavigateToTab?.('finance')}
                        className="hover:bg-[#FFF3EA]/40 cursor-pointer transition-colors"
                      >
                        <td className="py-2.5 px-4 font-mono font-bold text-primary">{inv.id}</td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-secondary">{inv.invoiceNo}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{inv.vendor?.name || '—'}</td>
                        <td className="py-2.5 px-3 text-slate-600">{formatDate(inv.invoiceDate)}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-700">{formatSar(inv.subtotal)}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-500">{formatSar(inv.vatAmount)}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                          {formatSar(inv.totalAmount)}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-sky-700">
                          {inv.sesReference || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                              inv.status === 'CLEARED'
                                ? 'bg-[#e2f5e8] text-[#17803d]'
                                : inv.status === 'REJECTED'
                                ? 'bg-[#fde4e1] text-[#b42318]'
                                : 'bg-[#fff1d6] text-[#a15c00]'
                            }`}
                          >
                            {inv.status}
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
