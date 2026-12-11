import React, { useEffect, useState } from 'react';
import { Cpu, Database, ShieldCheck, Smartphone, Users } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { apiRequest } from '../../lib/api';

export function AdminTechnical() {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    apiRequest('/admin/technical-status').then(setData).catch(() => {});
  }, []);

  if (!data) {
    return (
      <Layout title="Technical & Owner Controls (Bianca)" subtitle="System runtime health, database records, mobile builds & HQ RBAC matrix">
        <div className="py-16 text-center text-sm text-slate-500">Loading technical telemetry...</div>
      </Layout>
    );
  }

  return (
    <Layout
      title="Technical & Owner Controls (Bianca)"
      subtitle="Full infrastructure visibility, cross-platform Web/iOS/Android status & Coura HQ employee permissions"
    >
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-white border border-slate-200 p-4">
            <div className="text-xs text-slate-500 flex items-center gap-1.5"><Cpu className="h-4 w-4 text-purple-700" /> Runtime Engine</div>
            <div className="mt-1.5 text-lg font-extrabold text-slate-900">Node {data.runtime.nodeVersion}</div>
            <div className="text-xs text-slate-500">OS: {data.runtime.platform} - RAM {data.runtime.memoryMb} MB</div>
          </div>
          <div className="rounded-2xl bg-white border border-slate-200 p-4">
            <div className="text-xs text-slate-500 flex items-center gap-1.5"><Database className="h-4 w-4 text-orange-500" /> Database</div>
            <div className="mt-1.5 text-sm font-extrabold text-slate-900">{data.runtime.databaseEngine}</div>
            <div className="text-xs text-slate-500">Uptime: {data.runtime.uptimeSeconds}s</div>
          </div>
          <div className="rounded-2xl bg-white border border-slate-200 p-4">
            <div className="text-xs text-slate-500 flex items-center gap-1.5"><Smartphone className="h-4 w-4 text-purple-700" /> Cross-Platform Target</div>
            <div className="mt-1.5 text-sm font-extrabold text-slate-900">{data.runtime.mobileTarget}</div>
            <div className="text-xs text-slate-500">Single TypeScript codebase</div>
          </div>
          <div className="rounded-2xl bg-white border border-slate-200 p-4">
            <div className="text-xs text-slate-500 flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-emerald-600" /> Dedicated HQ URL</div>
            <div className="mt-1.5 text-lg font-mono font-extrabold text-purple-800">/coura-hq</div>
            <div className="text-xs text-slate-500">Isolated from customer login</div>
          </div>
        </div>

        {/* Coura HQ Team & RBAC Matrix */}
        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-2xs space-y-4">
          <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <Users className="h-4 w-4 text-purple-700" /> Coura HQ Staff Accounts & Department Permissions
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Staff Member</th>
                  <th className="px-4 py-2.5 font-semibold">Department & Title</th>
                  <th className="px-4 py-2.5 font-semibold">Role Code</th>
                  <th className="px-4 py-2.5 font-semibold">Access Scope</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.staff.map((s: any) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{s.full_name}</div>
                      <div className="text-[11px] text-slate-500">{s.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{s.department}</div>
                      <div className="text-[11px] text-slate-500">{s.job_title}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-purple-700 font-bold">{s.role}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {s.role === 'ADMIN'
                        ? 'ALL departments + Technical Controls + Audit + Settlements'
                        : s.role === 'STAFF_BRANHAM'
                          ? 'Marketing, SEO, Research, Insights & Detailed Financials/Expansion'
                          : 'Social Media, Marketing, Sales Overview, Business Onboarding & Finance Summary ONLY'}
                    </td>
                    <td className="px-4 py-3"><StatusBadge value={s.is_active ? 'Active' : 'Suspended'} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Live Database Table Counts */}
        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-2xs space-y-3">
          <h2 className="text-sm font-extrabold text-slate-900">Live Relational Database Record Counts</h2>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {Object.entries(data.tableCounts).map(([table, count]) => (
              <div key={table} className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="font-mono text-[11px] text-slate-500 truncate">{table}</div>
                <div className="mt-1 text-lg font-extrabold text-slate-900">{String(count)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Layout>
  );
}
