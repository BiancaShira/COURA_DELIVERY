import React, { useEffect, useState } from 'react';
import {
  UserPlus,
  Shield,
  KeyRound,
  Mail,
  Copy,
  CheckCircle2,
  Power,
  Trash2,
  Save,
  RefreshCw,
  X,
} from 'lucide-react';
import { Layout } from '../../components/Layout';
import { apiRequest } from '../../lib/api';
import { StaffPermissions } from '../../types';

interface StaffAccount {
  id: number;
  username: string | null;
  email: string | null;
  role: string;
  fullName: string;
  entityId: string;
  department: string;
  jobTitle: string;
  mustChangePassword: boolean;
  isActive: boolean;
  permissions: StaffPermissions;
}

const PERMISSION_OPTIONS: Array<{ key: keyof StaffPermissions; label: string; group: string }> = [
  { key: 'canViewOverview', label: 'HQ Overview Dashboard', group: 'Core' },
  { key: 'canViewInsights', label: 'Company Insights & Rider Reliability', group: 'Core' },
  { key: 'canViewFinanceSummary', label: 'Finance Overview (Summary Only)', group: 'Finance' },
  { key: 'canViewFinanceDetailed', label: 'Detailed Finance, Ledger, Settlements & Pricing', group: 'Finance' },
  { key: 'canApproveSettlements', label: 'Approve & Mark M-Pesa Settlements Paid', group: 'Finance' },
  { key: 'canManageSocialMedia', label: 'Social Media Department', group: 'Growth' },
  { key: 'canManageMarketingSeo', label: 'SEO & Marketing Campaigns', group: 'Growth' },
  { key: 'canManageResearch', label: 'Market Research & Expansion Briefs', group: 'Growth' },
  { key: 'canOnboardBusinesses', label: 'Business Onboarding & Document Verification', group: 'Operations' },
  { key: 'canManageRiders', label: 'Rider KYC & Fleet Registry', group: 'Operations' },
  { key: 'canManageDispatch', label: 'Live Dispatch & Nairobi Operations Map', group: 'Operations' },
  { key: 'canViewAuditLogs', label: 'System Audit Trail & Support', group: 'Admin' },
  { key: 'canManageTechnical', label: 'Technical & Owner Controls', group: 'Admin' },
];

const DEFAULT_NEW_PERMS: StaffPermissions = {
  canViewOverview: true,
  canViewInsights: true,
  canManageDispatch: false,
  canOnboardBusinesses: false,
  canManageRiders: false,
  canViewFinanceSummary: false,
  canViewFinanceDetailed: false,
  canApproveSettlements: false,
  canManageSocialMedia: false,
  canManageMarketingSeo: false,
  canManageResearch: false,
  canManageTechnical: false,
  canViewAuditLogs: false,
};

function generateTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let out = 'Coura-';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function AdminStaff() {
  const [staff, setStaff] = useState<StaffAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Create Staff form
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    username: '',
    email: '',
    department: 'Operations',
    jobTitle: '',
    temporaryPassword: generateTempPassword(),
    requirePasswordChange: true,
    permissions: { ...DEFAULT_NEW_PERMS },
  });

  // Issued credentials card (copy / email)
  const [issuedCreds, setIssuedCreds] = useState<{
    fullName: string;
    username: string;
    email: string | null;
    temporaryPassword: string;
    emailNotice: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  // Edit Staff modal
  const [editing, setEditing] = useState<StaffAccount | null>(null);
  const [resetPassValue, setResetPassValue] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ staff: StaffAccount[] }>('/admin/staff');
      setStaff(res.staff);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const createStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{
        staff: StaffAccount;
        credentials: { username: string; email: string | null; temporaryPassword: string };
        emailNotice: string;
      }>('/admin/staff', {
        method: 'POST',
        body: {
          fullName: form.fullName,
          username: form.username,
          email: form.email.trim() || undefined,
          department: form.department,
          jobTitle: form.jobTitle,
          temporaryPassword: form.temporaryPassword,
          requirePasswordChange: form.requirePasswordChange,
          permissions: form.permissions,
        },
      });
      setIssuedCreds({
        fullName: res.staff.fullName,
        username: res.credentials.username,
        email: res.credentials.email,
        temporaryPassword: res.credentials.temporaryPassword,
        emailNotice: res.emailNotice,
      });
      setNotice(`Created HQ account for ${res.staff.fullName} (@${res.credentials.username}).`);
      setShowCreate(false);
      setForm({
        fullName: '',
        username: '',
        email: '',
        department: 'Operations',
        jobTitle: '',
        temporaryPassword: generateTempPassword(),
        requirePasswordChange: true,
        permissions: { ...DEFAULT_NEW_PERMS },
      });
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/admin/staff/${editing.id}`, {
        method: 'PATCH',
        body: {
          fullName: editing.fullName,
          username: editing.username || undefined,
          email: editing.email || '',
          department: editing.department,
          jobTitle: editing.jobTitle,
          permissions: editing.permissions,
          resetPassword: resetPassValue.trim() ? resetPassValue.trim() : undefined,
          requirePasswordChange: resetPassValue.trim() ? true : undefined,
        },
      });
      if (resetPassValue.trim()) {
        setIssuedCreds({
          fullName: editing.fullName,
          username: editing.username || editing.email || '',
          email: editing.email,
          temporaryPassword: resetPassValue.trim(),
          emailNotice: 'Password reset complete. The staff member will be prompted to set a new password upon login.',
        });
      }
      setNotice(`Updated permissions and profile for ${editing.fullName}.`);
      setEditing(null);
      setResetPassValue('');
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const toggleActive = async (member: StaffAccount) => {
    setError(null);
    try {
      await apiRequest(`/admin/staff/${member.id}`, {
        method: 'PATCH',
        body: { isActive: !member.isActive },
      });
      setNotice(`${member.fullName} account ${member.isActive ? 'disabled' : 're-enabled'}.`);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const deleteMember = async (member: StaffAccount) => {
    if (!window.confirm(`Permanently delete HQ staff account "${member.fullName}" (@${member.username})?`)) return;
    setError(null);
    try {
      await apiRequest(`/admin/staff/${member.id}`, { method: 'DELETE' });
      setNotice(`Deleted HQ staff account for ${member.fullName}.`);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const copyCredentials = () => {
    if (!issuedCreds) return;
    const loginUrl = `${window.location.origin}/coura-hq`;
    const text = `Coura Deliveries HQ Login Credentials\nName: ${issuedCreds.fullName}\nPortal URL: ${loginUrl}\nUsername: ${issuedCreds.username}${
      issuedCreds.email ? `\nEmail: ${issuedCreds.email}` : ''
    }\nTemporary Password: ${issuedCreds.temporaryPassword}\nNote: You will be asked to change your password upon first login.`;
    navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const buildMailtoLink = () => {
    if (!issuedCreds || !issuedCreds.email) return '#';
    const loginUrl = `${window.location.origin}/coura-hq`;
    const subject = encodeURIComponent('Your Coura Deliveries HQ Login Credentials');
    const body = encodeURIComponent(
      `Hello ${issuedCreds.fullName},\n\nYour Coura Deliveries HQ account is ready.\n\nHQ Login URL: ${loginUrl}\nUsername: ${issuedCreds.username}\nEmail: ${issuedCreds.email}\nTemporary Password: ${issuedCreds.temporaryPassword}\n\nPlease log in and change your password immediately when prompted.\n\n- Coura Deliveries Administration`
    );
    return `mailto:${issuedCreds.email}?subject=${subject}&body=${body}`;
  };

  return (
    <Layout
      title="Staff Accounts & Department Access Control"
      subtitle="Create HQ usernames & passwords, choose exact departments each employee can view, send credentials, and manage access"
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            Staff log in privately at <code className="rounded bg-purple-50 px-1.5 py-0.5 font-mono text-purple-800">/coura-hq</code> using their username or email. New or reset accounts must change their password upon first login.
          </div>
          <button
            onClick={() => {
              setShowCreate((v) => !v);
              setError(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-purple-700 to-orange-500 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:opacity-95"
          >
            <UserPlus className="h-4 w-4" /> {showCreate ? 'Close New Staff Form' : 'Create HQ Staff Account'}
          </button>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" /> {notice}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}

        {/* Newly Issued Credentials & Optional Email Dispatch Card */}
        {issuedCreds && (
          <div className="rounded-2xl border-2 border-orange-300 bg-orange-50/70 p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-orange-600" /> Login Credentials Ready for {issuedCreds.fullName}
                </div>
                <p className="text-xs text-slate-600 mt-0.5">{issuedCreds.emailNotice}</p>
              </div>
              <button onClick={() => setIssuedCreds(null)} className="rounded-lg p-1 text-slate-500 hover:bg-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 rounded-xl bg-white border border-orange-200 p-3.5 text-xs">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">HQ Portal URL</div>
                <div className="font-mono font-bold text-purple-800 mt-0.5">{window.location.origin}/coura-hq</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Username</div>
                <div className="font-mono font-bold text-slate-900 mt-0.5">{issuedCreds.username}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Email (Optional)</div>
                <div className="font-semibold text-slate-700 mt-0.5">{issuedCreds.email || 'Not set (username login)'}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Temporary Password</div>
                <div className="font-mono font-extrabold text-orange-700 mt-0.5">{issuedCreds.temporaryPassword}</div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={copyCredentials}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                <Copy className="h-3.5 w-3.5" /> {copied ? 'Copied!' : 'Copy Login Details'}
              </button>
              {issuedCreds.email && (
                <a
                  href={buildMailtoLink()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white hover:bg-purple-800"
                >
                  <Mail className="h-3.5 w-3.5" /> Send Credentials via Email ({issuedCreds.email})
                </a>
              )}
            </div>
          </div>
        )}

        {/* Create New Staff Form */}
        {showCreate && (
          <form onSubmit={createStaff} className="rounded-2xl border border-purple-200 bg-white p-6 shadow-sm space-y-5">
            <h2 className="text-sm font-extrabold text-slate-900">Create New Coura HQ Staff Account</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Full Name *</label>
                <input
                  required
                  placeholder="e.g. Faith Njeri"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Login Username *</label>
                <input
                  required
                  placeholder="e.g. faith.sales"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Work Email (Optional for now)</label>
                <input
                  type="email"
                  placeholder="Optional - leave blank for username login"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Department *</label>
                <input
                  required
                  placeholder="e.g. Finance, Social Media, Onboarding"
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Job Title *</label>
                <input
                  required
                  placeholder="e.g. Sales & Onboarding Coordinator"
                  value={form.jobTitle}
                  onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Temporary Password *</label>
                <div className="flex gap-1.5">
                  <input
                    required
                    minLength={6}
                    value={form.temporaryPassword}
                    onChange={(e) => setForm({ ...form, temporaryPassword: e.target.value })}
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, temporaryPassword: generateTempPassword() })}
                    className="rounded-xl border border-slate-300 px-2.5 text-slate-600 hover:bg-slate-50"
                    title="Generate random password"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="text-xs font-extrabold text-slate-900">
                Select Departments & System Sections This Staff Member Can View:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {PERMISSION_OPTIONS.map((opt) => (
                  <label
                    key={opt.key}
                    className={`flex items-center gap-2 rounded-xl border p-2.5 text-xs cursor-pointer transition ${
                      form.permissions[opt.key]
                        ? 'border-purple-400 bg-purple-50/70 text-purple-950 font-semibold'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(form.permissions[opt.key])}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          permissions: { ...form.permissions, [opt.key]: e.target.checked },
                        })
                      }
                      className="accent-purple-700 rounded"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.requirePasswordChange}
                  onChange={(e) => setForm({ ...form, requirePasswordChange: e.target.checked })}
                  className="accent-orange-500"
                />
                Require password change immediately on first login
              </label>
              <button
                type="submit"
                className="rounded-xl bg-purple-700 px-6 py-2.5 text-xs font-extrabold text-white hover:bg-purple-800"
              >
                Create Staff Account & Generate Credentials
              </button>
            </div>
          </form>
        )}

        {/* Staff Directory Table */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Staff Member & Role</th>
                  <th className="px-4 py-3 font-semibold">Username / Email</th>
                  <th className="px-4 py-3 font-semibold">Allowed Departments</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Manage Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      Loading HQ staff roster...
                    </td>
                  </tr>
                ) : (
                  staff.map((m) => {
                    const enabledLabels = PERMISSION_OPTIONS.filter((p) => m.permissions?.[p.key]).map((p) => p.label);
                    return (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">
                            {m.fullName} <span className="font-mono text-slate-400">{m.entityId}</span>
                          </div>
                          <div className="text-[11px] text-purple-700 font-semibold">{m.department}</div>
                          <div className="text-[11px] text-slate-500">{m.jobTitle}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-mono font-bold text-slate-800">@{m.username || '-'}</div>
                          <div className="text-[11px] text-slate-500">{m.email || 'No email (username login)'}</div>
                          {m.mustChangePassword && (
                            <span className="mt-1 inline-block rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              Must Change Password on Login
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 max-w-xs">
                          <div className="flex flex-wrap gap-1">
                            {m.role === 'ADMIN' ? (
                              <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[10px] font-bold text-purple-900">
                                Full Super Admin (All Departments)
                              </span>
                            ) : (
                              enabledLabels.slice(0, 5).map((lbl) => (
                                <span
                                  key={lbl}
                                  className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-700"
                                >
                                  {lbl}
                                </span>
                              ))
                            )}
                            {m.role !== 'ADMIN' && enabledLabels.length > 5 && (
                              <span className="rounded-full bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] font-bold text-orange-700">
                                +{enabledLabels.length - 5} more
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              m.isActive
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            {m.isActive ? 'Active' : 'Disabled'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => {
                                setEditing({ ...m, permissions: { ...m.permissions } });
                                setResetPassValue('');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-2.5 py-1.5 text-[11px] font-bold text-purple-800 hover:bg-purple-100"
                            >
                              <Shield className="h-3.5 w-3.5" /> Access & Password
                            </button>
                            {m.role !== 'ADMIN' && (
                              <>
                                <button
                                  onClick={() => toggleActive(m)}
                                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-amber-50 hover:text-amber-700"
                                  title={m.isActive ? 'Disable account' : 'Re-enable account'}
                                >
                                  <Power className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  onClick={() => deleteMember(m)}
                                  className="rounded-lg border border-slate-200 p-1.5 text-rose-500 hover:bg-rose-50"
                                  title="Delete staff account"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Edit Permissions & Reset Password Modal */}
        {editing && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto"
            onClick={(e) => {
              if (e.target === e.currentTarget) setEditing(null);
            }}
          >
            <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl space-y-5 my-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Manage Access & Password - {editing.fullName}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Username: @{editing.username || '-'} | Role: {editing.role}
                  </p>
                </div>
                <button onClick={() => setEditing(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Username</label>
                  <input
                    value={editing.username || ''}
                    onChange={(e) => setEditing({ ...editing, username: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Email (Optional)</label>
                  <input
                    type="email"
                    value={editing.email || ''}
                    onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Department</label>
                  <input
                    value={editing.department}
                    onChange={(e) => setEditing({ ...editing, department: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Reset Temporary Password (Optional)</label>
                  <div className="flex gap-1.5">
                    <input
                      placeholder="Leave blank to keep current password"
                      value={resetPassValue}
                      onChange={(e) => setResetPassValue(e.target.value)}
                      className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setResetPassValue(generateTempPassword())}
                      className="rounded-xl border border-slate-300 px-2.5 text-slate-600 hover:bg-slate-50"
                      title="Generate temp password"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {editing.role !== 'ADMIN' && (
                <div className="space-y-2">
                  <div className="text-xs font-extrabold text-slate-900">Allowed Departments & Views:</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                    {PERMISSION_OPTIONS.map((opt) => (
                      <label
                        key={opt.key}
                        className={`flex items-center gap-2 rounded-xl border p-2.5 text-xs cursor-pointer ${
                          editing.permissions[opt.key]
                            ? 'border-purple-400 bg-purple-50 text-purple-950 font-semibold'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(editing.permissions[opt.key])}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              permissions: { ...editing.permissions, [opt.key]: e.target.checked },
                            })
                          }
                          className="accent-purple-700"
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  onClick={() => setEditing(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={saveEdit}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-purple-700 px-5 py-2 text-xs font-extrabold text-white hover:bg-purple-800"
                >
                  <Save className="h-3.5 w-3.5" /> Save Changes
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
