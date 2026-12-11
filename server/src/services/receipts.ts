function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeCsv(val: unknown): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function formatKesPlain(amount: number | null | undefined): string {
  const n = Number(amount ?? 0);
  return `KES ${n.toLocaleString('en-KE', { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

export function buildDeliveryReceiptHtml(d: Record<string, any>, viewerRole: string): string {
  const showCommission = viewerRole !== 'BUSINESS';
  const modeLabel =
    d.payment_mode === 'DIRECT_SEPARATE'
      ? 'Paid Directly / Separately (Rider Remits Commission)'
      : 'Paid via Coura App Wallet (Commission Deducted Automatically)';
  const receiptNo = `RCPT-${d.delivery_id}-${String(d.delivery_date || '').replace(/-/g, '')}`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Coura Deliveries Payment Receipt - ${escapeHtml(d.delivery_id)}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 28px; }
    .card { max-width: 720px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(15,23,42,0.06); }
    .header { background: linear-gradient(135deg, #6d28d9, #f97316); color: #fff; padding: 24px 28px; display: flex; justify-content: space-between; align-items: center; }
    .brand { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
    .sub { font-size: 12px; opacity: 0.9; margin-top: 3px; }
    .badge { background: rgba(255,255,255,0.2); border: 1px solid rgba(255,255,255,0.35); padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; }
    .body { padding: 24px 28px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 20px; }
    .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; font-size: 12px; }
    .box .lbl { color: #64748b; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; }
    .box .val { font-weight: 700; color: #0f172a; margin-top: 4px; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
    th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; }
    th { background: #f8fafc; color: #475569; font-size: 11px; text-transform: uppercase; }
    .right { text-align: right; }
    .total-row td { font-weight: 800; font-size: 15px; color: #5b21b6; background: #faf5ff; }
    .confirm-strip { margin-top: 18px; padding: 12px 14px; border-radius: 10px; background: #ecfdf5; border: 1px solid #a7f3d0; font-size: 12px; color: #065f46; }
    .footer { padding: 16px 28px; background: #f8fafc; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: #64748b; }
    .print-btn { background: #6d28d9; color: #fff; border: none; border-radius: 8px; padding: 8px 14px; font-size: 12px; font-weight: 700; cursor: pointer; }
    @media print { body { background: #fff; padding: 0; } .print-btn { display: none; } .card { box-shadow: none; border: none; } }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div>
        <div class="brand">COURA DELIVERIES</div>
        <div class="sub">Official Delivery & Payment Receipt - Nairobi Hub</div>
      </div>
      <div class="badge">${escapeHtml(d.payment_status || 'Unpaid')}</div>
    </div>
    <div class="body">
      <div class="grid">
        <div class="box">
          <div class="lbl">Receipt & Delivery ID</div>
          <div class="val">${escapeHtml(receiptNo)}</div>
          <div style="color:#475569;margin-top:2px;">Order: ${escapeHtml(d.delivery_id)} | Date: ${escapeHtml(d.delivery_date)}</div>
        </div>
        <div class="box">
          <div class="lbl">Delivery Status</div>
          <div class="val">${escapeHtml(d.status)}</div>
          <div style="color:#475569;margin-top:2px;">Delivered: ${escapeHtml(d.delivered_at || 'In Progress')}</div>
        </div>
        <div class="box">
          <div class="lbl">Business Partner</div>
          <div class="val">${escapeHtml(d.business_name)} (${escapeHtml(d.business_id)})</div>
          <div style="color:#475569;margin-top:2px;">Pickup: ${escapeHtml(d.pickup_area)} - ${escapeHtml(d.pickup_address)}</div>
        </div>
        <div class="box">
          <div class="lbl">Coura Rider</div>
          <div class="val">${escapeHtml(d.rider_name || 'Unassigned')} ${d.rider_id ? `(${escapeHtml(d.rider_id)})` : ''}</div>
          <div style="color:#475569;margin-top:2px;">Dropoff: ${escapeHtml(d.dropoff_area)} - ${escapeHtml(d.dropoff_address)}</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>Item / Service Description</th>
            <th>Details</th>
            <th class="right">Amount (KES)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>${escapeHtml(d.package_description)}</strong></td>
            <td>GPS Distance: ${escapeHtml(d.distance_km || 0)} km | Weight: ${escapeHtml(d.package_weight_kg || 1.5)} kg</td>
            <td class="right">${formatKesPlain(d.rider_earnings)}</td>
          </tr>
          <tr>
            <td>Payment Mode</td>
            <td colspan="2">${escapeHtml(modeLabel)}</td>
          </tr>
          ${
            showCommission
              ? `
          <tr>
            <td>Coura Company Commission (${(Number(d.commission_rate_snapshot || 0.15) * 100).toFixed(1)}%)</td>
            <td>${d.payment_mode === 'ON_APP_WALLET' ? 'Deducted on App Wallet' : d.commission_remitted ? 'Remitted to Coura' : 'Due for Remittance'}</td>
            <td class="right">-${formatKesPlain(d.company_commission)}</td>
          </tr>
          <tr class="total-row">
            <td colspan="2">Rider Net Payout</td>
            <td class="right">${formatKesPlain(d.rider_net)}</td>
          </tr>`
              : `
          <tr class="total-row">
            <td colspan="2">Total Delivery Payment</td>
            <td class="right">${formatKesPlain(d.rider_earnings)}</td>
          </tr>`
          }
        </tbody>
      </table>

      <div class="confirm-strip">
        <strong>Pay-Upon-Delivery Dual Confirmation:</strong><br/>
        Business Confirmed Paid: <strong>${d.business_payment_confirmed ? `YES (${escapeHtml(d.business_payment_confirmed_at || 'Confirmed')})` : 'Pending'}</strong>
        ${d.business_payment_ref ? ` | Ref: <strong>${escapeHtml(d.business_payment_ref)}</strong>` : ''}<br/>
        Rider Confirmed Received: <strong>${d.rider_payment_confirmed ? `YES (${escapeHtml(d.rider_payment_confirmed_at || 'Confirmed')})` : 'Pending'}</strong>
      </div>
    </div>
    <div class="footer">
      <span>Generated by Coura Deliveries Platform on ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC</span>
      <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
    </div>
  </div>
</body>
</html>`;
}

