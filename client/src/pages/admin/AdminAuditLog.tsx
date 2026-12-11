import React, { useEffect, useState, useCallback } from 'react';
import { ShieldCheck, Search, MessageSquare } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { apiRequest } from '../../lib/api';

export function AdminAuditLog() {
  const [tab, setTab] = useState<'audit' | 'support'>('audit');
  const [logs, setLogs] = useState<any[]>([]);
  const [actions, setActions] = useState<string[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [actorRole, setActorRole] = useState('ALL');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [replyText, setReplyText] = useState<Record<number, string>>({});

  const loadAudit = useCallback(async () => {
    const qs = new URLSearchParams();
    if (actorRole !== 'ALL') qs.set('actorRole', actorRole);
    if (actionFilter !== 'ALL') qs.set('action', actionFilter);
    if (search.trim()) qs.set('search', search.trim());
    const data = await apiRequest<{ logs: any[]; actions: string[] }>(`/admin/audit-logs?${qs.toString()}`);
    setLogs(data.logs);
    setActions(data.actions);
  }, [actorRole, actionFilter, search]);

  const loadTickets = useCallback(async () => {
    const data = await apiRequest<{ tickets: any[] }>('/admin/support-tickets');
    setTickets(data.tickets);
  }, []);

  useEffect(() => {
    loadAudit();
    loadTickets();
  }, [loadAudit, loadTickets]);

  const resolveTicket = async (id: number) => {
    await apiRequest(`/admin/support-tickets/${id}`, {
      method: 'PATCH',
      body: { status: 'Resolved', admin_response: replyText[id] || 'Resolved by HQ Support team.' },
    });
    loadTickets();
  };

  return (
    <Layout
      title="Immutable Audit Trail & Support Desk"
      subtitle="Every Rider Directory search, offer, acceptance, decline, assignment, approval, and settlement is permanently logged"
    >
      <div className="space-y-5">
        <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 shadow-sm">
          <button
            onClick={() => setTab('audit')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
              tab === 'audit' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="h-4 w-4" /> Immutable Audit Log ({logs.length})
          </button>
          <button
            onClick={() => setTab('support')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
              tab === 'support' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="h-4 w-4" /> Business Support Tickets ({tickets.length})
          </button>
        </div>

        {tab === 'audit' && (
          <>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search actor, Delivery ID, Rider ID, details..."
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <select value={actorRole} onChange={(e) => setActorRole(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">
                <option value="ALL">All Roles</option>
                <option value="ADMIN">ADMIN</option>
                <option value="BUSINESS">BUSINESS</option>
                <option value="RIDER">RIDER</option>
              </select>
              <select value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">
                <option value="ALL">All Actions</option>
                {actions.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Timestamp</th>
                      <th className="px-4 py-3 font-semibold">Actor</th>
                      <th className="px-4 py-3 font-semibold">Action</th>
                      <th className="px-4 py-3 font-semibold">Entity</th>
                      <th className="px-4 py-3 font-semibold">Details (JSON)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {logs.map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">{l.timestamp}</td>
                        <td className="px-4 py-2.5">
                          <span className="font-semibold text-slate-900">{l.actor_name}</span>{' '}
                          <span className="text-[10px] font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-600">{l.actor_role}:{l.actor_id}</span>
                        </td>
                        <td className="px-4 py-2.5 font-mono font-bold text-emerald-800">{l.action}</td>
                        <td className="px-4 py-2.5 font-mono text-slate-700">{l.entity_type} ({l.entity_id})</td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 max-w-md truncate" title={l.details_json}>
                          {l.details_json}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {tab === 'support' && (
          <div className="space-y-3">
            {tickets.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                No business support tickets have been opened yet.
              </div>
            ) : (
              tickets.map((t) => (
                <div key={t.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="font-bold text-slate-900 text-sm">{t.subject}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {t.business_name} ({t.business_id}) {t.delivery_id ? `• Delivery ${t.delivery_id}` : ''} • {t.created_at}
                      </div>
                    </div>
                    <StatusBadge value={t.status} />
                  </div>
                  <p className="text-xs text-slate-700 bg-slate-50 rounded-lg p-3">{t.message}</p>
                  {t.admin_response ? (
                    <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                      <strong>HQ Response:</strong> {t.admin_response}
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        value={replyText[t.id] || ''}
                        onChange={(e) => setReplyText({ ...replyText, [t.id]: e.target.value })}
                        placeholder="Write resolution note..."
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                      <button
                        onClick={() => resolveTicket(t.id)}
                        className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Resolve Ticket
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}
