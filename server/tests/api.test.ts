import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const testDbPath = path.join(os.tmpdir(), `coura-deliveries-v3-test-${Date.now()}.db`);
process.env.DB_PATH = testDbPath;

import { createApp } from '../src/index';
import { closeDb } from '../src/db/database';

let server: http.Server;
let baseUrl: string;

async function api(endpoint: string, options: { method?: string; token?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${baseUrl}/api${endpoint}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function loginAs(email: string): Promise<{ token: string; user: any }> {
  const res = await api('/auth/login', { method: 'POST', body: { email, password: 'password123' } });
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.data)}`);
  return res.data;
}

describe('Coura Deliveries Platform - Onboarding Workflow, RBAC & Delivery Flow Tests', () => {
  before(async () => {
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address();
    assert(addr && typeof addr !== 'string');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    closeDb();
    try {
      fs.unlinkSync(testDbPath);
    } catch {
      // ignore
    }
  });

  it('reconciles lean dataset across Glow by Bee, Naicomm & Savannah Roasters + sector breakdown', async () => {
    const { token: biancaToken } = await loginAs('bianca@couradeliveries.co.ke');
    const dash = await api('/admin/dashboard', { token: biancaToken });
    assert.equal(dash.status, 200);
    assert.equal(dash.data.kpis.approvedRiders, 4);
    assert.equal(dash.data.kpis.approvedBusinesses, 3);
    assert.equal(dash.data.kpis.deliveriesLogged, 12);
    assert.equal(dash.data.kpis.completedDeliveries, 8);
    assert.equal(dash.data.kpis.totalEligibleEarnings, 2700);
    assert.equal(dash.data.kpis.totalCompanyCommission, 405);
    assert.equal(dash.data.kpis.totalRiderNet, 2295);
    assert(dash.data.sectorBreakdown.length === 3);

    const settlements = await api('/finance/settlements', { token: biancaToken });
    assert.equal(settlements.status, 200);
    assert.equal(settlements.data.reconciliation.status, 'OK');
  });

  it('enforces Coura HQ RBAC across Bianca, Branham & Patricia departments', async () => {
    const bianca = await loginAs('bianca@couradeliveries.co.ke');
    const branham = await loginAs('branham@couradeliveries.co.ke');
    const patricia = await loginAs('patricia@couradeliveries.co.ke');

    assert.equal((await api('/admin/technical-status', { token: bianca.token })).status, 200);
    assert.equal((await api('/admin/finance-overview', { token: branham.token })).data.accessLevel, 'DETAILED');
    assert.equal((await api('/admin/technical-status', { token: branham.token })).status, 403);

    const patFin = await api('/admin/finance-overview', { token: patricia.token });
    assert.equal(patFin.data.accessLevel, 'OVERVIEW_ONLY');
    assert.equal(patFin.data.detailedRiderCommissions, null);
    assert.equal((await api('/finance/ledger', { token: patricia.token })).status, 403);
    assert.equal((await api('/admin/social-media', { token: patricia.token })).status, 200);
  });

  it('enforces document upload limits & mandatory document verification gate in onboarding workflow', async () => {
    const patricia = await loginAs('patricia@couradeliveries.co.ke');
    const bianca = await loginAs('bianca@couradeliveries.co.ke');

    // 1. Rejects > 2 MB file upload on business registration
    const hugeUpload = await api('/auth/register-business', {
      method: 'POST',
      body: {
        email: 'oversized@test.co.ke',
        password: 'password123',
        businessName: 'Big File Store',
        category: 'Retail & E-Commerce',
        contactPerson: 'Jane Doe',
        phone: '+254712000999',
        businessRegNo: 'BN-2026-0001',
        kraPin: 'P051999999X',
        area: 'Nairobi - CBD',
        pickupAddress: 'Moi Ave, CBD',
        documents: [
          {
            docType: 'Business Registration Certificate',
            fileName: 'huge.pdf',
            mimeType: 'application/pdf',
            fileSizeBytes: 3 * 1024 * 1024, // 3 MB > 2 MB limit
            dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK',
          },
        ],
      },
    });
    assert.equal(hugeUpload.status, 400);

    // 2. Onboarding Workflow Gate: Cannot approve Jane Doe Essentials (BUS-004) BEFORE verifying its Business Reg Certificate!
    const premApprove = await api('/admin/onboarding/BUSINESS/BUS-004/decision', {
      method: 'POST',
      token: patricia.token,
      body: { action: 'APPROVE', notes: 'Trying early approval' },
    });
    assert.equal(premApprove.status, 400);

    // 3. Patricia inspects dossier, verifies Business Registration Certificate, then approves BUS-004!
    const dossier = await api('/admin/onboarding/BUSINESS/BUS-004', { token: patricia.token });
    assert.equal(dossier.status, 200);
    const certDoc = dossier.data.documents.find((d: any) => d.doc_type === 'Business Registration Certificate');
    assert(certDoc);
    const vDoc = await api(`/admin/onboarding/documents/${certDoc.id}`, {
      method: 'PATCH',
      token: patricia.token,
      body: { verification_status: 'Verified', reviewer_note: 'BRS certificate authentic' },
    });
    assert.equal(vDoc.status, 200);

    const approveBiz = await api('/admin/onboarding/BUSINESS/BUS-004/decision', {
      method: 'POST',
      token: patricia.token,
      body: { action: 'APPROVE', notes: 'Verified and activated' },
    });
    assert.equal(approveBiz.status, 200);
    assert.equal(approveBiz.data.status, 'Approved');

    // 4. Patricia is blocked from Rider KYC (403); Bianca verifies both Driving Licence & National ID for John Doe (RID-005)
    assert.equal((await api('/admin/onboarding/RIDER/RID-005', { token: patricia.token })).status, 403);
    const rDossier = await api('/admin/onboarding/RIDER/RID-005', { token: bianca.token });
    assert.equal(rDossier.status, 200);
    for (const d of rDossier.data.documents) {
      await api(`/admin/onboarding/documents/${d.id}`, {
        method: 'PATCH',
        token: bianca.token,
        body: { verification_status: 'Verified', reviewer_note: 'KYC verified' },
      });
    }
    const approveRider = await api('/admin/onboarding/RIDER/RID-005/decision', {
      method: 'POST',
      token: bianca.token,
      body: { action: 'APPROVE', notes: 'All KYC documents verified' },
    });
    assert.equal(approveRider.status, 200);
    assert.equal(approveRider.data.status, 'Approved');
  });

  it('runs full 5-step delivery flow and enforces Read-Only Chat Lock once Delivered', async () => {
    const biz = await loginAs('orders@glowbybee.co.ke');
    const kelvin = await loginAs('kelvin.o@riders.couradeliveries.co.ke'); // RID-003 Available
    const amina = await loginAs('amina.h@riders.couradeliveries.co.ke'); // RID-004 Available

    const created = await api('/deliveries', {
      method: 'POST',
      token: biz.token,
      body: {
        pickupArea: 'Nairobi - Kilimani',
        pickupAddress: 'Adlife Plaza, Kilimani',
        dropoffArea: 'Nairobi - Westlands',
        dropoffAddress: 'Sarit Centre, Westlands',
        packageDescription: 'Glow by Bee Serum Box',
        packageWeightKg: 1.2,
        riderEarningsKes: 400,
        allocationMode: 'Business-selected',
        preferredRiderId: 'RID-003',
      },
    });
    assert.equal(created.status, 201);
    const delId = created.data.delivery.delivery_id;
    assert.equal(created.data.delivery.status, 'Awaiting Rider Approval');

    // Decline -> GPS Fallback -> Accept -> Order Assigned -> Order Picked -> In Transit -> Delivered
    await api(`/deliveries/${delId}/respond`, { method: 'POST', token: kelvin.token, body: { decision: 'Decline', reason: 'Busy' } });
    await api(`/deliveries/${delId}/fallback`, { method: 'POST', token: biz.token, body: { mode: 'Auto-allocated' } });
    const acc = await api(`/deliveries/${delId}/respond`, { method: 'POST', token: amina.token, body: { decision: 'Accept' } });
    assert.equal(acc.data.delivery.status, 'Order Assigned');

    assert.equal((await api(`/comms/messages/${delId}`, { method: 'POST', token: biz.token, body: { body: 'Ready at counter!' } })).status, 201);
    assert.equal((await api(`/deliveries/${delId}/pickup`, { method: 'POST', token: amina.token })).data.delivery.status, 'Order Picked');
    assert.equal((await api(`/deliveries/${delId}/transit`, { method: 'POST', token: amina.token })).data.delivery.status, 'In Transit');
    assert.equal((await api(`/deliveries/${delId}/complete`, { method: 'POST', token: amina.token, body: { recipientSignedBy: 'Reception' } })).data.delivery.status, 'Delivered');

    // Strictly Read-Only after Delivered
    assert.equal((await api(`/comms/messages/${delId}`, { token: biz.token })).data.readOnly, true);
    assert.equal((await api(`/comms/messages/${delId}`, { method: 'POST', token: biz.token, body: { body: 'Late message' } })).status, 403);
  });

  it('enforces Admin distance pricing model, Nairobi & Environs pickup, and deliver-anywhere app-decided prices', async () => {
    const bianca = await loginAs('bianca@couradeliveries.co.ke');
    const biz = await loginAs('orders@glowbybee.co.ke');

    // 1. Admin updates distance pricing model to custom tiers + extra per-km
    const upd = await api('/admin/pricing-model', {
      method: 'PUT',
      token: bianca.token,
      body: {
        pricing_mode: 'TIERED',
        base_fee_kes: 180,
        included_km: 3,
        per_km_rate_kes: 40,
        beyond_max_tier_per_km_kes: 30,
        minimum_fee_kes: 150,
        rounding_step_kes: 10,
        weight_free_limit_kg: 5,
        extra_kg_rate_kes: 20,
        road_distance_factor: 1.25,
        pickup_max_radius_km: 55,
        tiers: [
          { label: 'Short Hop (0 - 5 km)', min_km: 0, max_km: 5, price_kes: 200 },
          { label: 'City Wide (5 - 15 km)', min_km: 5, max_km: 15, price_kes: 400 },
          { label: 'Environs (15 - 35 km)', min_km: 15, max_km: 35, price_kes: 750 },
        ],
      },
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.data.tiers.length, 3);

    // 2. Pickup OUTSIDE Nairobi & Environs (Mombasa) must be rejected
    const badPickup = await api('/deliveries', {
      method: 'POST',
      token: biz.token,
      body: {
        pickupArea: 'Mombasa City',
        pickupAddress: 'Nyali Centre, Mombasa',
        pickupLat: -4.0435,
        pickupLng: 39.6682,
        dropoffArea: 'Nakuru City',
        dropoffAddress: 'Westside Mall, Nakuru',
        packageDescription: 'Out of pickup zone test',
        packageWeightKg: 2,
        allocationMode: 'Auto-allocated',
      },
    });
    assert.equal(badPickup.status, 400);

    // 3. Pickup in Nairobi Environs (Ruaka) -> Dropoff ANYWHERE (Nakuru) succeeds with App-Decided Price
    const quoteRes = await api('/deliveries/quote', {
      method: 'POST',
      token: biz.token,
      body: {
        pickupArea: 'Ruaka, Kiambu (Environs)',
        pickupAddress: 'Two Rivers / Ruaka Rd',
        dropoffArea: 'Nakuru City',
        dropoffAddress: 'Westside Mall, Kenyatta Ave Nakuru',
        weightKg: 2,
      },
    });
    assert.equal(quoteRes.status, 200);
    assert.equal(quoteRes.data.pickupWithinEnvirons, true);
    assert.ok(quoteRes.data.distanceKm > 100);
    assert.ok(quoteRes.data.finalPriceKes > 2000);

    // Even if client sends a tampered riderEarningsKes=50, server enforces the App-Decided distance price!
    const delRes = await api('/deliveries', {
      method: 'POST',
      token: biz.token,
      body: {
        pickupArea: 'Ruaka, Kiambu (Environs)',
        pickupAddress: 'Two Rivers / Ruaka Rd',
        dropoffArea: 'Nakuru City',
        dropoffAddress: 'Westside Mall, Kenyatta Ave Nakuru',
        packageDescription: 'Nationwide Cosmetics Box',
        packageWeightKg: 2,
        riderEarningsKes: 50,
        allocationMode: 'Auto-allocated',
      },
    });
    assert.equal(delRes.status, 201);
    assert.equal(delRes.data.delivery.rider_earnings, quoteRes.data.finalPriceKes);
    assert.equal(delRes.data.delivery.distance_km, quoteRes.data.distanceKm);
  });

  it('audits Admin staff creation (optional email + custom perms), first-login password change, disable/delete accounts, and app download', async () => {
    const bianca = await loginAs('bianca@couradeliveries.co.ke');

    // 1. Admin creates staff account WITHOUT email (optional email) & custom department selection
    const createdStaff = await api('/admin/staff', {
      method: 'POST',
      token: bianca.token,
      body: {
        fullName: 'Faith Njeri',
        username: 'faith.social',
        department: 'Social Media',
        jobTitle: 'Social Media Specialist',
        temporaryPassword: 'TempPass123',
        requirePasswordChange: true,
        permissions: {
          canViewOverview: true,
          canViewInsights: false,
          canManageDispatch: false,
          canOnboardBusinesses: false,
          canManageRiders: false,
          canViewFinanceSummary: false,
          canViewFinanceDetailed: false,
          canApproveSettlements: false,
          canManageSocialMedia: true,
          canManageMarketingSeo: false,
          canManageResearch: false,
          canManageTechnical: false,
          canViewAuditLogs: false,
        },
      },
    });
    assert.equal(createdStaff.status, 201);
    assert.equal(createdStaff.data.credentials.username, 'faith.social');
    assert.equal(createdStaff.data.credentials.email, null);

    // 2. Staff logs in by USERNAME, sees mustChangePassword=true, gets exact department access
    const faithLogin = await api('/auth/login', {
      method: 'POST',
      body: { identifier: 'faith.social', password: 'TempPass123' },
    });
    assert.equal(faithLogin.status, 200);
    assert.equal(faithLogin.data.user.mustChangePassword, true);
    assert.equal((await api('/admin/social-media', { token: faithLogin.data.token })).status, 200);
    assert.equal((await api('/finance/ledger', { token: faithLogin.data.token })).status, 403);

    // 3. Staff changes password on first login -> mustChangePassword becomes false
    const pwChange = await api('/auth/change-password', {
      method: 'POST',
      token: faithLogin.data.token,
      body: { currentPassword: 'TempPass123', newPassword: 'MyPrivatePassword2026' },
    });
    assert.equal(pwChange.status, 200);
    const faithReLogin = await api('/auth/login', {
      method: 'POST',
      body: { identifier: 'faith.social', password: 'MyPrivatePassword2026' },
    });
    assert.equal(faithReLogin.status, 200);
    assert.equal(faithReLogin.data.user.mustChangePassword, false);

    // 4. Admin disables business BUS-003 -> login blocked (403) -> re-enables -> login works (200)
    const disableBiz = await api('/admin/businesses/BUS-003/toggle-active', {
      method: 'POST',
      token: bianca.token,
      body: { active: false },
    });
    assert.equal(disableBiz.status, 200);
    const blockedLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'hello@savannahroasters.co.ke', password: 'password123' },
    });
    assert.equal(blockedLogin.status, 403);

    const enableBiz = await api('/admin/businesses/BUS-003/toggle-active', {
      method: 'POST',
      token: bianca.token,
      body: { active: true },
    });
    assert.equal(enableBiz.status, 200);
    const restoredLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'hello@savannahroasters.co.ke', password: 'password123' },
    });
    assert.equal(restoredLogin.status, 200);

    // 5. Admin permanently deletes pending rider RID-005 -> login fails & gone from registry
    const delRider = await api('/admin/riders/RID-005', {
      method: 'DELETE',
      token: bianca.token,
    });
    assert.equal(delRider.status, 200);
    const deletedLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'johndoe@riders.couradeliveries.co.ke', password: 'password123' },
    });
    assert.equal(deletedLogin.status, 401);

    // 6. App download shortcut & app-info endpoints work cleanly
    const appInfo = await api('/public/app-info');
    assert.equal(appInfo.status, 200);
    assert.equal(appInfo.data.pwaReady, true);
    const dlResp = await fetch(`${baseUrl}/api/public/download-app?platform=windows`);
    assert.equal(dlResp.status, 200);
    const dlText = await dlResp.text();
    assert.ok(dlText.includes('[InternetShortcut]'));
  });

  it('audits Business-Rider messaging, dual-confirmed pay-upon-delivery, rider wallet withdrawals, direct-pay commission remittance, and downloadable receipts/statements', async () => {
    const biz = await loginAs('hello@savannahroasters.co.ke'); // BUS-003 (owns DEL-0012 In Transit)
    const rider = await loginAs('samuel.k@riders.couradeliveries.co.ke'); // RID-001 (assigned to DEL-0012)

    // 1. Bidirectional live chat between Business and Rider on DEL-0012
    const m1 = await api('/comms/messages/DEL-0012', {
      method: 'POST',
      token: biz.token,
      body: { body: 'Please confirm once you reach the dropoff gate.' },
    });
    assert.equal(m1.status, 201);
    const m2 = await api('/comms/messages/DEL-0012', {
      method: 'POST',
      token: rider.token,
      body: { body: 'Arriving at the gate now, will handover in 2 minutes!' },
    });
    assert.equal(m2.status, 201);

    const riderThread = await api('/comms/messages/DEL-0012', { token: rider.token });
    assert.equal(riderThread.status, 200);
    assert.ok(riderThread.data.messages.some((m: any) => m.body.includes('reach the dropoff gate')));
    assert.ok(riderThread.data.messages.some((m: any) => m.body.includes('handover in 2 minutes')));

    // 2. Rider marks DEL-0012 Delivered with ON_APP_WALLET + riderPaymentConfirmed
    const completeRes = await api('/deliveries/DEL-0012/complete', {
      method: 'POST',
      token: rider.token,
      body: { recipientSignedBy: 'Gate Guard', paymentMode: 'ON_APP_WALLET', riderPaymentConfirmed: true },
    });
    assert.equal(completeRes.status, 200);
    assert.equal(completeRes.data.delivery.payment_status, 'Rider Confirmed');

    // Business confirms payment upon delivery -> Dual Confirmed -> Credits Rider In-App Wallet!
    const bizConfirm = await api('/deliveries/DEL-0012/confirm-payment', {
      method: 'POST',
      token: biz.token,
      body: { paymentMode: 'ON_APP_WALLET', paymentRef: 'SLK99812AA' },
    });
    assert.equal(bizConfirm.status, 200);
    assert.equal(bizConfirm.data.paymentStatus, 'Paid & Confirmed');
    assert.equal(bizConfirm.data.walletCredited, true);

    // 3. Rider withdraws funds from On-App Wallet to M-Pesa
    const earningsBefore = await api('/rider/earnings', { token: rider.token });
    assert.equal(earningsBefore.status, 200);
    const availBefore = earningsBefore.data.wallet.walletAvailableKes;
    assert.ok(availBefore >= 200);

    const wd = await api('/rider/withdraw', {
      method: 'POST',
      token: rider.token,
      body: { amountKes: 200 },
    });
    assert.equal(wd.status, 201);
    assert.ok(wd.data.reference.startsWith('COURA-WD-'));
    assert.equal(wd.data.wallet.walletAvailableKes, Math.round((availBefore - 200) * 100) / 100);

    // 4. Rider switches payout preference to DIRECT_SEPARATE and remits commission (if any due on RID-003/RID-001)
    const pref = await api('/rider/payout-preference', {
      method: 'PATCH',
      token: rider.token,
      body: { payoutPreference: 'DIRECT_SEPARATE' },
    });
    assert.equal(pref.status, 200);
    assert.equal(pref.data.payoutPreference, 'DIRECT_SEPARATE');

    const kelvin = await loginAs('kelvin.o@riders.couradeliveries.co.ke'); // RID-003 has seeded DIRECT_SEPARATE delivered orders
    const kelvinEarn = await api('/rider/earnings', { token: kelvin.token });
    const commDue = kelvinEarn.data.wallet.separateCommissionDueKes;
    assert.ok(commDue > 0);
    const remit = await api('/rider/remit-commission', {
      method: 'POST',
      token: kelvin.token,
      body: { amountKes: commDue, mpesaReference: 'PAYBILL9911A' },
    });
    assert.equal(remit.status, 201);
    assert.equal(remit.data.wallet.separateCommissionDueKes, 0);

    // 5. Downloadable Official Receipts & Statements for BOTH Business and Rider
    const bizReceiptHtml = await fetch(`${baseUrl}/api/deliveries/DEL-0012/receipt?format=html`, {
      headers: { Authorization: `Bearer ${biz.token}` },
    });
    assert.equal(bizReceiptHtml.status, 200);
    const bizReceiptText = await bizReceiptHtml.text();
    assert.ok(bizReceiptText.includes('Paid &amp; Confirmed') || bizReceiptText.includes('SLK99812AA'));

    const bizStmtCsv = await fetch(`${baseUrl}/api/business/statements/download?format=csv`, {
      headers: { Authorization: `Bearer ${biz.token}` },
    });
    assert.equal(bizStmtCsv.status, 200);
    assert.ok((await bizStmtCsv.text()).includes('DEL-0012'));

    const riderStmtHtml = await fetch(`${baseUrl}/api/rider/statements/download?format=html`, {
      headers: { Authorization: `Bearer ${rider.token}` },
    });
    assert.equal(riderStmtHtml.status, 200);
    assert.ok((await riderStmtHtml.text()).includes('Rider Earnings'));
  });
});
