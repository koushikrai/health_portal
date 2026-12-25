import React, { useState } from 'react';
import { SimplifiedClinicPortal } from '../components/clinic/SimplifiedClinicPortal';
import { MedicalDispatchDashboard } from '../components/dashboard/MedicalDispatchDashboard';

interface ClinicPortalViewProps {
  userRole: string;
  vendorId?: string | null;
  onNavigateToTab?: (tab: string) => void;
}

export const ClinicPortalView: React.FC<ClinicPortalViewProps> = ({
  userRole,
  vendorId,
  onNavigateToTab
}) => {
  const [viewMode, setViewMode] = useState<'simplified' | 'advanced'>('simplified');

  if (viewMode === 'advanced') {
    return (
      <div className="relative">
        {/* Return banner for Invoice Clearance */}
        <div className="bg-primary text-white py-2 px-4 flex items-center justify-between text-xs font-semibold shadow-xs sticky top-0 z-30">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[16px] text-secondary">receipt_long</span>
            <span>Invoice Clearance — Clinic Billing &amp; Submission</span>
          </div>
          <button
            type="button"
            onClick={() => setViewMode('simplified')}
            className="bg-secondary hover:bg-secondary-hover text-white px-3 py-1 rounded-md font-bold text-xs flex items-center gap-1 shadow-2xs transition-colors cursor-pointer"
          >
            <span>← Return to Clinic Portal</span>
          </button>
        </div>

        <div className="p-4 lg:p-6 max-w-7xl mx-auto space-y-5">
          <MedicalDispatchDashboard
            userRole={userRole}
            vendorId={vendorId}
            onNavigateToTab={onNavigateToTab}
            invoiceOnly={true}
          />
        </div>
      </div>
    );
  }

  return (
    <SimplifiedClinicPortal
      userRole={userRole}
      vendorId={vendorId}
      onNavigateToTab={onNavigateToTab}
      onSwitchToAdvanced={() => setViewMode('advanced')}
    />
  );
};