export function buildStatementCsv(headers: string[], rows: Array<Array<unknown>>): string {
  return [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join('\r\n');
}

export function buildStatementHtml(params: {
  title: string;
  subtitle: string;
  accountName: string;
  accountId: string;
  kpis: Array<{ label: string; value: string }>;
  headers: string[];
  rows: Array<Array<unknown>>;
}): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(params.title)} - ${escapeHtml(params.accountName)}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 24px; }
    .sheet { max-width: 1020px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; }
    .top { background: linear-gradient(135deg, #5b21b6, #f97316); color: #fff; padding: 22px 26px; display: flex; justify-content: space-between; align-items: center; }
    .top h1 { margin: 0; font-size: 20px; }
    .top p { margin: 4px 0 0; font-size: 12px; opacity: 0.9; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; padding: 20px 26px; background: #faf5ff; border-bottom: 1px solid #e9d5ff; }
    .kpi { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; }
    .kpi .l { font-size: 11px; color: #64748b; }
    .kpi .v { font-size: 17px; font-weight: 800; color: #1e293b; margin-top: 4px; }
    .tbl-wrap { padding: 20px 26px; overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { text-align: left; padding: 9px 10px; border-bottom: 1px solid #e2e8f0; }
    th { background: #f8fafc; color: #475569; font-size: 11px; text-transform: uppercase; }
    .foot { padding: 14px 26px; background: #f8fafc; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; font-size: 11px; color: #64748b; }
    .btn { background: #6d28d9; color: #fff; border: none; border-radius: 8px; padding: 8px 14px; font-size: 12px; font-weight: 700; cursor: pointer; }
    @media print { body { background: #fff; padding: 0; } .btn { display: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="top">
      <div>
        <h1>COURA DELIVERIES - ${escapeHtml(params.title)}</h1>
        <p>${escapeHtml(params.subtitle)} | ${escapeHtml(params.accountName)} (${escapeHtml(params.accountId)})</p>
      </div>
      <button class="btn" onclick="window.print()">Print / Save PDF</button>
    </div>
    <div class="kpis">
      ${params.kpis.map((k) => `<div class="kpi"><div class="l">${escapeHtml(k.label)}</div><div class="v">${escapeHtml(k.value)}</div></div>`).join('')}
    </div>
    <div class="tbl-wrap">
      <table>
        <thead><tr>${params.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
        <tbody>
          ${params.rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}
        </tbody>
      </table>
    </div>
    <div class="foot">
      <span>Official Coura Deliveries Statement of Payment</span>
      <span>Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC</span>
    </div>
  </div>
</body>
</html>`;
}
