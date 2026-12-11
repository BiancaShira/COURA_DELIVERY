import React, { useEffect, useState, useCallback } from 'react';
import { Megaphone, Plus, Search, Compass } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { apiRequest } from '../../lib/api';
import { formatKes } from '../../lib/nairobi';

export function AdminMarketingSeo() {
  const [items, setItems] = useState<any[]>([]);
  const [filter, setFilter] = useState('ALL');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    item_type: 'SEO Keyword',
    title: '',
    channel_or_zone: 'Google Search KE',
    status: 'Active',
    metric_label: 'Search Rank',
    metric_value: '#5',
    budget_kes: 10000,
    notes: '',
  });

  const load = useCallback(async () => {
    const res = await apiRequest('/admin/marketing-seo');
    setItems(res.items);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addItem = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/admin/marketing-seo', {
      method: 'POST',
      body: { ...form, budget_kes: Number(form.budget_kes) },
    });
    setForm({ item_type: 'SEO Keyword', title: '', channel_or_zone: 'Google Search KE', status: 'Active', metric_label: 'Search Rank', metric_value: '#5', budget_kes: 10000, notes: '' });
    setShowAdd(false);
    load();
  };

  const shown = filter === 'ALL' ? items : items.filter((i) => i.item_type === filter);

  return (
    <Layout
      title="SEO, Marketing & Market Research"
      subtitle="Nairobi SEO keywords, acquisition campaigns, market research & expansion briefs (Branham, Patricia & Bianca)"
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {['ALL', 'SEO Keyword', 'Marketing Campaign', 'Market Research', 'Expansion Brief'].map((t) => (
              <button
                key={t}
                onClick={() => setFilter(t)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold border transition ${
                  filter === t ? 'bg-purple-700 text-white border-purple-700' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {t === 'ALL' ? 'All Initiatives' : t}
              </button>
            ))}
          </div>
          <button
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white hover:bg-orange-600"
          >
            <Plus className="h-4 w-4" /> Add Initiative
          </button>
        </div>

        {showAdd && (
          <form onSubmit={addItem} className="rounded-2xl bg-white border border-purple-200 p-5 shadow-sm grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select value={form.item_type} onChange={(e) => setForm({ ...form, item_type: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-xs">
              <option value="SEO Keyword">SEO Keyword</option>
              <option value="Marketing Campaign">Marketing Campaign</option>
              <option value="Market Research">Market Research</option>
              <option value="Expansion Brief">Expansion Brief</option>
            </select>
            <input required placeholder="Title / Target Keyword" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
            <input required placeholder="Channel or Nairobi Zone" value={form.channel_or_zone} onChange={(e) => setForm({ ...form, channel_or_zone: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
            <input type="number" placeholder="Budget (KES)" value={form.budget_kes} onChange={(e) => setForm({ ...form, budget_kes: Number(e.target.value) })} className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
            <input required placeholder="KPI Label (e.g. Search Rank)" value={form.metric_label} onChange={(e) => setForm({ ...form, metric_label: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
            <input required placeholder="KPI Value (e.g. #3 / 2,400 mo)" value={form.metric_value} onChange={(e) => setForm({ ...form, metric_value: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
            <textarea rows={2} placeholder="Strategy notes / research findings..." value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs" />
            <div className="sm:col-span-2 flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className="rounded-xl border border-slate-300 px-4 py-2 text-xs">Cancel</button>
              <button type="submit" className="rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white hover:bg-purple-800">Save</button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {shown.map((item) => (
            <div key={item.id} className="rounded-2xl bg-white border border-slate-200 p-5 shadow-2xs space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 border border-purple-200 px-2.5 py-0.5 text-[10px] font-bold text-purple-800">
                    {item.item_type === 'SEO Keyword' ? <Search className="h-3 w-3" /> : item.item_type === 'Market Research' ? <Compass className="h-3 w-3" /> : <Megaphone className="h-3 w-3" />}
                    {item.item_type}
                  </span>
                  <h3 className="mt-1.5 text-sm font-extrabold text-slate-900">{item.title}</h3>
                  <div className="text-[11px] text-slate-500">{item.channel_or_zone} - Owner: {item.owner_name}</div>
                </div>
                <StatusBadge value={item.status} />
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 border border-slate-100 p-3 text-xs">
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">{item.metric_label}</div>
                  <div className="font-extrabold text-purple-800 mt-0.5">{item.metric_value}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">Budget</div>
                  <div className="font-extrabold text-orange-600 mt-0.5">{formatKes(item.budget_kes)}</div>
                </div>
              </div>

              {item.notes && <p className="text-xs text-slate-600 leading-relaxed">{item.notes}</p>}
              {item.status !== 'Completed' && (
                <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                  {item.status === 'Planned' && (
                    <button
                      onClick={async () => {
                        await apiRequest(`/admin/marketing-seo/${item.id}`, { method: 'PATCH', body: { status: 'Active' } });
                        load();
                      }}
                      className="rounded-lg bg-purple-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-purple-800"
                    >
                      Launch Active
                    </button>
                  )}
                  <button
                    onClick={async () => {
                      await apiRequest(`/admin/marketing-seo/${item.id}`, { method: 'PATCH', body: { status: 'Completed' } });
                      load();
                    }}
                    className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                  >
                    Mark Completed
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </Layout>
  );
}
