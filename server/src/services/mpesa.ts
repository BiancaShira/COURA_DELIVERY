import crypto from 'node:crypto';

export interface MpesaSimulationResult {
  success: boolean;
  mpesaReference: string;
  channel: string;
  timestamp: string;
  maskedPhone: string;
  amountKes: number;
  message: string;
}

export function maskPhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '07•• ••• •••';
  const last3 = digits.slice(-3);
  return `07•• ••• ${last3}`;
}

export function simulateMpesaTransaction(params: {
  phone: string;
  amountKes: number;
  direction: 'Company->Rider' | 'Rider->Company';
  periodCode: string;
  riderId: string;
}): MpesaSimulationResult {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = crypto.randomBytes(7);
  for (let i = 0; i < 7; i++) {
    suffix += chars[bytes[i] % chars.length];
  }
  const ref = `MPX${suffix}`;
  const channel = params.direction === 'Company->Rider' ? 'M-Pesa B2C Disbursement' : 'M-Pesa Paybill Remittance';
  return {
    success: true,
    mpesaReference: ref,
    channel,
    timestamp: new Date().toISOString(),
    maskedPhone: maskPhoneNumber(params.phone),
    amountKes: params.amountKes,
    message: `${channel} of KES ${params.amountKes.toLocaleString()} for ${params.riderId} (${params.periodCode}) confirmed. Ref: ${ref}`,
  };
}
