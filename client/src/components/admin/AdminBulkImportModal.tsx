import React, { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import { api } from '../../api/client';

interface AdminBulkImportModalProps {
  mode: 'users' | 'clinics';
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

const VALID_ROLES = new Set(['ADMIN', 'HR', 'REQUESTER', 'CENTRAL', 'CLINIC', 'FINANCE']);

export const AdminBulkImportModal: React.FC<AdminBulkImportModalProps> = ({
  mode,
  isOpen,
  onClose,
  onSuccess
}) => {
  const [rows, setRows] = useState<any[]>([]);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const isUsers = mode === 'users';

  const handleReset = () => {
    setRows([]);
    setFileName('');
    setError('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleClose = () => {
    handleReset();
    onClose();
  };

  const handleDownloadTemplate = () => {
    if (isUsers) {
      const sample = [
        {
          Email: 'sara.hr@expertise.com.sa',
          'Full Name': 'Sara Al-Harbi',
          Role: 'HR',
          Password: 'ChangeMe@2026',
          'Clinic Code': '',
          Status: 'Active'
        },
        {
          Email: 'clinic.desk@expertise.com.sa',
          'Full Name': 'Clinic Desk Coordinator',
          Role: 'CLINIC',
          Password: 'ChangeMe@2026',
          'Clinic Code': 'BAK',
          Status: 'Active'
        }
      ];
      const ws = XLSX.utils.json_to_sheet(sample);
      ws['!cols'] = [{ wch: 30 }, { wch: 24 }, { wch: 14 }, { wch: 18 }, { wch: 14 }, { wch: 12 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Users IAM');
      XLSX.writeFile(wb, 'user_iam_roles_template.xlsx');
    } else {
      const sample = [
        {
          'Clinic Code': 'ALSH',
          'Clinic Name': 'Al-Shifa Medical Polyclinic',
          'SAP Vendor No': '1009821',
          'CR Number': '2055012345',
          'VAT Number': '300512345600003',
          Tier: 'Tier 1 Primary',
          'Saudization %': 42.5,
          'Contract No': '4620009821',
          'Payment Terms (Days)': 30,
          'Invoicing Type': 'Ariba portal',
          Notes: 'Jubail Industrial Area'
        },
        {
          'Clinic Code': 'YNMC',
          'Clinic Name': 'Yanbu National Medical Center',
          'SAP Vendor No': '1009844',
          'CR Number': '4700019988',
          'VAT Number': '300698765400003',
          Tier: 'Tier 2 Subcontractor',
          'Saudization %': 38.0,
          'Contract No': '4620009844',
          'Payment Terms (Days)': 45,
          'Invoicing Type': 'SAP SES Direct',
          Notes: 'Yanbu Industrial City'
        }
      ];
      const ws = XLSX.utils.json_to_sheet(sample);
      ws['!cols'] = [
        { wch: 14 }, { wch: 30 }, { wch: 16 }, { wch: 16 }, { wch: 20 },
        { wch: 20 }, { wch: 14 }, { wch: 16 }, { wch: 20 }, { wch: 18 }, { wch: 26 }
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Clinics & Contracts');
      XLSX.writeFile(wb, 'clinics_contracts_template.xlsx');
    }
  };

  const normalizeKey = (obj: any, candidates: string[]) => {
    const keys = Object.keys(obj);
    for (const cand of candidates) {
      const target = cand.toLowerCase().replace(/[^a-z0-9]/g, '');
      const found = keys.find((k) => k.toLowerCase().replace(/[^a-z0-9]/g, '') === target);
      if (found && obj[found] !== undefined && obj[found] !== null && String(obj[found]).trim() !== '') {
        return String(obj[found]).trim();
      }
    }
    return '';
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = evt.target?.result;
        const wb = XLSX.read(data, { type: 'binary' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rawJson: any[] = XLSX.utils.sheet_to_json(sheet, { defval: '' });

        if (!rawJson.length) {
          setError('The uploaded file has no data rows.');
          setRows([]);
          return;
        }

        if (isUsers) {
          const mapped = rawJson.map((r) => {
            const email = normalizeKey(r, ['Email', 'Email Address', 'Username', 'Login']).toLowerCase();
            const name = normalizeKey(r, ['Full Name', 'Name', 'User Name']);
            const role = (normalizeKey(r, ['Role', 'Access Role']) || 'HR').toUpperCase();
            const password = normalizeKey(r, ['Password', 'Initial Password']);
            const clinicCode = normalizeKey(r, ['Clinic Code', 'Clinic', 'Vendor Code', 'Vendor ID']).toUpperCase();
            const status = normalizeKey(r, ['Status']) || 'Active';
            const isValid = Boolean(email && email.includes('@') && name && VALID_ROLES.has(role));
            return { email, name, role, password, clinicCode, status, isValid };
          });
          setRows(mapped);
        } else {
          const mapped = rawJson.map((r) => {
            const code = normalizeKey(r, ['Clinic Code', 'Code', 'Short Code']).toUpperCase();
            const name = normalizeKey(r, ['Clinic Name', 'Name', 'Provider Name', 'Vendor Name']);
            const sapVendorNo = normalizeKey(r, ['SAP Vendor No', 'SAP Vendor', 'Vendor No']);
            const crNumber = normalizeKey(r, ['CR Number', 'CR', 'CR No']);
            const vatNumber = normalizeKey(r, ['VAT Number', 'VAT', 'ZATCA VAT']);
            const tier = normalizeKey(r, ['Tier', 'Classification']) || 'Tier 1 Primary';
            const saudization = normalizeKey(r, ['Saudization %', 'Saudization']) || '40';
            const contractNo = normalizeKey(r, ['Contract No', 'Contract Number', 'SAP Contract']);
            const paymentTerms = normalizeKey(r, ['Payment Terms (Days)', 'Payment Terms', 'Terms']) || '30';
            const invoicingType = normalizeKey(r, ['Invoicing Type', 'Billing Type']) || 'Ariba portal';
            const notes = normalizeKey(r, ['Notes', 'City', 'Location', 'Remarks']);
            const isValid = Boolean(code.length >= 2 && name.length >= 2);
            return {
              code,
              name,
              sapVendorNo,
              crNumber,
              vatNumber,
              tier,
              saudization,
              contractNo,
              paymentTerms,
              invoicingType,
              notes,
              isValid
            };
          });
          setRows(mapped);
        }
      } catch {
        setError('Could not parse file. Please upload a valid .xlsx, .xls, or .csv file.');
        setRows([]);
      }
    };
    reader.readAsBinaryString(file);
  };

  const validCount = rows.filter((r) => r.isValid).length;
  const invalidCount = rows.length - validCount;

  const handleImport = async () => {
    if (validCount === 0) {
      setError(
        isUsers
          ? 'No valid user rows found. Each row needs a valid Email, Full Name, and valid Role.'
          : 'No valid clinic rows found. Each row needs at least Clinic Code and Clinic Name.'
      );
      return;
    }

    setImporting(true);
    setError('');
    try {
      const res = isUsers
        ? await api.admin.bulkImportUsers(rows)
        : await api.admin.bulkImportClinics(rows);
      onSuccess(res.data?.message || `Imported ${validCount} records successfully.`);
      handleClose();
    } catch (e: any) {
      setError(e.response?.data?.error || 'Bulk import failed.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-secondary text-[22px]">upload_file</span>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {isUsers ? 'Bulk Excel / CSV Import — User IAM & Roles' : 'Bulk Excel / CSV Import — Clinics & Contracts'}
              </h3>
              <p className="text-xs text-slate-500">
                {isUsers
                  ? 'Existing emails are updated; new emails are created with bcrypt-hashed passwords.'
                  : 'Existing clinic codes are updated; new clinics and SAP contracts are created automatically.'}
              </p>
            </div>
          </div>
          <button type="button" onClick={handleClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              {error}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300">
            <div>
              <p className="text-xs font-bold text-slate-800">Step 1: Download template &amp; upload Excel (.xlsx, .xls) or CSV</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isUsers ? (
                  <>
                    Columns: <strong className="text-slate-700">Email</strong>, <strong className="text-slate-700">Full Name</strong>, <strong className="text-slate-700">Role</strong>, <strong className="text-slate-700">Password (min 8 chars)</strong>, Clinic Code (for CLINIC role), Status.
                  </>
                ) : (
                  <>
                    Columns: <strong className="text-slate-700">Clinic Code</strong>, <strong className="text-slate-700">Clinic Name</strong>, SAP Vendor No, CR Number, VAT Number, Tier, Saudization %, Contract No, Payment Terms, Invoicing Type, Notes.
                  </>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px]">download</span>
                Template (.xlsx)
              </button>
              <label className="px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary/90 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer">
                <span className="material-symbols-outlined text-[15px]">folder_open</span>
                Choose File
                <input
                  ref={fileRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {fileName && (
            <div className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-blue-800">
              <span className="font-semibold">File loaded: {fileName}</span>
              <span>
                <strong className="text-emerald-700">{validCount} valid</strong>
                {invalidCount > 0 && <strong className="text-red-600 ml-2">{invalidCount} invalid</strong>}
              </span>
            </div>
          )}

          {rows.length > 0 && (
            <div className="border border-slate-200 rounded-xl overflow-hidden max-h-72 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-[10px] uppercase font-bold text-slate-500">
                  {isUsers ? (
                    <tr>
                      <th className="py-2 px-3">#</th>
                      <th className="py-2 px-3">Email</th>
                      <th className="py-2 px-3">Full Name</th>
                      <th className="py-2 px-3">Role</th>
                      <th className="py-2 px-3">Clinic Code</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  ) : (
                    <tr>
                      <th className="py-2 px-3">#</th>
                      <th className="py-2 px-3">Code</th>
                      <th className="py-2 px-3">Clinic Name</th>
                      <th className="py-2 px-3">SAP Vendor</th>
                      <th className="py-2 px-3">Tier</th>
                      <th className="py-2 px-3">Contract No</th>
                    </tr>
                  )}
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.slice(0, 100).map((row, idx) => (
                    <tr key={idx} className={row.isValid ? '' : 'bg-red-50/70'}>
                      <td className="py-2 px-3 text-slate-400">{idx + 1}</td>
                      {isUsers ? (
                        <>
                          <td className="py-2 px-3 font-mono text-primary font-semibold">
                            {row.email || <span className="text-red-600">Missing</span>}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-800">
                            {row.name || <span className="text-red-600">Missing</span>}
                          </td>
                          <td className="py-2 px-3 font-bold text-slate-700">{row.role}</td>
                          <td className="py-2 px-3 font-mono text-slate-600">{row.clinicCode || '—'}</td>
                          <td className="py-2 px-3 text-slate-600">{row.status}</td>
                        </>
                      ) : (
                        <>
                          <td className="py-2 px-3 font-mono font-bold text-primary">
                            {row.code || <span className="text-red-600">Missing</span>}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-800">
                            {row.name || <span className="text-red-600">Missing</span>}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-600">{row.sapVendorNo || '—'}</td>
                          <td className="py-2 px-3 text-slate-600">{row.tier}</td>
                          <td className="py-2 px-3 font-mono text-slate-700">{row.contractNo || '—'}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-2.5 bg-slate-50">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleImport}
            disabled={importing || validCount === 0}
            className="px-5 py-2 rounded-xl bg-secondary hover:bg-secondary-hover text-white text-xs font-semibold shadow-xs cursor-pointer disabled:opacity-50"
          >
            {importing
              ? 'Importing...'
              : `Import ${validCount} ${isUsers ? 'Users' : 'Clinics'}`}
          </button>
        </div>
      </div>
    </div>
  );
};
