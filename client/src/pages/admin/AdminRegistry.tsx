import React, { useEffect, useState, useCallback } from 'react';
import {
  CheckCircle2,
  XCircle,
  ShieldAlert,
  Bike,
  Building2,
  Lock,
  FileSearch,
  Eye,
  Flag,
  X,
  Clock,
  AlertTriangle,
  Power,
  Trash2,
} from 'lucide-react';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { apiRequest } from '../../lib/api';

function formatBytes(b: number): string {
  if (!b) return '0 B';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

export function AdminRegistry() {
  const [tab, setTab] = useState<'businesses' | 'riders'>('businesses');
  const [riders, setRiders] = useState<any[]>([]);
  const [businesses, setBusinesses] = useState<any[]>([]);
  const [canManageRiders, setCanManageRiders] = useState(true);
  const [canDeleteAccounts, setCanDeleteAccounts] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{ type: 'BUSINESS' | 'RIDER'; id: string; name: string } | null>(null);

  // Detailed Onboarding Review Modal state
  const [reviewData, setReviewData] = useState<any>(null);
  const [previewDoc, setPreviewDoc] = useState<any>(null);
  const [docNotes, setDocNotes] = useState<Record<number, string>>({});
  const [decisionNote, setDecisionNote] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);

  const load = useCallback(async () => {
    const data = await apiRequest<{ riders: any[]; businesses: any[]; canManageRiders?: boolean; canDeleteAccounts?: boolean }>('/admin/registry');
    setRiders(data.riders);
    setBusinesses(data.businesses);
    const allowRiders = data.canManageRiders !== false;
    setCanManageRiders(allowRiders);
    setCanDeleteAccounts(Boolean(data.canDeleteAccounts));
    if (!allowRiders) setTab('businesses');
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  const openOnboardingReview = async (entityType: 'BUSINESS' | 'RIDER', entityId: string) => {
    setReviewError(null);
    setDecisionNote('');
    setPreviewDoc(null);
    const data = await apiRequest(`/admin/onboarding/${entityType}/${entityId}`);
    setReviewData(data);
    if (data.documents?.length > 0) {
      setPreviewDoc(data.documents[0]);
    }
  };

  const reviewDocument = async (docId: number, status: 'Verified' | 'Flagged') => {
    setReviewError(null);
    try {
      await apiRequest(`/admin/onboarding/documents/${docId}`, {
        method: 'PATCH',
        body: { verification_status: status, reviewer_note: docNotes[docId] || (status === 'Verified' ? 'Document verified authentic' : 'Please re-upload clearer copy') },
      });
      if (reviewData) {
        const id = reviewData.entityType === 'BUSINESS' ? reviewData.record.business_id : reviewData.record.rider_id;
        const fresh = await apiRequest(`/admin/onboarding/${reviewData.entityType}/${id}`);
        setReviewData(fresh);
        if (previewDoc) {
          const updatedPreview = fresh.documents.find((d: any) => d.id === previewDoc.id);
          if (updatedPreview) setPreviewDoc(updatedPreview);
        }
      }
      load();
    } catch (err: any) {
      setReviewError(err.message);
    }
  };

  const submitDecision = async (action: 'START_REVIEW' | 'REQUEST_CHANGES' | 'APPROVE' | 'REJECT') => {
    if (!reviewData) return;
    setReviewError(null);
    setReviewLoading(true);
    try {
      const id = reviewData.entityType === 'BUSINESS' ? reviewData.record.business_id : reviewData.record.rider_id;
      const name = reviewData.record.name || id;
      const res = await apiRequest<{ status: string }>(`/admin/onboarding/${reviewData.entityType}/${id}/decision`, {
        method: 'POST',
        body: { action, notes: decisionNote },
      });
      setNotice(`${name} (${id}) updated: ${res.status}.`);
      setDecisionNote('');
      if (action === 'APPROVE' || action === 'REJECT' || action === 'REQUEST_CHANGES') {
        // Immediately close the onboarding modal once a final/stage decision is submitted!
        setReviewData(null);
        setPreviewDoc(null);
      } else {
        const fresh = await apiRequest(`/admin/onboarding/${reviewData.entityType}/${id}`);
        setReviewData(fresh);
      }
      await load();
    } catch (err: any) {
      setReviewError(err.message);
    } finally {
      setReviewLoading(false);
    }
  };

  const updateRiderField = async (riderId: string, patch: Record<string, unknown>, msg: string) => {
    setNotice(null);
    await apiRequest(`/admin/riders/${riderId}`, { method: 'PATCH', body: patch });
    setNotice(msg);
    load();
  };

  const updateBusinessField = async (businessId: string, patch: Record<string, unknown>, msg: string) => {
    setNotice(null);
    await apiRequest(`/admin/businesses/${businessId}`, { method: 'PATCH', body: patch });
    setNotice(msg);
    load();
  };

  const toggleAccountActive = async (type: 'BUSINESS' | 'RIDER', id: string, name: string, currentlyActive: boolean) => {
    setNotice(null);
    const endpoint = type === 'BUSINESS' ? `/admin/businesses/${id}/toggle-active` : `/admin/riders/${id}/toggle-active`;
    await apiRequest(endpoint, { method: 'POST', body: { active: !currentlyActive } });
    setNotice(`${name} (${id}) has been ${currentlyActive ? 'disabled (login revoked)' : 're-enabled'}.`);
    load();
  };

  const confirmDeleteAccount = async () => {
    if (!deleteConfirm) return;
    setNotice(null);
    const endpoint =
      deleteConfirm.type === 'BUSINESS'
        ? `/admin/businesses/${deleteConfirm.id}`
        : `/admin/riders/${deleteConfirm.id}`;
    await apiRequest(endpoint, { method: 'DELETE' });
    setNotice(`Permanently deleted ${deleteConfirm.type.toLowerCase()} account: ${deleteConfirm.name} (${deleteConfirm.id}).`);
    setDeleteConfirm(null);
    load();
  };

  const pendingBusinessesCount = businesses.filter((b) => b.status !== 'Approved' && b.status !== 'Rejected').length;
  const pendingRidersCount = riders.filter((r) => r.status !== 'Approved' && r.status !== 'Rejected').length;

  return (
    <Layout
      title={canManageRiders ? 'Onboarding Workflow & Master Registry' : 'Business Onboarding & Verification'}
      subtitle="Full document inspection workflow: review submitted details, verify certificates/licences, request changes, or approve"
    >
      <div className="space-y-5">
        {/* Pipeline Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-white border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Approved Businesses</div>
            <div className="mt-1 text-xl font-extrabold text-slate-900">{businesses.filter((b) => b.status === 'Approved').length}</div>
          </div>
          <div className="rounded-xl bg-orange-50 border border-orange-200 p-4">
            <div className="text-xs text-orange-800 font-semibold">Businesses in Onboarding</div>
            <div className="mt-1 text-xl font-extrabold text-orange-700">{pendingBusinessesCount}</div>
          </div>
          {canManageRiders && (
            <>
              <div className="rounded-xl bg-white border border-slate-200 p-4">
                <div className="text-xs text-slate-500">Approved Riders</div>
                <div className="mt-1 text-xl font-extrabold text-slate-900">{riders.filter((r) => r.status === 'Approved').length}</div>
              </div>
              <div className="rounded-xl bg-purple-50 border border-purple-200 p-4">
                <div className="text-xs text-purple-800 font-semibold">Riders in KYC Queue</div>
                <div className="mt-1 text-xl font-extrabold text-purple-800">{pendingRidersCount}</div>
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 shadow-2xs">
            <button
              onClick={() => setTab('businesses')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
                tab === 'businesses' ? 'bg-purple-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="h-4 w-4" /> Businesses ({businesses.length})
            </button>
            {canManageRiders && (
              <button
                onClick={() => setTab('riders')}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
                  tab === 'riders' ? 'bg-purple-700 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Bike className="h-4 w-4" /> Riders KYC ({riders.length})
              </button>
            )}
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs text-slate-600">
            <Lock className="h-3.5 w-3.5 text-purple-700" /> Mandatory document verification gate enforced before approval
          </div>
        </div>

        {notice && (
          <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-xl border border-emerald-300 bg-emerald-600 px-4 py-3 text-xs font-bold text-white shadow-xl">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
            <button onClick={() => setNotice(null)} className="ml-1 rounded p-0.5 hover:bg-emerald-700" aria-label="Dismiss notification">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* BUSINESSES TABLE */}
        {tab === 'businesses' && (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Business & Sector</th>
                    <th className="px-4 py-3 font-semibold">Legal Reg, KRA PIN & Contact</th>
                    <th className="px-4 py-3 font-semibold">Documents</th>
                    <th className="px-4 py-3 font-semibold">Onboarding Status</th>
                    <th className="px-4 py-3 font-semibold">Rate Override</th>
                    <th className="px-4 py-3 font-semibold text-right">Workflow Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {businesses.map((b) => (
                    <tr key={b.business_id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">
                          {b.name} <span className="font-mono text-slate-400">{b.business_id}</span>
                        </div>
                        <div className="text-[11px] text-purple-700 font-medium">{b.category}</div>
                        <div className="text-slate-500">{b.area} - {b.default_pickup_address}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">{b.contact_person} ({b.phone_private})</div>
                        <div className="font-mono text-[11px] text-slate-500">Reg: {b.business_reg_no} - KRA: {b.kra_pin || 'N/A'}</div>
                        <div className="text-[11px] text-slate-400">{b.email} - Est. {b.estimated_weekly_orders}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          b.verified_docs > 0 && b.verified_docs === b.total_docs
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-purple-50 text-purple-800 border border-purple-200'
                        }`}>
                          {b.verified_docs || 0}/{b.total_docs || 0} Verified
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge value={b.status} />
                        {b.reviewed_by && <div className="text-[10px] text-slate-400 mt-0.5">Reviewer: {b.reviewed_by}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="number"
                          step="1"
                          min="0"
                          max="50"
                          placeholder="Default"
                          defaultValue={b.commission_rate_override !== null ? Math.round(b.commission_rate_override * 100) : ''}
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            const rate = val === '' ? null : Number(val) / 100;
                            if (rate !== b.commission_rate_override) {
                              updateBusinessField(b.business_id, { commissionRateOverride: rate }, `Updated commission override for ${b.name}.`);
                            }
                          }}
                          className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                        />
                        <span className="ml-1 text-slate-400">%</span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => openOnboardingReview('BUSINESS', b.business_id)}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                              b.status !== 'Approved'
                                ? 'bg-orange-500 text-white hover:bg-orange-600'
                                : 'border border-purple-200 bg-purple-50 text-purple-800 hover:bg-purple-100'
                            }`}
                          >
                            <FileSearch className="h-3.5 w-3.5" />
                            {b.status !== 'Approved' ? 'Review & Verify Docs' : 'Inspect Dossier'}
                          </button>
                          {b.status !== 'Rejected' && (
                            <button
                              onClick={() => toggleAccountActive('BUSINESS', b.business_id, b.name, b.user_active !== 0 && b.status !== 'Suspended')}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                                b.user_active === 0 || b.status === 'Suspended'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                              }`}
                              title={b.user_active === 0 || b.status === 'Suspended' ? 'Re-enable account' : 'Disable account'}
                            >
                              <Power className="h-3.5 w-3.5" />
                              {b.user_active === 0 || b.status === 'Suspended' ? 'Enable' : 'Disable'}
                            </button>
                          )}
                          {canDeleteAccounts && (
                            <button
                              onClick={() => setDeleteConfirm({ type: 'BUSINESS', id: b.business_id, name: b.name })}
                              className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
                              title="Permanently delete business account"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* RIDERS KYC TABLE */}
        {tab === 'riders' && canManageRiders && (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Rider & Zone</th>
                    <th className="px-4 py-3 font-semibold">Private KYC (ID / Driving Licence / Bike)</th>
                    <th className="px-4 py-3 font-semibold">KYC Docs</th>
                    <th className="px-4 py-3 font-semibold">Status & Avail.</th>
                    <th className="px-4 py-3 font-semibold">Rate Override</th>
                    <th className="px-4 py-3 font-semibold text-right">Workflow Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {riders.map((r) => (
                    <tr key={r.rider_id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">
                          {r.name} <span className="font-mono text-slate-400">{r.rider_id}</span>
                        </div>
                        <div className="text-slate-500">{r.service_area} - Rating {r.rating ?? 'New'}</div>
                        <div className="text-[11px] text-slate-400">{r.email}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-700">
                        <div>Phone: {r.phone_private}</div>
                        <div>ID: {r.national_id_number} - DL: {r.licence_number} (Exp: {r.licence_expiry})</div>
                        <div className="font-sans text-slate-500">{r.vehicle_type} - <strong>{r.vehicle_plate}</strong></div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          r.verified_docs > 0 && r.verified_docs === r.total_docs
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-purple-50 text-purple-800 border border-purple-200'
                        }`}>
                          {r.verified_docs || 0}/{r.total_docs || 0} Verified
                        </span>
                      </td>
                      <td className="px-4 py-3 space-y-1">
                        <div><StatusBadge value={r.status} /></div>
                        <div><StatusBadge value={r.availability} /></div>
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="number"
                          step="1"
                          min="0"
                          max="50"
                          placeholder="Default"
                          defaultValue={r.commission_rate_override !== null ? Math.round(r.commission_rate_override * 100) : ''}
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            const rate = val === '' ? null : Number(val) / 100;
                            if (rate !== r.commission_rate_override) {
                              updateRiderField(r.rider_id, { commissionRateOverride: rate }, `Updated rate override for ${r.name}.`);
                            }
                          }}
                          className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                        />
                        <span className="ml-1 text-slate-400">%</span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => openOnboardingReview('RIDER', r.rider_id)}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                              r.status !== 'Approved'
                                ? 'bg-orange-500 text-white hover:bg-orange-600'
                                : 'border border-purple-200 bg-purple-50 text-purple-800 hover:bg-purple-100'
                            }`}
                          >
                            <FileSearch className="h-3.5 w-3.5" />
                            {r.status !== 'Approved' ? 'Review & Verify KYC' : 'Inspect KYC'}
                          </button>
                          {r.status !== 'Rejected' && (
                            <button
                              onClick={() => toggleAccountActive('RIDER', r.rider_id, r.name, r.user_active !== 0 && r.status !== 'Suspended')}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                                r.user_active === 0 || r.status === 'Suspended'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                              }`}
                              title={r.user_active === 0 || r.status === 'Suspended' ? 'Re-enable rider account' : 'Disable rider account'}
                            >
                              <Power className="h-3.5 w-3.5" />
                              {r.user_active === 0 || r.status === 'Suspended' ? 'Enable' : 'Disable'}
                            </button>
                          )}
                          {canDeleteAccounts && (
                            <button
                              onClick={() => setDeleteConfirm({ type: 'RIDER', id: r.rider_id, name: r.name })}
                              className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
                              title="Permanently delete rider account"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* FULL ONBOARDING REVIEW & DOCUMENT INSPECTION MODAL */}
      {reviewData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setReviewData(null);
              setPreviewDoc(null);
            }
          }}
        >
          <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 bg-slate-50">
              <div className="flex items-center gap-3">
                <h2 className="text-base font-extrabold text-slate-900">
                  Onboarding Dossier: {reviewData.record.name} ({reviewData.entityType === 'BUSINESS' ? reviewData.record.business_id : reviewData.record.rider_id})
                </h2>
                <StatusBadge value={reviewData.record.status} />
              </div>
              <button onClick={() => setReviewData(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {reviewError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" /> {reviewError}
                </div>
              )}

              {/* Step 1: Full Submitted Application Details */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-purple-800 mb-3">
                  1. Complete Submitted Registration Details
                </h3>
                {reviewData.entityType === 'BUSINESS' ? (
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                    <div><span className="text-slate-500 block">Business Legal Name</span><strong className="text-slate-900">{reviewData.record.name}</strong></div>
                    <div><span className="text-slate-500 block">Sector / Category</span><strong className="text-purple-800">{reviewData.record.category}</strong></div>
                    <div><span className="text-slate-500 block">Registration Cert No.</span><strong className="font-mono text-slate-900">{reviewData.record.business_reg_no}</strong></div>
                    <div><span className="text-slate-500 block">KRA PIN</span><strong className="font-mono text-slate-900">{reviewData.record.kra_pin || 'Not provided'}</strong></div>
                    <div><span className="text-slate-500 block">Contact Person</span><strong className="text-slate-900">{reviewData.record.contact_person}</strong></div>
                    <div><span className="text-slate-500 block">Private Phone & Email</span><strong className="text-slate-900">{reviewData.record.phone_private}</strong><div className="text-[11px] text-slate-500">{reviewData.record.email}</div></div>
                    <div><span className="text-slate-500 block">Nairobi Zone</span><strong className="text-slate-900">{reviewData.record.area}</strong></div>
                    <div className="col-span-2"><span className="text-slate-500 block">Primary Store Pickup Address</span><strong className="text-slate-900">{reviewData.record.default_pickup_address}</strong></div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                    <div><span className="text-slate-500 block">Full Legal Name</span><strong className="text-slate-900">{reviewData.record.name}</strong></div>
                    <div><span className="text-slate-500 block">Kenya National ID</span><strong className="font-mono text-slate-900">{reviewData.record.national_id_number}</strong></div>
                    <div><span className="text-slate-500 block">NTSA Driving Licence</span><strong className="font-mono text-slate-900">{reviewData.record.licence_number}</strong></div>
                    <div><span className="text-slate-500 block">Licence Expiry</span><strong className="text-slate-900">{reviewData.record.licence_expiry}</strong></div>
                    <div><span className="text-slate-500 block">Vehicle & Plate</span><strong className="text-slate-900">{reviewData.record.vehicle_type} - {reviewData.record.vehicle_plate}</strong></div>
                    <div><span className="text-slate-500 block">Operating Zone</span><strong className="text-slate-900">{reviewData.record.service_area}</strong></div>
                    <div><span className="text-slate-500 block">M-Pesa Phone & Email</span><strong className="text-slate-900">{reviewData.record.phone_private}</strong><div className="text-[11px] text-slate-500">{reviewData.record.email}</div></div>
                    <div className="col-span-2"><span className="text-slate-500 block">Next of Kin</span><strong className="text-slate-900">{reviewData.record.next_of_kin_name} ({reviewData.record.next_of_kin_phone})</strong></div>
                  </div>
                )}
              </div>

              {/* Step 2: Uploaded Documents Verification Checklist + Live Viewer */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-6 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-purple-800">
                    2. Submitted Documents Checklist ({reviewData.documents.length})
                  </h3>
                  {reviewData.documents.map((doc: any) => (
                    <div
                      key={doc.id}
                      className={`rounded-xl border p-3.5 space-y-2.5 transition ${
                        previewDoc?.id === doc.id ? 'border-purple-500 bg-purple-50/40' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-extrabold text-slate-900">{doc.doc_type}</div>
                          <div className="text-[11px] text-slate-500">
                            {doc.file_name} - {formatBytes(doc.file_size_bytes)}
                          </div>
                        </div>
                        <StatusBadge value={doc.verification_status} />
                      </div>

                      <input
                        placeholder="Add verification note (optional)..."
                        value={docNotes[doc.id] ?? doc.reviewer_note ?? ''}
                        onChange={(e) => setDocNotes({ ...docNotes, [doc.id]: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(doc)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" /> Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => reviewDocument(doc.id, 'Verified')}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Mark Verified
                        </button>
                        <button
                          type="button"
                          onClick={() => reviewDocument(doc.id, 'Flagged')}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                        >
                          <Flag className="h-3.5 w-3.5" /> Flag Issue
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Live Document Preview Pane */}
                <div className="lg:col-span-6 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-purple-800">Document Inspector</h3>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 min-h-[280px] flex flex-col items-center justify-center">
                    {!previewDoc ? (
                      <div className="text-xs text-slate-400">Select any uploaded document on the left to inspect it.</div>
                    ) : previewDoc.mime_type === 'application/pdf' ? (
                      <iframe src={previewDoc.data_url} title={previewDoc.file_name} className="w-full h-72 rounded-xl border border-slate-200 bg-white" />
                    ) : (
                      <img src={previewDoc.data_url} alt={previewDoc.file_name} className="max-h-72 w-auto rounded-xl border border-slate-200 shadow-sm bg-white" />
                    )}
                    {previewDoc && (
                      <div className="mt-2 text-[11px] text-slate-500">
                        Inspecting: <strong>{previewDoc.doc_type}</strong> ({previewDoc.file_name})
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Step 3: Workflow Decision Bar */}
              <div className="rounded-2xl border border-purple-200 bg-purple-50/50 p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-purple-900">
                  3. Onboarding Workflow Decision (Mandatory Documents Must Be Verified Before Final Approval)
                </h3>
                <textarea
                  rows={2}
                  value={decisionNote}
                  onChange={(e) => setDecisionNote(e.target.value)}
                  placeholder="Enter reviewer comments (required when Requesting Changes or Rejecting; optional when Approving)..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    disabled={reviewLoading}
                    onClick={() => submitDecision('START_REVIEW')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-purple-300 bg-white px-4 py-2 text-xs font-bold text-purple-800 hover:bg-purple-100"
                  >
                    <Clock className="h-3.5 w-3.5" /> Mark Under Review
                  </button>
                  <button
                    disabled={reviewLoading}
                    onClick={() => submitDecision('REQUEST_CHANGES')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-orange-300 bg-orange-50 px-4 py-2 text-xs font-bold text-orange-800 hover:bg-orange-100"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" /> Request Changes / Re-Upload
                  </button>
                  <button
                    disabled={reviewLoading}
                    onClick={() => submitDecision('APPROVE')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-4 w-4" /> Final Approve & Activate
                  </button>
                  <button
                    disabled={reviewLoading}
                    onClick={() => submitDecision('REJECT')}
                    className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Reject Application
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Permanent Account Delete Confirmation Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-rose-700 font-extrabold text-base">
              <AlertTriangle className="h-5 w-5" /> Delete {deleteConfirm.type === 'BUSINESS' ? 'Business' : 'Rider'} Account?
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              You are about to permanently delete <strong>{deleteConfirm.name}</strong> ({deleteConfirm.id}). This removes their login credentials and onboarding dossier immediately. If you only want to pause access temporarily, use <strong>Disable</strong> instead.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={confirmDeleteAccount}
                className="rounded-xl bg-rose-600 px-5 py-2 text-xs font-extrabold text-white hover:bg-rose-700"
              >
                Yes, Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}
