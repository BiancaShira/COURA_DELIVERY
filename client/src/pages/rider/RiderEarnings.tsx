import React, { useEffect, useState, useCallback } from 'react';
import {
  Wallet,
  ShieldCheck,
  Smartphone,
  Download,
  Printer,
  ArrowDownToLine,
  Send,
  CheckCircle2,
  Receipt,
  MessageSquare,
} from 'lucide-react';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { MaskedChatDrawer } from '../../components/MaskedChatDrawer';
import { apiRequest, downloadFile } from '../../lib/api';
import { formatKes, formatPct } from '../../lib/nairobi';

export function RiderEarnings() {
  const [data, setData] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chatDelivery, setChatDelivery] = useState<string | null>(null);

  // Withdrawal & Commission Remittance forms
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawPhone, setWithdrawPhone] = useState('');
  const [remitAmount, setRemitAmount] = useState('');
  const [remitRef, setRemitRef] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const load = useCallback(async () => {
    const [e, p] = await Promise.all([apiRequest('/rider/earnings'), apiRequest('/rider/profile')]);
    setData(e);
    setProfile(p);
    if (p.rider?.mpesa_phone_private && !withdrawPhone) {
      setWithdrawPhone(p.rider.mpesa_phone_private);
    }
  }, [withdrawPhone]);

  useEffect(() => {
    load();
  }, [load]);

  const changePayoutPreference = async (payoutPreference: 'ON_APP_WALLET' | 'DIRECT_SEPARATE') => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ message: string }>('/rider/payout-preference', {
        method: 'PATCH',
        body: { payoutPreference },
      });
      setNotice(res.message);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusyAction(true);
    try {
      const res = await apiRequest<{ message: string }>('/rider/withdraw', {
        method: 'POST',
        body: {
          amountKes: Number(withdrawAmount),
          mpesaPhone: withdrawPhone.trim() || undefined,
        },
      });
      setNotice(res.message);
      setWithdrawAmount('');
      load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleRemitCommission = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusyAction(true);
    try {
      const res = await apiRequest<{ message: string }>('/rider/remit-commission', {
        method: 'POST',
        body: {
          amountKes: Number(remitAmount),
          mpesaReference: remitRef.trim(),
        },
      });
      setNotice(res.message);
      setRemitAmount('');
      setRemitRef('');
      load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyAction(false);
    }
  };

  const confirmRiderPaid = async (deliveryId: string, paymentMode: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ paymentStatus: string; walletCredited: boolean }>(
        `/deliveries/${deliveryId}/confirm-payment`,
        {
          method: 'POST',
          body: { paymentMode: paymentMode || 'ON_APP_WALLET' },
        }
      );
      setNotice(
        res.walletCredited
          ? `Payment dual-confirmed for ${deliveryId}! Your net payout was credited directly to your On-App Wallet.`
          : `Payment receipt confirmed for ${deliveryId} (Status: ${res.paymentStatus}).`
      );
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  if (!data || !profile) {
    return (
      <Layout title="Earnings, Wallet & Payment Statements" subtitle="Withdraw funds, remit commissions, and download official receipts">
        <div className="py-16 text-center text-sm text-slate-500">Loading your earnings and wallet...</div>
      </Layout>
    );
  }

  const s = data.summary;
  const w = data.wallet;
  const r = profile.rider;

  return (
    <Layout
      title="Earnings, Wallet & Payment Statements"
      subtitle="Choose On-App Wallet withdrawals or Direct/Separate payments + commission remittance, and download statements anytime"
    >
      <div className="space-y-6">
        {/* Top Export Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-purple-200 bg-white p-4 shadow-2xs">
          <div className="text-xs text-slate-600">
            Download your full Coura Rider Earnings & Payment Statement or click <strong>Receipt</strong> on any delivered job below.
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => downloadFile('/rider/statements/download?format=csv', `Coura-Rider-Statement-${r.rider_id}.csv`)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-3.5 py-2 text-xs font-bold text-purple-800 hover:bg-purple-100"
            >
              <Download className="h-3.5 w-3.5" /> Download Statement (CSV)
            </button>
            <button
              onClick={() => downloadFile('/rider/statements/download?format=html', `Coura-Rider-Statement-${r.rider_id}.html`)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-purple-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-purple-800"
            >
              <Printer className="h-3.5 w-3.5" /> Printable Statement (HTML/PDF)
            </button>
          </div>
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

        {/* Financial Summary Cards */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-purple-200 bg-purple-50 p-4">
            <div className="text-xs font-semibold text-purple-800">On-App Wallet (Withdrawable)</div>
            <div className="mt-1 text-2xl font-extrabold text-purple-950">{formatKes(w.walletAvailableKes)}</div>
            <div className="text-[10px] text-purple-700 mt-0.5">Withdrawn so far: {formatKes(w.walletWithdrawnKes)}</div>
          </div>
          <div className="rounded-xl border border-orange-200 bg-orange-50 p-4">
            <div className="text-xs font-semibold text-orange-800">Commission Due (Direct Pay)</div>
            <div className="mt-1 text-2xl font-extrabold text-orange-950">{formatKes(w.separateCommissionDueKes)}</div>
            <div className="text-[10px] text-orange-700 mt-0.5">Remitted: {formatKes(w.separateCommissionRemittedKes)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Total Delivered / Gross</div>
            <div className="mt-1 text-xl font-extrabold text-slate-900">
              {s.completed} <span className="text-xs font-normal text-slate-400">({formatKes(s.eligibleEarnings)})</span>
            </div>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <div className="text-xs font-semibold text-emerald-800">Total Net Earned</div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-900">{formatKes(s.riderNet)}</div>
          </div>
        </div>

        {/* Rider Payout Preference Choice: On-App Wallet vs Direct/Separate */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <Wallet className="h-4 w-4 text-purple-700" /> Choose How You Receive Delivery Payments
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => changePayoutPreference('ON_APP_WALLET')}
              className={`text-left rounded-xl border-2 p-4 transition ${
                w.payoutPreference === 'ON_APP_WALLET'
                  ? 'border-purple-600 bg-purple-50/70'
                  : 'border-slate-200 hover:border-purple-300 bg-white'
              }`}
            >
              <div className="text-xs font-extrabold text-slate-900">Option 1: Paid on Coura App First (Withdraw Anytime)</div>
              <p className="text-[11px] text-slate-600 mt-1">
                Business pays upon delivery via Coura App. Commission is deducted automatically and your net earnings go straight to your withdrawable M-Pesa wallet.
              </p>
            </button>
            <button
              type="button"
              onClick={() => changePayoutPreference('DIRECT_SEPARATE')}
              className={`text-left rounded-xl border-2 p-4 transition ${
                w.payoutPreference === 'DIRECT_SEPARATE'
                  ? 'border-orange-500 bg-orange-50/70'
                  : 'border-slate-200 hover:border-orange-300 bg-white'
              }`}
            >
              <div className="text-xs font-extrabold text-slate-900">Option 2: Paid Separately / Direct (Send Commission Later)</div>
              <p className="text-[11px] text-slate-600 mt-1">
                Business pays you directly upon delivery (cash or direct M-Pesa). Your Coura commission accumulates cleanly below so you can remit it via M-Pesa Paybill.
              </p>
            </button>
          </div>
        </div>

        {/* Two Action Panels: Withdraw On-App Funds & Remit Direct-Pay Commission */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Withdraw Funds from On-App Wallet */}
          <form onSubmit={handleWithdraw} className="rounded-2xl border border-purple-200 bg-white p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                <ArrowDownToLine className="h-4 w-4 text-purple-700" /> Withdraw On-App Wallet to M-Pesa
              </h2>
              <span className="text-xs font-bold text-purple-800">Avail: {formatKes(w.walletAvailableKes)}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Amount to Withdraw (KES)</label>
                <input
                  type="number"
                  min="50"
                  max={w.walletAvailableKes || 0}
                  step="10"
                  required
                  placeholder="e.g. 500"
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">M-Pesa Phone Number</label>
                <input
                  required
                  value={withdrawPhone}
                  onChange={(e) => setWithdrawPhone(e.target.value)}
                  placeholder="+2547..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busyAction || w.walletAvailableKes < 50}
              className="w-full rounded-xl bg-purple-700 py-2.5 text-xs font-extrabold text-white hover:bg-purple-800 disabled:opacity-40"
            >
              {w.walletAvailableKes < 50 ? 'Minimum KES 50 Balance Required to Withdraw' : 'Withdraw Funds to M-Pesa Now'}
            </button>
          </form>

          {/* Remit Commission from Separate/Direct Payments */}
          <form onSubmit={handleRemitCommission} className="rounded-2xl border border-orange-200 bg-white p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                <Send className="h-4 w-4 text-orange-500" /> Send Commission to Coura (Direct Pay)
              </h2>
              <span className="text-xs font-bold text-orange-700">Due: {formatKes(w.separateCommissionDueKes)}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Commission Amount (KES)</label>
                <input
                  type="number"
                  min="10"
                  max={w.separateCommissionDueKes || 0}
                  step="1"
                  required
                  placeholder={w.separateCommissionDueKes > 0 ? String(w.separateCommissionDueKes) : '0'}
                  value={remitAmount}
                  onChange={(e) => setRemitAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">M-Pesa Paybill Reference</label>
                <input
                  required
                  placeholder="e.g. SLK89X22P1"
                  value={remitRef}
                  onChange={(e) => setRemitRef(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono uppercase"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busyAction || w.separateCommissionDueKes <= 0}
              className="w-full rounded-xl bg-orange-500 py-2.5 text-xs font-extrabold text-white hover:bg-orange-600 disabled:opacity-40"
            >
              {w.separateCommissionDueKes <= 0 ? 'No Pending Direct-Pay Commissions Due' : 'Record Commission Remittance'}
            </button>
          </form>
        </div>

        {/* Traceable Delivery-by-Delivery Earnings Ledger + Payment Confirmation & Receipts */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Delivery-Level Earnings, Payment Confirmation & Receipts</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Date / ID</th>
                  <th className="px-3 py-2">Business & Route</th>
                  <th className="px-3 py-2">Status & Payment</th>
                  <th className="px-3 py-2 text-right">Gross / Comm</th>
                  <th className="px-3 py-2 text-right">Net Earned</th>
                  <th className="px-3 py-2 text-right">Actions & Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.ledger.map((row: any) => {
                  const isDelivered = ['Delivered', 'Completed'].includes(row.status);
                  return (
                    <tr key={row.delivery_id}>
                      <td className="px-3 py-2.5 font-mono font-bold text-slate-900">
                        {row.delivery_id}
                        <div className="text-[10px] font-sans font-normal text-slate-400">{row.delivery_date}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-800">{row.business_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {row.pickup_area} → {row.dropoff_area} {row.distance_km ? `(${row.distance_km} km)` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 space-y-1">
                        <div><StatusBadge value={row.status} /></div>
                        {isDelivered && (
                          <div className="flex flex-wrap items-center gap-1">
                            <StatusBadge value={row.payment_status || 'Unpaid'} />
                            <span className="text-[10px] text-slate-500">
                              {row.payment_mode === 'DIRECT_SEPARATE' ? 'Separate Pay' : 'On-App Wallet'}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="font-semibold text-slate-800">{formatKes(row.eligible_earnings)}</div>
                        <div className="text-[10px] text-amber-800">
                          -{formatKes(row.company_commission)} ({formatPct(row.commission_rate_snapshot)})
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-extrabold text-emerald-700">{formatKes(row.rider_net)}</td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {isDelivered && !row.rider_payment_confirmed && (
                            <button
                              onClick={() => confirmRiderPaid(row.delivery_id, row.payment_mode)}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                            >
                              Confirm Received
                            </button>
                          )}
                          <button
                            onClick={() => setChatDelivery(row.delivery_id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                            title="Open Chat & Receipt Archive"
                          >
                            <MessageSquare className="h-3 w-3" /> Chat
                          </button>
                          {isDelivered && (
                            <button
                              onClick={() =>
                                downloadFile(
                                  `/deliveries/${row.delivery_id}/receipt?format=html`,
                                  `Coura-Receipt-${row.delivery_id}.html`
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-2 py-1 text-[11px] font-bold text-purple-800 hover:bg-purple-100"
                              title="Download Official Receipt"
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

        {/* Wallet & Commission Transaction Log */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-1.5">
              <Smartphone className="h-4 w-4 text-purple-700" /> Wallet Credits, Withdrawals & Remittances
            </h2>
            {w.walletTransactions.length === 0 ? (
              <div className="text-xs text-slate-500 py-6 text-center">No wallet transactions recorded yet.</div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {w.walletTransactions.map((tx: any) => (
                  <div key={tx.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-slate-900">
                        {tx.tx_type === 'EARNING_CREDIT'
                          ? `Wallet Credit (${tx.delivery_id || ''})`
                          : tx.tx_type === 'WITHDRAWAL'
                            ? 'M-Pesa Withdrawal'
                            : 'Commission Remitted to Coura'}
                      </div>
                      <div className="text-[11px] text-slate-500">{tx.notes}</div>
                      <div className="text-[10px] font-mono text-slate-400">
                        Ref: {tx.mpesa_reference || '-'} | {tx.created_at}
                      </div>
                    </div>
                    <div
                      className={`font-extrabold text-sm ${
                        tx.tx_type === 'EARNING_CREDIT'
                          ? 'text-emerald-700'
                          : tx.tx_type === 'WITHDRAWAL'
                            ? 'text-purple-800'
                            : 'text-orange-700'
                      }`}
                    >
                      {tx.tx_type === 'EARNING_CREDIT' ? '+' : '-'}
                      {formatKes(tx.amount_kes)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-2 text-xs">
            <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600" /> Your Verified KYC & Vehicle Record
            </div>
            <div className="grid grid-cols-2 gap-2 text-slate-600 pt-1">
              <div>Status: <StatusBadge value={r.status} /></div>
              <div>Zone: <strong>{r.service_area}</strong></div>
              <div>National ID: <span className="font-mono">{r.national_id_number}</span></div>
              <div>Licence: <span className="font-mono">{r.licence_number}</span></div>
              <div>Vehicle: <strong>{r.vehicle_type} ({r.vehicle_plate})</strong></div>
              <div>M-Pesa: <span className="font-mono">{r.mpesa_phone_private}</span></div>
            </div>
          </div>
        </div>
      </div>

      {chatDelivery && <MaskedChatDrawer deliveryId={chatDelivery} onClose={() => setChatDelivery(null)} />}
    </Layout>
  );
}
