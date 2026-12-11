import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { PackagePlus, Search, MapPin, Trash2, Plus, Truck, CheckCircle2, Clock } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { apiRequest } from '../../lib/api';
import { Delivery } from '../../types';
import { formatKes, NAIROBI_ENVIRONS_SUGGESTIONS, shortArea } from '../../lib/nairobi';

export function BusinessDashboard() {
  const [profile, setProfile] = useState<any>(null);
  const [addresses, setAddresses] = useState<any[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [addrForm, setAddrForm] = useState({ label: '', area: 'Nairobi - Westlands', address: '', contact_name: '' });
  const [showAddr, setShowAddr] = useState(false);

  const load = useCallback(async () => {
    const [p, d] = await Promise.all([
      apiRequest<{ business: any; addresses: any[] }>('/business/profile'),
      apiRequest<{ deliveries: Delivery[] }>('/deliveries'),
    ]);
    setProfile(p.business);
    setAddresses(p.addresses);
    setDeliveries(d.deliveries);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/business/addresses', { method: 'POST', body: addrForm });
    setAddrForm({ label: '', area: 'Nairobi - Westlands', address: '', contact_name: '' });
    setShowAddr(false);
    load();
  };

  const deleteAddress = async (id: number) => {
    await apiRequest(`/business/addresses/${id}`, { method: 'DELETE' });
    load();
  };

  const active = deliveries.filter((d) =>
    ['Awaiting Rider Approval', 'Pending Offer', 'Offer Declined', 'Order Assigned', 'Order Picked', 'In Transit', 'Assigned', 'In transit'].includes(d.status)
  );
  const completed = deliveries.filter((d) => d.status === 'Delivered' || d.status === 'Completed');
  const totalSpend = completed.reduce((s, d) => s + Number(d.rider_earnings || 0), 0);

  return (
    <Layout
      title={profile ? `${profile.name} - Dispatch Portal` : 'Business Portal'}
      subtitle="Request Nairobi deliveries, choose trusted riders or GPS auto-dispatch, and track every parcel live"
    >
      <div className="space-y-6">
        {profile && profile.status !== 'Approved' && (
          <div className="rounded-2xl border border-orange-300 bg-orange-50/80 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-extrabold text-orange-950">Onboarding Workflow Status: {profile.status}</div>
                <p className="text-xs text-orange-900 mt-0.5">
                  {profile.review_notes || 'Coura Onboarding is reviewing your business details and Business Registration Certificate before enabling rider dispatch.'}
                </p>
              </div>
              <StatusBadge value={profile.status} />
            </div>
            <div className="grid grid-cols-4 gap-2 text-[11px] font-bold">
              {['Submitted (Pending)', 'Under Review', 'Documents Verified', 'Approved'].map((st, i) => {
                const rank = profile.status === 'Pending' ? 0 : profile.status === 'Under Review' || profile.status === 'Changes Requested' ? 1 : profile.status === 'Documents Verified' ? 2 : 3;
                return (
                  <div key={st} className={`rounded-lg px-2.5 py-1.5 text-center border ${i <= rank ? 'bg-purple-700 text-white border-purple-700' : 'bg-white text-slate-400 border-slate-200'}`}>
                    {st}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Quick Action Hero - Crisp White-First Cards with Tasteful Purple & Orange */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Link
            to="/business/directory"
            className="rounded-2xl border-2 border-purple-200 bg-white p-5 shadow-sm hover:border-purple-600 transition flex items-center justify-between"
          >
            <div>
              <div className="text-xs font-bold text-purple-700 uppercase tracking-wider">5-Star Verified Fleet</div>
              <div className="mt-1 text-lg font-extrabold text-slate-900">Locate Registered Riders</div>
              <p className="mt-1 text-xs text-slate-600">Compare stars, response speed & Nairobi zones</p>
            </div>
            <div className="rounded-xl bg-purple-100 p-3 text-purple-700"><Search className="h-6 w-6" /></div>
          </Link>

          <Link
            to="/business/request"
            className="rounded-2xl border-2 border-orange-200 bg-white p-5 shadow-sm hover:border-orange-500 transition flex items-center justify-between"
          >
            <div>
              <div className="text-xs font-bold text-orange-600 uppercase tracking-wider">Instant Dispatch</div>
              <div className="mt-1 text-lg font-extrabold text-slate-900">Request a Delivery</div>
              <p className="mt-1 text-xs text-slate-600">Coura GPS match or pick your preferred rider</p>
            </div>
            <div className="rounded-xl bg-orange-500 p-3 text-white shadow-sm"><PackagePlus className="h-6 w-6" /></div>
          </Link>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Delivered Spend</span>
              <CheckCircle2 className="h-4 w-4 text-purple-700" />
            </div>
            <div className="mt-2 text-2xl font-extrabold text-slate-900">{formatKes(totalSpend)}</div>
            <div className="mt-1 text-xs text-slate-500">
              {completed.length} delivered - {active.length} active right now
            </div>
          </div>
        </div>

        {/* Active Deliveries */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Truck className="h-4 w-4 text-blue-600" /> Active Deliveries ({active.length})
            </h2>
            <Link to="/business/deliveries" className="text-xs font-semibold text-emerald-700 hover:underline">View All & Live Map →</Link>
          </div>
          {active.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
              No active deliveries right now. Click <strong>Request a Delivery</strong> to dispatch a Nairobi rider.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {active.map((d) => (
                <div key={d.delivery_id} className="rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900">{d.delivery_id}</span>
                      <StatusBadge value={d.status} />
                      <StatusBadge value={d.allocation_mode} />
                    </div>
                    <div className="text-xs text-slate-700 font-medium">
                      {shortArea(d.pickup_area)} → {shortArea(d.dropoff_area)} ({d.recipient_name})
                    </div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-1">
                      <Clock className="h-3 w-3" /> {d.rider_name ? `Rider: ${d.rider_name} (${d.rider_id})` : 'Waiting for rider acceptance'} • {formatKes(d.rider_earnings)}
                    </div>
                  </div>
                  <Link
                    to="/business/deliveries"
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
                  >
                    Track
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Saved Nairobi Addresses */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <MapPin className="h-4 w-4 text-emerald-600" /> Saved Pickup & Dispatch Addresses ({addresses.length})
              </h2>
              <p className="text-xs text-slate-500">Quick-select these Nairobi locations when submitting delivery requests</p>
            </div>
            <button
              onClick={() => setShowAddr((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" /> Add Location
            </button>
          </div>

          {showAddr && (
            <form onSubmit={addAddress} className="mb-4 rounded-xl bg-slate-50 border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input required placeholder="Label (e.g. Kilimani Warehouse)" value={addrForm.label} onChange={(e) => setAddrForm({ ...addrForm, label: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs" />
              <input
                required
                list="saved-nairobi-environs"
                placeholder="Pickup Area (Nairobi & Environs, e.g. Ruaka, Kilimani, Syokimau)"
                value={addrForm.area}
                onChange={(e) => setAddrForm({ ...addrForm, area: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <datalist id="saved-nairobi-environs">
                {NAIROBI_ENVIRONS_SUGGESTIONS.map((a) => <option key={a} value={a} />)}
              </datalist>
              <input required placeholder="Street / Building / Gate" value={addrForm.address} onChange={(e) => setAddrForm({ ...addrForm, address: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs" />
              <input required placeholder="Site Contact Name" value={addrForm.contact_name} onChange={(e) => setAddrForm({ ...addrForm, contact_name: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs" />
              <div className="sm:col-span-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowAddr(false)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs">Cancel</button>
                <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white">Save Address</button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {addresses.map((a) => (
              <div key={a.id} className="rounded-xl border border-slate-200 p-3.5 flex items-start justify-between">
                <div>
                  <div className="text-xs font-bold text-slate-900">{a.label}</div>
                  <div className="text-xs text-slate-600 mt-0.5">{a.area} - {a.address}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Contact: {a.contact_name}</div>
                </div>
                <button onClick={() => deleteAddress(a.id)} className="text-slate-400 hover:text-rose-600 p-1" title="Remove">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Layout>
  );
}
