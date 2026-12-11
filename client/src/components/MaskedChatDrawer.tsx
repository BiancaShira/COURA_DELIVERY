import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Send, ShieldCheck, X, Lock, Receipt, RefreshCw, Download, CheckCircle2 } from 'lucide-react';
import { apiRequest, downloadFile } from '../lib/api';
import { connectSocket } from '../lib/socket';
import { MaskedMessage } from '../types';
import { useAuth } from '../context/AuthContext';
import { StatusBadge } from './StatusBadge';
import { formatKes } from '../lib/nairobi';

function formatMessageTime(ts?: string): string {
  if (!ts) return '';
  // Normalize SQLite "YYYY-MM-DD HH:MM:SS" (UTC) to local time cleanly
  const iso = ts.includes('T') ? ts : `${ts.replace(' ', 'T')}Z`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return ts.slice(11, 16);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function getRoleTag(role: string): string {
  if (role === 'BUSINESS') return 'Business';
  if (role === 'RIDER') return 'Rider';
  return 'Coura HQ';
}

export function MaskedChatDrawer({
  deliveryId,
  onClose,
}: {
  deliveryId: string;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const [messages, setMessages] = useState<MaskedMessage[]>([]);
  const [readOnly, setReadOnly] = useState(false);
  const [receipt, setReceipt] = useState<any>(null);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const fetchMessages = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const d = await apiRequest<{ messages: MaskedMessage[]; readOnly: boolean; receipt: any }>(
          `/comms/messages/${deliveryId}`
        );
        setMessages(Array.isArray(d.messages) ? d.messages : []);
        setReadOnly(Boolean(d.readOnly));
        setReceipt(d.receipt || null);
        setLoadError(null);
      } catch (err: any) {
        if (!silent) setLoadError(err.message || 'Could not load chat messages');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [deliveryId]
  );

  useEffect(() => {
    fetchMessages(false);

    // Ensure WebSocket is connected with latest token + listen for live pushes
    const s = connectSocket();
    const handler = (m: MaskedMessage) => {
      if (m && m.delivery_id === deliveryId) {
        setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      }
    };
    const onStatus = (ev: { deliveryId: string; status?: string }) => {
      if (ev.deliveryId === deliveryId) {
        fetchMessages(true);
      }
    };
    s.on('masked:message', handler);
    s.on('delivery:updated', onStatus);

    // Reliable 3-second sync fallback so Business & Rider ALWAYS see messages even across mobile/Wi-Fi switches
    const interval = setInterval(() => fetchMessages(true), 3000);

    return () => {
      clearInterval(interval);
      s.off('masked:message', handler);
      s.off('delivery:updated', onStatus);
    };
  }, [deliveryId, fetchMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || readOnly) return;
    setSending(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ message: MaskedMessage; phoneRedacted: boolean }>(`/comms/messages/${deliveryId}`, {
        method: 'POST',
        body: { body: text },
      });
      if (res.message) {
        setMessages((prev) => (prev.some((x) => x.id === res.message.id) ? prev : [...prev, res.message]));
      }
      setText('');
      if (res.phoneRedacted) {
        setNotice('Phone numbers are automatically masked to keep all communication safe on Coura Deliveries.');
      }
    } catch (err: any) {
      setNotice(err.message);
      if (err.message?.toLowerCase().includes('read-only')) {
        setReadOnly(true);
      }
    } finally {
      setSending(false);
    }
  };

  const handleDownloadReceipt = async () => {
    try {
      await downloadFile(`/deliveries/${deliveryId}/receipt?format=html`, `Coura-Receipt-${deliveryId}.html`);
    } catch (err: any) {
      setNotice(err.message || 'Could not download receipt');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Live Chat & Receipt - {deliveryId}</h3>
            <p className="flex items-center gap-1 text-xs text-purple-700 mt-0.5">
              <ShieldCheck className="h-3.5 w-3.5 text-orange-500" /> Rider & Business chat (personal numbers hidden)
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => fetchMessages(false)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-purple-700"
              title="Refresh messages"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Receipt & Payment Summary Card */}
        {receipt && (
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-800 flex items-center gap-1.5">
                <Receipt className="h-3.5 w-3.5 text-purple-600" /> Receipt ({receipt.deliveryId})
              </span>
              <div className="flex items-center gap-1.5">
                <StatusBadge value={receipt.status} />
                <StatusBadge value={receipt.paymentStatus || 'Unpaid'} />
              </div>
            </div>
            <div className="text-slate-700">
              <strong>{receipt.businessName}</strong> with <strong>{receipt.riderName}</strong> -{' '}
              <strong className="text-purple-800">{formatKes(receipt.amountKes)}</strong>
            </div>
            <div className="text-slate-500">
              {receipt.route} {receipt.distanceKm ? `(${receipt.distanceKm} km)` : ''} - {receipt.packageDescription}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="text-[11px] text-slate-600 flex items-center gap-1">
                {receipt.paymentStatus === 'Paid & Confirmed' && (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                )}
                <span>
                  {receipt.paymentMode === 'DIRECT_SEPARATE' ? 'Separate / Direct Pay' : 'On-App Wallet Pay'}
                  {receipt.businessPaymentRef ? ` | Ref: ${receipt.businessPaymentRef}` : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={handleDownloadReceipt}
                className="inline-flex items-center gap-1 rounded-lg bg-purple-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-purple-800"
              >
                <Download className="h-3 w-3" /> Download Receipt
              </button>
            </div>
          </div>
        )}

        {/* Messages Thread */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/40">
          {loadError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {loadError}
            </div>
          )}

          {loading && messages.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">Loading conversation...</div>
          ) : messages.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
              {readOnly
                ? 'No chat messages were sent on this archived delivery.'
                : `Start a live conversation between Business and Rider for ${deliveryId}.`}
            </div>
          ) : (
            messages.map((m) => {
              const isMine = Boolean(user && (m.sender_id === user.entityId || m.sender_role === user.role));
              const roleTag = getRoleTag(m.sender_role);
              return (
                <div key={m.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                  <div className="mb-1 flex items-center gap-1.5 text-[10px]">
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-bold ${
                        m.sender_role === 'BUSINESS'
                          ? 'bg-purple-100 text-purple-800'
                          : m.sender_role === 'RIDER'
                            ? 'bg-orange-100 text-orange-800'
                            : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {roleTag}
                    </span>
                    <span className="font-semibold text-slate-700">{m.sender_alias}</span>
                    <span className="text-slate-400">{formatMessageTime(m.created_at)}</span>
                  </div>
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-2xs break-words whitespace-pre-wrap ${
                      isMine
                        ? 'bg-purple-700 text-white rounded-br-sm'
                        : m.sender_role === 'ADMIN'
                          ? 'bg-slate-800 text-white rounded-bl-sm'
                          : 'bg-white border border-slate-200 text-slate-900 rounded-bl-sm'
                    }`}
                  >
                    {m.body}
                  </div>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        {notice && (
          <div className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">{notice}</div>
        )}

        {readOnly ? (
          <div className="border-t border-slate-200 bg-slate-50 px-5 py-3.5 flex items-center gap-2.5 text-xs text-slate-700">
            <Lock className="h-4 w-4 text-purple-700 shrink-0" />
            <span>
              <strong>Read-Only Archive:</strong> This delivery is finalized ({receipt?.status}). Chat history and receipt are preserved permanently and ready to download above.
            </span>
          </div>
        ) : (
          <form onSubmit={send} className="flex items-center gap-2 border-t border-slate-200 p-3 bg-white">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write a message to rider or business..."
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-purple-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
            >
              <Send className="h-4 w-4" /> Send
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
