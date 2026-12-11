import React, { useEffect, useState, useCallback } from 'react';
import { FileText, LifeBuoy, Send, Download, Printer, CheckCircle2, Receipt } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { apiRequest, downloadFile } from '../../lib/api';
import { formatKes, shortArea } from '../../lib/nairobi';

export function BusinessStatements() {
  const [data, setData] = useState<any>(null);
  const [tickets, setTickets] = useState<any[]>([]);
  const [form, setForm] = useState({ delivery_id: '', subject: '', message: '' });
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [payNotice, setPayNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [s, t] = await Promise.all([
      apiRequest('/business/statements'),
      apiRequest<{ tickets: any[] }>('/business/support-tickets'),
    ]);
    setData(s);
    setTickets(t.tickets);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setSentNotice(null);
    await apiRequest('/business/support-tickets', { method: 'POST', body: form });
    setForm({ delivery_id: '', subject: '', message: '' });
    setSentNotice('Support ticket sent to Nairobi HQ Dispatch Support.');
    load();
  };

  const confirmPaid = async (deliveryId: string, defaultMode: string) => {
    const ref = window.prompt(`Confirm payment made for ${deliveryId}. Enter M-Pesa / Payment Reference (optional):`, `MPESA-${deliveryId.replace('-', '')}`);
    if (ref === null) return;
    await apiRequest(`/deliveries/${deliveryId}/confirm-payment`, {
      method: 'POST',
      body: {
        paymentMode: defaultMode === 'DIRECT_SEPARATE' ? 'DIRECT_SEPARATE' : 'ON_APP_WALLET',
        paymentRef: ref || `PAY-${deliveryId}`,
      },
    });
    setPayNotice(`Payment confirmed for ${deliveryId}. Official receipt is ready to download!`);
    load();
  };

  if (!data) {
    return (
      <Layout title="Delivery Statements & Receipts" subtitle="Downloadable payment statements, official receipts, and dispatch support">
        <div className="py-16 text-center text-sm text-slate-500">Loading statements...</div>
      </Layout>
    );
  }

  return (
    <Layout
      title="Delivery Statements & Payment Receipts"
      subtitle="Download official receipts per order or your full Business Statement of Payment anytime"
    >
      <div className="space-y-6">
        {/* Top Download Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-purple-200 bg-white p-4 shadow-2xs">
          <div className="text-xs text-slate-600">
            Export your complete Coura Deliveries Statement of Payment (CSV spreadsheet or printable HTML/PDF report) or download individual delivery receipts below.
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => downloadFile('/business/statements/download?format=csv', 'Coura-Business-Statement.csv')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-3.5 py-2 text-xs font-bold text-purple-800 hover:bg-purple-100"
            >
              <Download className="h-3.5 w-3.5" /> Download Statement (CSV)
            </button>
            <button
              onClick={() => downloadFile('/business/statements/download?format=html', 'Coura-Business-Statement.html')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-purple-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-purple-800"
            >
              <Printer className="h-3.5 w-3.5" /> Download Printable Statement (HTML/PDF)
            </button>
          </div>
        </div>

        {payNotice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" /> {payNotice}
          </div>
        )}

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Total Requests</div>
            <div className="mt-1 text-xl font-extrabold text-slate-900">{data.summary.totalDeliveries}</div>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <div className="text-xs text-emerald-800">Delivered Orders</div>
            <div className="mt-1 text-xl font-extrabold text-emerald-900">{data.summary.completed}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Total Billable Charges</div>
            <div className="mt-1 text-xl font-extrabold text-slate-900">{formatKes(data.summary.totalCompletedCharges)}</div>
          </div>
          <div className="rounded-xl border border-purple-200 bg-purple-50 p-4">
            <div className="text-xs text-purple-800 font-semibold">Paid & Dual-Confirmed</div>
            <div className="mt-1 text-xl font-extrabold text-purple-900">{formatKes(data.summary.totalPaidConfirmed)}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Statement Table */}
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
              <FileText className="h-4 w-4 text-purple-600" /> Itemised Delivery Statement & Receipts
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Date / ID</th>
                    <th className="px-3 py-2">Route & Rider</th>
                    <th className="px-3 py-2">Delivery / Payment</th>
                    <th className="px-3 py-2 text-right">Billable</th>
                    <th className="px-3 py-2 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.items.map((item: any) => {
                    const isDelivered = ['Delivered', 'Completed'].includes(item.status);
                    return (
                      <tr key={item.delivery_id}>
                        <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">
                          {item.delivery_id}
                          <div className="text-[10px] font-sans font-normal text-slate-400">{item.delivery_date}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-800">
                            {shortArea(item.pickup_area)} → {shortArea(item.dropoff_area)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {item.rider_name || '-'} {item.distance_km ? `| ${item.distance_km} km` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 space-y-1">
                          <div><StatusBadge value={item.status} /></div>
                          {isDelivered && (
                            <div className="flex flex-wrap items-center gap-1">
                              <StatusBadge value={item.payment_status || 'Unpaid'} />
                              <span className="text-[10px] text-slate-500">
                                {item.payment_mode === 'DIRECT_SEPARATE' ? 'Direct' : 'On-App'}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-slate-900">
                          {isDelivered ? formatKes(item.delivery_charge) : 'KES 0'}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {isDelivered && !item.business_payment_confirmed && (
                              <button
                                onClick={() => confirmPaid(item.delivery_id, item.payment_mode)}
                                className="rounded-lg bg-orange-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-orange-600"
                              >
                                Confirm Paid
                              </button>
                            )}
                            {isDelivered && (
                              <button
                                onClick={() =>
                                  downloadFile(
                                    `/deliveries/${item.delivery_id}/receipt?format=html`,
                                    `Coura-Receipt-${item.delivery_id}.html`
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-2.5 py-1 text-[11px] font-bold text-purple-800 hover:bg-purple-100"
                                title="Download Official Payment Receipt"
                              >
                                <Receipt className="h-3 w-3" /> Receipt
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Support Desk */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <LifeBuoy className="h-4 w-4 text-orange-500" /> Customer Support Desk
            </h2>
            {sentNotice && <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-800">{sentNotice}</div>}
            <form onSubmit={submitTicket} className="space-y-2.5">
              <input placeholder="Delivery ID (optional, e.g. DEL-0012)" value={form.delivery_id} onChange={(e) => setForm({ ...form, delivery_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              <input required placeholder="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              <textarea required rows={3} placeholder="Describe how HQ support can assist..." value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800">
                <Send className="h-3.5 w-3.5" /> Submit Support Ticket
              </button>
            </form>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="text-xs font-semibold text-slate-700">Your Support Tickets ({tickets.length})</div>
              {tickets.map((t) => (
                <div key={t.id} className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-slate-900">{t.subject}</span>
                    <StatusBadge value={t.status} />
                  </div>
                  <div className="text-slate-600">{t.message}</div>
                  {t.admin_response && <div className="text-emerald-700 font-medium">HQ: {t.admin_response}</div>}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
