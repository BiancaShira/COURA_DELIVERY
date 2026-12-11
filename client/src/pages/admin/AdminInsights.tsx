import React, { useEffect, useState, useCallback } from 'react';
import {
  Zap,
  Trophy,
  MousePointerClick,
  Building2,
  Sparkles,
  RefreshCw,
  MapPin,
  TrendingUp,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { StarRating } from '../../components/StarRating';
import { apiRequest } from '../../lib/api';
import { formatKes, formatPct, shortArea } from '../../lib/nairobi';

function formatResponseSec(sec: number | null | undefined): string {
  if (!sec) return '-';
  if (sec < 60) return `${sec}s`;
  const mins = (sec / 60).toFixed(1);
  return `${mins} min (${sec}s)`;
}

export function AdminInsights() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest('/admin/insights');
      setData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading || !data) {
    return (
      <Layout
        title="Coura Company Insights"
        subtitle="Fastest responding riders, 5-star reliability leaders, most clicked Nairobi hotspots & top businesses"
      >
        <div className="py-16 text-center text-sm text-purple-700">Crunching Coura operational intelligence...</div>
      </Layout>
    );
  }

  const areaChart = (data.mostClickedAreas || []).slice(0, 8).map((a: any) => ({
    ...a,
    shortArea: shortArea(a.area),
  }));

  const responderChart = (data.fastestResponders || []).map((r: any) => ({
    name: r.name,
    avgSeconds: Number(r.avg_response_seconds || 0),
    fastestSeconds: Number(r.fastest_response_seconds || 0),
  }));

  const bizChart = (data.topBusinesses || []).map((b: any) => ({
    name: b.name.length > 16 ? b.name.slice(0, 15) + '…' : b.name,
    deliveries: Number(b.total_deliveries || 0),
    preferred: Number(b.preferred_rider_orders || 0),
  }));

  return (
    <Layout
      title="Coura Company Insights"
      subtitle="Actionable intelligence on fastest responders, 5-star reliable riders, most clicked zones, and highest-volume businesses"
    >
      <div className="space-y-6">
        {/* Top Executive Summary Ribbon */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl bg-gradient-to-br from-purple-900 to-purple-700 text-white p-5 shadow-md">
            <div className="flex items-center justify-between text-xs text-purple-200">
              <span className="font-semibold uppercase tracking-wider">Avg Fleet Response</span>
              <Zap className="h-4 w-4 text-orange-400" />
            </div>
            <div className="mt-2.5 text-2xl font-extrabold">{formatResponseSec(data.summary.avgFleetResponseSeconds)}</div>
            <div className="mt-1 text-xs text-purple-200">From business offer to rider decision</div>
          </div>

          <div className="rounded-2xl border border-purple-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-semibold uppercase tracking-wider">Fleet Star Rating</span>
              <Trophy className="h-4 w-4 text-orange-500" />
            </div>
            <div className="mt-2.5 flex items-center gap-2">
              <span className="text-2xl font-extrabold text-purple-950">{data.summary.avgFleetRating}</span>
              <StarRating rating={data.summary.avgFleetRating} showNumber={false} size="md" />
            </div>
            <div className="mt-1 text-xs text-slate-500">Across approved Coura riders</div>
          </div>

          <div className="rounded-2xl border border-orange-200 bg-orange-50/70 p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs text-orange-800">
              <span className="font-semibold uppercase tracking-wider">Most Clicked Hotspot</span>
              <MousePointerClick className="h-4 w-4 text-orange-600" />
            </div>
            <div className="mt-2.5 text-xl font-extrabold text-purple-950 truncate">{shortArea(data.summary.topHotspotArea)}</div>
            <div className="mt-1 text-xs text-orange-800">{data.summary.totalDirectoryClicks} total directory clicks tracked</div>
          </div>

          <div className="rounded-2xl border border-purple-200 bg-white p-5 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-semibold uppercase tracking-wider">Live Analytics</span>
              <button onClick={load} className="inline-flex items-center gap-1 rounded-lg bg-purple-50 px-2 py-1 text-[11px] font-semibold text-purple-700 hover:bg-purple-100">
                <RefreshCw className="h-3 w-3" /> Refresh
              </button>
            </div>
            <div className="mt-2 text-sm font-bold text-purple-950">Real-Time Click & Dispatch Telemetry</div>
            <div className="text-xs text-slate-500">Updates on every business click, rating & offer</div>
          </div>
        </div>

        {/* Automated Strategic Insights Callouts */}
        <div className="rounded-2xl border border-purple-200 bg-gradient-to-r from-purple-50 via-white to-orange-50 p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-extrabold text-purple-950 mb-3">
            <Sparkles className="h-4 w-4 text-orange-500" /> Coura HQ Strategic Insights
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {data.strategicInsights.map((ins: any, idx: number) => (
              <div key={idx} className="rounded-xl border border-purple-100 bg-white p-4 shadow-xs">
                <span className="inline-block rounded-full bg-purple-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-purple-800">
                  {ins.category}
                </span>
                <div className="mt-1.5 text-sm font-bold text-purple-950">{ins.headline}</div>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">{ins.detail}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Section 1: Fastest Responding Riders & Best Reliable Riders */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Fastest Responding Riders */}
          <div className="rounded-2xl border border-purple-200 bg-white p-5 shadow-sm space-y-4">
            <div>
              <h2 className="text-sm font-extrabold text-purple-950 flex items-center gap-2">
                <Zap className="h-4 w-4 text-orange-500" /> First / Fastest Responding Riders
              </h2>
              <p className="text-xs text-slate-500">Ranked by average seconds to accept or respond to delivery offers (lower is faster)</p>
            </div>

            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={responderChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3e8ff" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} unit="s" />
                  <Tooltip formatter={(val: any) => `${val} seconds`} />
                  <Bar dataKey="avgSeconds" name="Avg Response (sec)" fill="#7c3aed" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="fastestSeconds" name="Fastest Ever (sec)" fill="#f97316" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-purple-50/80 border-b border-purple-100 text-purple-900">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Rank & Rider</th>
                    <th className="px-3 py-2 font-semibold text-right">Avg Speed</th>
                    <th className="px-3 py-2 font-semibold text-right">Best Speed</th>
                    <th className="px-3 py-2 font-semibold text-right">Offers Accepted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-purple-50">
                  {data.fastestResponders.map((r: any, idx: number) => (
                    <tr key={r.rider_id} className="hover:bg-purple-50/40">
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-extrabold ${
                            idx === 0 ? 'bg-orange-500 text-white' : idx === 1 ? 'bg-purple-700 text-white' : 'bg-purple-100 text-purple-800'
                          }`}>
                            #{idx + 1}
                          </span>
                          <div>
                            <div className="font-bold text-slate-900">{r.name} <span className="font-mono text-[10px] text-slate-400">{r.rider_id}</span></div>
                            <div className="text-[11px] text-slate-500">{shortArea(r.service_area)}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-purple-800">{formatResponseSec(r.avg_response_seconds)}</td>
                      <td className="px-3 py-2.5 text-right font-semibold text-orange-600">{formatResponseSec(r.fastest_response_seconds)}</td>
                      <td className="px-3 py-2.5 text-right font-medium text-slate-700">{r.accepted_offers}/{r.total_offers}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Best & Most Reliable Riders */}
          <div className="rounded-2xl border border-purple-200 bg-white p-5 shadow-sm space-y-4">
            <div>
              <h2 className="text-sm font-extrabold text-purple-950 flex items-center gap-2">
                <Trophy className="h-4 w-4 text-orange-500" /> Best & Most Reliable Riders (Stars + Completion)
              </h2>
              <p className="text-xs text-slate-500">Composite Coura Reliability Score combining 5-star ratings, completion rate & speed</p>
            </div>

            <div className="space-y-2.5">
              {data.bestRiders.map((r: any, idx: number) => (
                <div
                  key={r.rider_id}
                  className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                    idx === 0 ? 'border-orange-300 bg-gradient-to-r from-purple-50 to-orange-50/70' : 'border-purple-100 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`flex h-9 w-9 items-center justify-center rounded-xl font-extrabold text-xs ${
                      idx === 0 ? 'bg-gradient-to-br from-purple-700 to-orange-500 text-white' : 'bg-purple-100 text-purple-900'
                    }`}>
                      #{idx + 1}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-purple-950">{r.name}</span>
                        <span className="font-mono text-[10px] text-slate-400">{r.rider_id}</span>
                        {idx === 0 && (
                          <span className="rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-bold text-white">Top Reliable</span>
                        )}
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <StarRating rating={r.rating} size="xs" />
                        <span className="text-[11px] text-slate-500">• {shortArea(r.service_area)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 text-right text-xs">
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase font-semibold">Completion</div>
                      <div className="font-bold text-purple-900">{formatPct(r.completion_rate)} ({r.completed_deliveries}/{r.total_deliveries})</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase font-semibold">Commission</div>
                      <div className="font-bold text-orange-600">{formatKes(r.company_commission)}</div>
                    </div>
                    <div className="rounded-xl bg-purple-900 text-white px-3 py-1.5 text-center">
                      <div className="text-[9px] text-purple-200 uppercase">Score</div>
                      <div className="text-sm font-extrabold text-orange-400">{r.reliability_score}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Section 2: Where Is Mostly Clicked (Nairobi Hotspots & Most Clicked Riders) */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-2xl border border-purple-200 bg-white p-5 shadow-sm space-y-4">
            <div>
              <h2 className="text-sm font-extrabold text-purple-950 flex items-center gap-2">
                <MapPin className="h-4 w-4 text-orange-500" /> Where Is Mostly Clicked - Nairobi Zone Demand Hotspots
              </h2>
              <p className="text-xs text-slate-500">Tracks which Nairobi areas businesses click, filter, and book most compared to current rider coverage</p>
            </div>

            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={areaChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3e8ff" />
                  <XAxis dataKey="shortArea" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="clicks" name="Directory & Zone Clicks" fill="#f97316" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="deliveries" name="Deliveries Logged" fill="#6d28d9" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-purple-50/80 border-b border-purple-100 text-purple-900">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Nairobi Zone</th>
                    <th className="px-3 py-2 font-semibold text-right">Total Clicks</th>
                    <th className="px-3 py-2 font-semibold text-right">Deliveries</th>
                    <th className="px-3 py-2 font-semibold text-right">Riders Stationed</th>
                    <th className="px-3 py-2 font-semibold text-right">Supply Insight</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-purple-50">
                  {data.mostClickedAreas.map((a: any) => (
                    <tr key={a.area} className="hover:bg-purple-50/40">
                      <td className="px-3 py-2.5 font-bold text-purple-950">{a.area}</td>
                      <td className="px-3 py-2.5 text-right font-extrabold text-orange-600">{a.clicks}</td>
                      <td className="px-3 py-2.5 text-right font-semibold text-purple-800">{a.deliveries}</td>
                      <td className="px-3 py-2.5 text-right">{a.approved_riders}</td>
                      <td className="px-3 py-2.5 text-right">
                        <span className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          a.supply_alert.includes('High Demand')
                            ? 'bg-orange-100 text-orange-800 border border-orange-300'
                            : a.supply_alert === 'Unserved Hotspot'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-purple-100 text-purple-800'
                        }`}>
                          {a.supply_alert}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Most Clicked Riders */}
          <div className="rounded-2xl border border-purple-200 bg-white p-5 shadow-sm space-y-4">
            <div>
              <h2 className="text-sm font-extrabold text-purple-950 flex items-center gap-2">
                <MousePointerClick className="h-4 w-4 text-purple-600" /> Most Clicked Riders
              </h2>
              <p className="text-xs text-slate-500">Which riders businesses view & request most in Locate Riders</p>
            </div>
            <div className="space-y-2.5">
              {data.mostClickedRiders.map((r: any, idx: number) => (
                <div key={r.rider_id} className="rounded-xl border border-purple-100 bg-purple-50/40 p-3 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-purple-950">
                      #{idx + 1} {r.name} <span className="font-mono text-[10px] text-slate-400">{r.rider_id}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <StarRating rating={r.rating} size="xs" />
                      <span className="text-[10px] text-slate-500">• {shortArea(r.service_area)}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-extrabold text-orange-600">{r.total_clicks} clicks</div>
                    <div className="text-[10px] text-purple-700 font-medium">{r.business_selected_orders} direct picks</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Section 3: Businesses with Most Deliveries */}
        <div className="rounded-2xl border border-purple-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-purple-950 flex items-center gap-2">
                <Building2 className="h-4 w-4 text-purple-600" /> Registered Businesses with Most Deliveries
              </h2>
              <p className="text-xs text-slate-500">Top active business partners ranked by total orders, preferred-rider loyalty & commission generated</p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-800">
              <TrendingUp className="h-3.5 w-3.5 text-orange-500" /> {data.topBusinesses.length} Active Partners
            </span>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bizChart} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3e8ff" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="name" type="category" width={115} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="deliveries" name="Total Deliveries" fill="#6d28d9" radius={[0, 6, 6, 0]} />
                  <Bar dataKey="preferred" name="Preferred Rider" fill="#f97316" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="lg:col-span-2 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-purple-50/80 border-b border-purple-100 text-purple-900">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Rank & Registered Business</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Deliveries</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Completed</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Preferred Picks</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Dir. Clicks</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Volume (KES)</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Commission</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-purple-50">
                  {data.topBusinesses.map((b: any, idx: number) => (
                    <tr key={b.business_id} className="hover:bg-purple-50/40">
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-extrabold ${
                            idx === 0 ? 'bg-orange-500 text-white' : 'bg-purple-100 text-purple-800'
                          }`}>#{idx + 1}</span>
                          <div>
                            <div className="font-bold text-purple-950">{b.name}</div>
                            <div className="text-[11px] text-slate-500">{b.business_id} • {shortArea(b.area)}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-extrabold text-purple-900">{b.total_deliveries}</td>
                      <td className="px-3 py-2.5 text-right font-medium">{b.completed_deliveries}</td>
                      <td className="px-3 py-2.5 text-right font-semibold text-orange-600">{b.preferred_rider_orders}</td>
                      <td className="px-3 py-2.5 text-right text-slate-600">{b.directory_clicks}</td>
                      <td className="px-3 py-2.5 text-right font-medium">{formatKes(b.total_volume_kes)}</td>
                      <td className="px-3 py-2.5 text-right font-extrabold text-purple-700">{formatKes(b.commission_generated_kes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
