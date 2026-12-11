import React from 'react';

const STATUS_STYLES: Record<string, string> = {
  Delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'In Transit': 'bg-orange-50 text-orange-700 border-orange-200',
  'In transit': 'bg-orange-50 text-orange-700 border-orange-200',
  'Order Picked': 'bg-purple-50 text-purple-700 border-purple-200',
  'Order Assigned': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Assigned: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  'Awaiting Rider Approval': 'bg-amber-50 text-amber-800 border-amber-200',
  'Pending Offer': 'bg-amber-50 text-amber-800 border-amber-200',
  'Offer Declined': 'bg-rose-50 text-rose-700 border-rose-200',
  Failed: 'bg-rose-50 text-rose-700 border-rose-200',
  Cancelled: 'bg-slate-100 text-slate-600 border-slate-200',

  Approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  'Under Review': 'bg-purple-50 text-purple-800 border-purple-200',
  'Documents Verified': 'bg-indigo-50 text-indigo-800 border-indigo-200',
  'Changes Requested': 'bg-orange-50 text-orange-800 border-orange-300',
  Verified: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Flagged: 'bg-rose-50 text-rose-700 border-rose-300',
  Rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  Suspended: 'bg-rose-100 text-rose-800 border-rose-300',

  Available: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Busy: 'bg-orange-50 text-orange-700 border-orange-200',
  Offline: 'bg-slate-100 text-slate-600 border-slate-200',

  Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Paid & Confirmed': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Business Confirmed': 'bg-purple-50 text-purple-800 border-purple-200',
  'Rider Confirmed': 'bg-orange-50 text-orange-800 border-orange-200',
  Unpaid: 'bg-amber-50 text-amber-800 border-amber-200',
  Confirmed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Open: 'bg-amber-50 text-amber-800 border-amber-200',
  Resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'In Progress': 'bg-orange-50 text-orange-700 border-orange-200',

  Published: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Scheduled: 'bg-purple-50 text-purple-700 border-purple-200',
  Draft: 'bg-slate-100 text-slate-600 border-slate-200',
  Active: 'bg-purple-50 text-purple-700 border-purple-200',
  Planned: 'bg-orange-50 text-orange-700 border-orange-200',

  'Auto-allocated': 'bg-purple-50 text-purple-700 border-purple-200',
  'Business-selected': 'bg-orange-50 text-orange-700 border-orange-200',
  'Admin-assigned': 'bg-slate-100 text-slate-700 border-slate-300',
};

export function StatusBadge({ value, className = '' }: { value: string; className?: string }) {
  const style = STATUS_STYLES[value] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${style} ${className}`}>
      {(value === 'Available' || value === 'In Transit' || value === 'In transit') && (
        <span className={`h-1.5 w-1.5 rounded-full ${value === 'Available' ? 'bg-emerald-500' : 'bg-orange-500 animate-pulse'}`} />
      )}
      {value}
    </span>
  );
}
