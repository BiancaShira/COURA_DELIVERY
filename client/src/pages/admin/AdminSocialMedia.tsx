import React, { useEffect, useState, useCallback } from 'react';
import { Share2, Plus, Eye, Heart, MousePointerClick } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { apiRequest } from '../../lib/api';

export function AdminSocialMedia() {
  const [posts, setPosts] = useState<any[]>([]);
  const [totals, setTotals] = useState<any>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    platform: 'Instagram',
    campaign_name: '',
    caption: '',
    status: 'Scheduled',
    scheduled_date: new Date().toISOString().slice(0, 10),
    reach: 0,
    engagements: 0,
    clicks: 0,
  });

  const load = useCallback(async () => {
    const res = await apiRequest('/admin/social-media');
    setPosts(res.posts);
    setTotals(res.totals);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const createPost = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/admin/social-media', {
      method: 'POST',
      body: { ...form, reach: Number(form.reach), engagements: Number(form.engagements), clicks: Number(form.clicks) },
    });
    setForm({ platform: 'Instagram', campaign_name: '', caption: '', status: 'Scheduled', scheduled_date: new Date().toISOString().slice(0, 10), reach: 0, engagements: 0, clicks: 0 });
    setShowAdd(false);
    load();
  };

  return (
    <Layout
      title="Social Media Department"
      subtitle="Manage @couradeliveries Instagram, TikTok, LinkedIn & campaign engagement (Patricia & Bianca)"
    >
      <div className="space-y-6">
        {totals && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Total Posts / Campaigns</div>
              <div className="mt-1 text-2xl font-extrabold text-slate-900">{totals.totalPosts}</div>
            </div>
            <div className="rounded-2xl bg-white border border-purple-200 p-4">
              <div className="text-xs text-purple-700 flex items-center gap-1"><Eye className="h-3.5 w-3.5" /> Total Reach</div>
              <div className="mt-1 text-2xl font-extrabold text-purple-800">{Number(totals.totalReach).toLocaleString()}</div>
            </div>
            <div className="rounded-2xl bg-white border border-orange-200 p-4">
              <div className="text-xs text-orange-700 flex items-center gap-1"><Heart className="h-3.5 w-3.5" /> Engagements</div>
              <div className="mt-1 text-2xl font-extrabold text-orange-600">{Number(totals.totalEngagements).toLocaleString()}</div>
            </div>
            <div className="rounded-2xl bg-white border border-slate-200 p-4">
              <div className="text-xs text-slate-500 flex items-center gap-1"><MousePointerClick className="h-3.5 w-3.5" /> Website / Bio Clicks</div>
              <div className="mt-1 text-2xl font-extrabold text-slate-900">{Number(totals.totalClicks).toLocaleString()}</div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <Share2 className="h-4 w-4 text-orange-500" /> Coura Social Content Calendar & Performance
          </h2>
          <button
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white hover:bg-orange-600"
          >
            <Plus className="h-4 w-4" /> New Social Post
          </button>
        </div>

        {showAdd && (
          <form onSubmit={createPost} className="rounded-2xl bg-white border border-purple-200 p-5 shadow-sm grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-xs">
              <option value="Instagram">Instagram (@couradeliveries)</option>
              <option value="TikTok">TikTok</option>
              <option value="LinkedIn">LinkedIn</option>
              <option value="X / Twitter">X / Twitter</option>
              <option value="Facebook">Facebook</option>
            </select>
            <input required placeholder="Campaign Title" value={form.campaign_name} onChange={(e) => setForm({ ...form, campaign_name: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
            <textarea required rows={2} placeholder="Post caption / creative note..." value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs" />
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-xs">
              <option value="Draft">Draft</option>
              <option value="Scheduled">Scheduled</option>
              <option value="Published">Published</option>
            </select>
            <input type="date" required value={form.scheduled_date} onChange={(e) => setForm({ ...form, scheduled_date: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
            <div className="sm:col-span-2 flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className="rounded-xl border border-slate-300 px-4 py-2 text-xs">Cancel</button>
              <button type="submit" className="rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white hover:bg-purple-800">Save Post</button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {posts.map((p) => (
            <div key={p.id} className="rounded-2xl bg-white border border-slate-200 p-5 shadow-2xs space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="rounded-full bg-purple-50 border border-purple-200 px-2.5 py-0.5 text-[10px] font-bold text-purple-800">
                    {p.platform}
                  </span>
                  <h3 className="mt-1.5 text-sm font-extrabold text-slate-900">{p.campaign_name}</h3>
                </div>
                <StatusBadge value={p.status} />
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{p.caption}</p>
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>Owner: <strong>{p.owner_name}</strong> - {p.scheduled_date}</span>
                <div className="flex items-center gap-2">
                  <span>Reach: <strong>{Number(p.reach).toLocaleString()}</strong> - Eng: <strong>{Number(p.engagements).toLocaleString()}</strong> - Clicks: <strong className="text-orange-600">{p.clicks}</strong></span>
                  {p.status !== 'Published' && (
                    <button
                      onClick={async () => {
                        await apiRequest(`/admin/social-media/${p.id}`, {
                          method: 'PATCH',
                          body: { status: 'Published', reach: p.reach || 3500, engagements: p.engagements || 320, clicks: p.clicks || 95 },
                        });
                        load();
                      }}
                      className="rounded-lg bg-purple-700 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-purple-800"
                    >
                      Mark Published
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Layout>
  );
}
