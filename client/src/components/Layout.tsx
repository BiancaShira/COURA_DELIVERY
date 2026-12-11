import React, { useState } from 'react';
import { NavLink, useNavigate, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  Sparkles,
  Map,
  Users,
  BookOpen,
  Wallet,
  Sliders,
  ShieldCheck,
  PackagePlus,
  Search,
  Truck,
  FileText,
  Bike,
  LogOut,
  Menu,
  X,
  Compass,
  Share2,
  Megaphone,
  TrendingUp,
  Cpu,
  Home,
  Route,
  UserCog,
  KeyRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { isHqRole } from '../types';
import { NotificationBell } from './NotificationBell';
import { StatusBadge } from './StatusBadge';

interface NavItem {
  to: string;
  label: string;
  icon: React.FC<{ className?: string }>;
}

const BUSINESS_NAV: NavItem[] = [
  { to: '/business/dashboard', label: 'Business Overview', icon: LayoutDashboard },
  { to: '/business/directory', label: 'Locate Registered Riders', icon: Search },
  { to: '/business/request', label: 'Request Delivery', icon: PackagePlus },
  { to: '/business/deliveries', label: 'Deliveries & Live Chat', icon: Truck },
  { to: '/business/statements', label: 'Statements & Support', icon: FileText },
];

const RIDER_NAV: NavItem[] = [
  { to: '/rider/home', label: 'Dispatch & Offers', icon: Bike },
  { to: '/rider/active', label: 'Active Delivery Flow', icon: Compass },
  { to: '/rider/earnings', label: 'Earnings & Statements', icon: Wallet },
];

export function Layout({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [globalToast, setGlobalToast] = useState<string | null>(null);

  const forcedPwChange = Boolean(user?.mustChangePassword);
  const showPwModal = forcedPwChange || pwModalOpen;

  const submitPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (pwForm.newPassword.length < 6) {
      setPwError('New password must be at least 6 characters long.');
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwError('New password and confirmation do not match.');
      return;
    }
    setPwSaving(true);
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: { currentPassword: pwForm.currentPassword, newPassword: pwForm.newPassword },
      });
      // Immediately clear form, close modal, refresh user state, and show floating toast!
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPwModalOpen(false);
      await refreshUser();
      setGlobalToast('Password updated securely!');
      setTimeout(() => setGlobalToast(null), 4000);
    } catch (err: any) {
      setPwError(err.message);
    } finally {
      setPwSaving(false);
    }
  };

  const buildHqNav = (): NavItem[] => {
    const p = user?.permissions;
    const items: NavItem[] = [{ to: '/admin/dashboard', label: 'HQ Overview', icon: LayoutDashboard }];
    if (p?.canViewInsights) items.push({ to: '/admin/insights', label: 'Company Insights', icon: Sparkles });
    if (p?.canViewFinanceSummary) {
      items.push({
        to: '/admin/finance',
        label: p.canViewFinanceDetailed ? 'Finance & Expansion' : 'Finance Overview',
        icon: TrendingUp,
      });
    }
    if (p?.canManageSocialMedia) items.push({ to: '/admin/social-media', label: 'Social Media Dept', icon: Share2 });
    if (p?.canManageMarketingSeo) {
      items.push({
        to: '/admin/marketing-seo',
        label: p.canManageResearch ? 'SEO, Marketing & Research' : 'SEO & Marketing',
        icon: Megaphone,
      });
    }
    if (p?.canManageDispatch) items.push({ to: '/admin/dispatch', label: 'Live Dispatch & Map', icon: Map });
    if (p?.canOnboardBusinesses || p?.canManageRiders) {
      items.push({
        to: '/admin/registry',
        label: p.canManageRiders ? 'Registry & Approvals' : 'Business Onboarding',
        icon: Users,
      });
    }
    if (p?.canViewFinanceDetailed) {
      items.push({ to: '/admin/pricing', label: 'Distance Pricing Model', icon: Route });
      items.push({ to: '/admin/ledger', label: 'Commission Ledger', icon: BookOpen });
      items.push({ to: '/admin/settlements', label: 'Settlements & M-Pesa', icon: Wallet });
      items.push({ to: '/admin/config', label: 'Decisions & Projections', icon: Sliders });
    }
    if (user?.role === 'ADMIN') items.push({ to: '/admin/staff', label: 'Staff & Access Control', icon: UserCog });
    if (p?.canManageTechnical) items.push({ to: '/admin/technical', label: 'Tech & Owner Controls', icon: Cpu });
    if (p?.canViewAuditLogs) items.push({ to: '/admin/audit', label: 'Audit Trail & Support', icon: ShieldCheck });
    return items;
  };

  const navItems = isHqRole(user?.role) ? buildHqNav() : user?.role === 'BUSINESS' ? BUSINESS_NAV : RIDER_NAV;
  const roleLabel =
    user?.role === 'ADMIN'
      ? 'Coura Admin & Tech'
      : user?.role === 'STAFF_BRANHAM'
        ? 'Marketing, Research & Finance'
        : user?.role === 'STAFF_PATRICIA'
          ? 'Social, Sales & Onboarding'
          : user?.role === 'STAFF_CUSTOM'
            ? user?.department || 'Coura HQ Staff'
            : user?.role === 'BUSINESS'
              ? 'Registered Business'
              : 'Coura Rider';

  const handleLogout = () => {
    const wasHq = isHqRole(user?.role);
    logout();
    navigate(wasHq ? '/coura-hq' : '/');
  };

  return (
    <div className="min-h-screen bg-slate-50/80 flex">
      {/* Crisp White Sidebar with Tasteful Purple & Orange Accents */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 transform bg-white border-r border-slate-200 text-slate-800 transition-transform duration-200 lg:static lg:translate-x-0 flex flex-col ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-purple-700 to-orange-500 text-white font-black text-sm shadow-sm">
              CD
            </div>
            <div>
              <div className="text-sm font-extrabold tracking-tight text-slate-900">Coura Deliveries</div>
              <div className="text-[11px] font-semibold text-orange-600">{roleLabel}</div>
            </div>
          </Link>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden text-slate-400 hover:text-slate-700">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                    isActive
                      ? 'bg-purple-50 text-purple-800 font-semibold border border-purple-200 shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-orange-500' : 'text-slate-400'}`} />
                    <span className="truncate">{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-4 space-y-2.5 bg-slate-50/60">
          <div className="rounded-xl bg-white border border-slate-200 p-3">
            <div className="text-xs font-bold text-slate-900 truncate">{user?.fullName}</div>
            <div className="text-[11px] text-slate-500 truncate mt-0.5">{user?.jobTitle || user?.email}</div>
            <div className="text-[11px] text-slate-500 flex items-center justify-between mt-1.5">
              <span className="font-mono text-purple-700 font-semibold">{user?.entityId}</span>
              <StatusBadge value={user?.accountStatus || 'Approved'} />
            </div>
          </div>
          <div className="flex gap-2">
            <Link
              to="/"
              className="flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              title="Public Website"
            >
              <Home className="h-3.5 w-3.5" />
            </Link>
            <button
              onClick={() => {
                setPwError(null);
                setPwModalOpen(true);
              }}
              aria-label="Change Password"
              className="flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-purple-700 hover:bg-purple-50 transition"
              title="Change Password"
            >
              <KeyRound className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={handleLogout}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-orange-50 hover:border-orange-200 hover:text-orange-700 transition"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </aside>

      {mobileOpen && <div className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden" onClick={() => setMobileOpen(false)} />}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white/95 backdrop-blur px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg font-extrabold text-slate-900 truncate">{title}</h1>
              {subtitle && <p className="text-xs text-slate-500 truncate">{subtitle}</p>}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-orange-50 border border-orange-200 px-3 py-1 text-xs font-semibold text-orange-700">
              <span className="h-2 w-2 rounded-full bg-orange-500 animate-pulse" /> Coura Nairobi Live
            </span>
            <NotificationBell />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Global Floating Toast Feedback */}
      {globalToast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-600 px-4 py-3 text-xs font-bold text-white shadow-xl">
          <span>{globalToast}</span>
          <button onClick={() => setGlobalToast(null)} className="rounded p-0.5 hover:bg-emerald-700" aria-label="Dismiss toast">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Mandatory First-Login / Self-Service Change Password Modal */}
      {showPwModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={(e) => {
            if (!forcedPwChange && e.target === e.currentTarget) setPwModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-orange-500" />
                  {forcedPwChange ? 'Set Your New Password to Continue' : 'Change Account Password'}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {forcedPwChange
                    ? 'Your administrator issued a temporary password. Please create your own private password before entering Coura HQ.'
                    : 'Update your login password anytime to keep your account secure.'}
                </p>
              </div>
              {!forcedPwChange && (
                <button onClick={() => setPwModalOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {pwError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                {pwError}
              </div>
            )}

            <form onSubmit={submitPasswordChange} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {forcedPwChange ? 'Temporary Password' : 'Current Password'}
                </label>
                <input
                  type="password"
                  required
                  value={pwForm.currentPassword}
                  onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">New Password (min 6 chars)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Confirm New Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={pwForm.confirmPassword}
                  onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                {!forcedPwChange && (
                  <button
                    type="button"
                    onClick={() => setPwModalOpen(false)}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={pwSaving}
                  className="rounded-xl bg-purple-700 px-5 py-2 text-xs font-extrabold text-white hover:bg-purple-800 disabled:opacity-50"
                >
                  {pwSaving ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
