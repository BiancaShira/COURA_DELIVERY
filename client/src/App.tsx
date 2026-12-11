import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { UserRole, isHqRole, StaffPermissions } from './types';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { CouraHqLogin } from './pages/admin/CouraHqLogin';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { AdminInsights } from './pages/admin/AdminInsights';
import { AdminFinanceHub } from './pages/admin/AdminFinanceHub';
import { AdminSocialMedia } from './pages/admin/AdminSocialMedia';
import { AdminMarketingSeo } from './pages/admin/AdminMarketingSeo';
import { AdminTechnical } from './pages/admin/AdminTechnical';
import { AdminDispatchMap } from './pages/admin/AdminDispatchMap';
import { AdminRegistry } from './pages/admin/AdminRegistry';
import { AdminLedger } from './pages/admin/AdminLedger';
import { AdminSettlements } from './pages/admin/AdminSettlements';
import { AdminConfig } from './pages/admin/AdminConfig';
import { AdminPricing } from './pages/admin/AdminPricing';
import { AdminStaff } from './pages/admin/AdminStaff';
import { AdminAuditLog } from './pages/admin/AdminAuditLog';
import { BusinessDashboard } from './pages/business/BusinessDashboard';
import { BusinessRequest } from './pages/business/BusinessRequest';
import { BusinessDirectory } from './pages/business/BusinessDirectory';
import { BusinessDeliveries } from './pages/business/BusinessDeliveries';
import { BusinessStatements } from './pages/business/BusinessStatements';
import { RiderHome } from './pages/rider/RiderHome';
import { RiderActiveJob } from './pages/rider/RiderActiveJob';
import { RiderEarnings } from './pages/rider/RiderEarnings';

function ProtectedPortal({
  allowed,
  permission,
  children,
}: {
  allowed: UserRole[];
  permission?: keyof StaffPermissions;
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading Coura Deliveries...</div>;
  }
  if (!user) {
    const needsHq = allowed.every((r) => isHqRole(r));
    return <Navigate to={needsHq ? '/coura-hq' : '/login'} replace />;
  }
  if (!allowed.includes(user.role)) {
    if (isHqRole(user.role)) return <Navigate to="/admin/dashboard" replace />;
    if (user.role === 'BUSINESS') return <Navigate to="/business/dashboard" replace />;
    return <Navigate to="/rider/home" replace />;
  }
  if (permission && user.permissions && !user.permissions[permission]) {
    return <Navigate to="/admin/dashboard" replace />;
  }
  return <>{children}</>;
}

const HQ_ALL: UserRole[] = ['ADMIN', 'STAFF_BRANHAM', 'STAFF_PATRICIA', 'STAFF_CUSTOM'];

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public Coura Deliveries Website & Customer Login */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<LoginPage />} />

          {/* Dedicated Separate Coura HQ Owner & Staff URL */}
          <Route path="/coura-hq" element={<CouraHqLogin />} />

          {/* Coura HQ Admin & Department Portals (Dynamic Permissions Managed by Admin) */}
          <Route path="/admin/dashboard" element={<ProtectedPortal allowed={HQ_ALL}><AdminDashboard /></ProtectedPortal>} />
          <Route path="/admin/insights" element={<ProtectedPortal allowed={HQ_ALL} permission="canViewInsights"><AdminInsights /></ProtectedPortal>} />
          <Route path="/admin/finance" element={<ProtectedPortal allowed={HQ_ALL} permission="canViewFinanceSummary"><AdminFinanceHub /></ProtectedPortal>} />
          <Route path="/admin/social-media" element={<ProtectedPortal allowed={HQ_ALL} permission="canManageSocialMedia"><AdminSocialMedia /></ProtectedPortal>} />
          <Route path="/admin/marketing-seo" element={<ProtectedPortal allowed={HQ_ALL} permission="canManageMarketingSeo"><AdminMarketingSeo /></ProtectedPortal>} />
          <Route path="/admin/dispatch" element={<ProtectedPortal allowed={HQ_ALL} permission="canManageDispatch"><AdminDispatchMap /></ProtectedPortal>} />
          <Route path="/admin/registry" element={<ProtectedPortal allowed={HQ_ALL}><AdminRegistry /></ProtectedPortal>} />
          <Route path="/admin/ledger" element={<ProtectedPortal allowed={HQ_ALL} permission="canViewFinanceDetailed"><AdminLedger /></ProtectedPortal>} />
          <Route path="/admin/settlements" element={<ProtectedPortal allowed={HQ_ALL} permission="canViewFinanceDetailed"><AdminSettlements /></ProtectedPortal>} />
          <Route path="/admin/config" element={<ProtectedPortal allowed={HQ_ALL} permission="canViewFinanceDetailed"><AdminConfig /></ProtectedPortal>} />
          <Route path="/admin/pricing" element={<ProtectedPortal allowed={HQ_ALL} permission="canViewFinanceDetailed"><AdminPricing /></ProtectedPortal>} />
          <Route path="/admin/staff" element={<ProtectedPortal allowed={['ADMIN']} permission="canManageTechnical"><AdminStaff /></ProtectedPortal>} />
          <Route path="/admin/technical" element={<ProtectedPortal allowed={HQ_ALL} permission="canManageTechnical"><AdminTechnical /></ProtectedPortal>} />
          <Route path="/admin/audit" element={<ProtectedPortal allowed={HQ_ALL} permission="canViewAuditLogs"><AdminAuditLog /></ProtectedPortal>} />

          {/* Business Partner Portal */}
          <Route path="/business/dashboard" element={<ProtectedPortal allowed={['BUSINESS']}><BusinessDashboard /></ProtectedPortal>} />
          <Route path="/business/request" element={<ProtectedPortal allowed={['BUSINESS']}><BusinessRequest /></ProtectedPortal>} />
          <Route path="/business/directory" element={<ProtectedPortal allowed={['BUSINESS']}><BusinessDirectory /></ProtectedPortal>} />
          <Route path="/business/deliveries" element={<ProtectedPortal allowed={['BUSINESS']}><BusinessDeliveries /></ProtectedPortal>} />
          <Route path="/business/statements" element={<ProtectedPortal allowed={['BUSINESS']}><BusinessStatements /></ProtectedPortal>} />

          {/* Rider Mobile-First Portal */}
          <Route path="/rider/home" element={<ProtectedPortal allowed={['RIDER']}><RiderHome /></ProtectedPortal>} />
          <Route path="/rider/active" element={<ProtectedPortal allowed={['RIDER']}><RiderActiveJob /></ProtectedPortal>} />
          <Route path="/rider/earnings" element={<ProtectedPortal allowed={['RIDER']}><RiderEarnings /></ProtectedPortal>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
