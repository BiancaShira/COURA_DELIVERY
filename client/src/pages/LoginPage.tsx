import React, { useState, useEffect } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import {
  Building2,
  Bike,
  Lock,
  ArrowLeft,
  ShieldCheck,
  Upload,
  FileText,
  Trash2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  MapPin,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { NAIROBI_ENVIRONS_SUGGESTIONS } from '../lib/nairobi';
import { isHqRole } from '../types';

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_DOCS = 4;
const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

const BUSINESS_CATEGORIES = [
  'Beauty & Cosmetics',
  'Electronics & Tech',
  'Food & Coffee',
  'Fashion & Lifestyle',
  'Pharmacy & Health',
  'Retail & E-Commerce',
  'Corporate & Documents',
];

interface UploadedDoc {
  docType: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  dataUrl: string;
}

function formatBytes(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

export function LoginPage() {
  const { login, setSession } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialMode = searchParams.get('mode');

  const [tab, setTab] = useState<'login' | 'business' | 'rider'>(
    initialMode === 'business' || initialMode === 'signup' ? 'business' : initialMode === 'rider' ? 'rider' : 'login'
  );
  const [bizStep, setBizStep] = useState(1);
  const [riderStep, setRiderStep] = useState(1);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (initialMode === 'business' || initialMode === 'signup') setTab('business');
    else if (initialMode === 'rider') setTab('rider');
  }, [initialMode]);

  const [bizForm, setBizForm] = useState({
    businessName: '',
    category: 'Beauty & Cosmetics',
    contactPerson: '',
    email: '',
    phone: '+2547',
    password: '',
    businessRegNo: '',
    kraPin: '',
    estimatedWeeklyOrders: '10 - 30 orders/week',
    area: 'Nairobi - Kilimani',
    pickupAddress: '',
  });
  const [bizDocs, setBizDocs] = useState<UploadedDoc[]>([]);

  const [riderForm, setRiderForm] = useState({
    fullName: '',
    email: '',
    phone: '+2547',
    password: '',
    nextOfKinName: '',
    nextOfKinPhone: '+2547',
    serviceArea: 'Nairobi - Westlands',
    nationalIdNumber: '',
    licenceNumber: '',
    licenceExpiry: '2028-12-31',
    vehicleType: 'Motorcycle' as 'Motorcycle' | 'Van' | 'Bicycle',
    vehiclePlate: '',
    preferredCycle: 'Weekly' as 'Weekly' | 'Monthly',
  });
  const [riderDocs, setRiderDocs] = useState<UploadedDoc[]>([]);

  const redirectByRole = (role: any) => {
    if (isHqRole(role)) navigate('/admin/dashboard');
    else if (role === 'BUSINESS') navigate('/business/dashboard');
    else navigate('/rider/home');
  };

  const handleFileSelect = (
    e: React.ChangeEvent<HTMLInputElement>,
    docType: string,
    list: UploadedDoc[],
    setList: React.Dispatch<React.SetStateAction<UploadedDoc[]>>
  ) => {
    setError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      setError(`Unsupported file type "${file.type}". Please upload a PDF, JPG, PNG, or WEBP file.`);
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError(`"${file.name}" is ${formatBytes(file.size)}. Maximum allowed file size is 2 MB per document.`);
      return;
    }
    const withoutSame = list.filter((d) => d.docType !== docType);
    if (withoutSame.length >= MAX_DOCS) {
      setError(`Maximum ${MAX_DOCS} documents allowed per application.`);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setList([
        ...withoutSame,
        {
          docType,
          fileName: file.name,
          mimeType: file.type,
          fileSizeBytes: file.size,
          dataUrl,
        },
      ]);
    };
    reader.readAsDataURL(file);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const u = await login(email.trim(), password);
      redirectByRole(u.role);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const registerBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!bizDocs.some((d) => d.docType === 'Business Registration Certificate')) {
      setError('Please upload your Business Registration Certificate (PDF, JPG, or PNG, max 2 MB) to submit.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: any }>('/auth/register-business', {
        method: 'POST',
        body: { ...bizForm, documents: bizDocs },
      });
      setSession(res.token, res.user);
      navigate('/business/dashboard');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const registerRider = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!riderDocs.some((d) => d.docType === 'Driving Licence') || !riderDocs.some((d) => d.docType === 'National ID')) {
      setError('Please upload BOTH your NTSA Driving Licence and your Kenya National ID copy (max 2 MB each).');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: any }>('/auth/register-rider', {
        method: 'POST',
        body: { ...riderForm, documents: riderDocs },
      });
      setSession(res.token, res.user);
      navigate('/rider/home');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Clean White Info + Test Different Users Switcher (NO /coura-hq link visible!) */}
      <div className="lg:w-5/12 p-7 lg:p-10 bg-white border-r border-slate-200 flex flex-col justify-between">
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-purple-700">
              <ArrowLeft className="h-4 w-4" /> Coura Home
            </Link>
            <span className="rounded-full bg-purple-50 border border-purple-200 px-3 py-1 text-[11px] font-bold text-purple-700">
              Business & Rider Portal
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-purple-700 to-orange-500 text-white font-black text-sm shadow-sm">
              CD
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-slate-900">Coura Deliveries</h1>
              <p className="text-xs text-slate-500">Guided Onboarding & Live Nairobi Dispatch</p>
            </div>
          </div>

          <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-2xs">
            <img
              src="/images/coura-hero-rider.jpg"
              alt="Coura Deliveries Nairobi motorcycle rider"
              className="w-full h-44 object-cover"
            />
          </div>

          {/* Clean Onboarding & Account Security Guide (No public demo accounts exposed!) */}
          <div className="space-y-3">
            <div className="rounded-2xl border border-purple-200 bg-purple-50/50 p-4 space-y-2.5">
              <div className="text-xs font-extrabold text-purple-950">How Coura Account Onboarding Works</div>
              <ol className="space-y-2 text-xs text-slate-600">
                <li className="flex items-start gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-purple-700 text-[10px] font-bold text-white">1</span>
                  <span><strong>Sign Up Privately:</strong> Register your Nairobi business or rider account with your own email and password.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-orange-500 text-[10px] font-bold text-white">2</span>
                  <span><strong>Upload Verification Documents:</strong> Submit your Business Registration Certificate (businesses) or Driving Licence & National ID (riders).</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-purple-700 text-[10px] font-bold text-white">3</span>
                  <span><strong>Coura Onboarding Review:</strong> Our verification team inspects your dossier and activates your account for live dispatch from Nairobi to anywhere.</span>
                </li>
              </ol>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs text-slate-600 flex items-start gap-2.5">
              <MapPin className="h-4 w-4 text-orange-500 shrink-0 mt-0.5" />
              <span>
                <strong>Current Operating Hub: Nairobi.</strong> Businesses state their exact location in Nairobi and riders deliver from Nairobi to any destination. Expansion to additional cities will be announced as we grow.
              </span>
            </div>
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 text-purple-700 shrink-0" />
          <span>Every business and rider account is private and accessible only to its verified owner.</span>
        </div>
      </div>

      {/* Right White Guided Auth & 3-Step Onboarding Wizard Panel */}
      <div className="lg:w-7/12 p-6 sm:p-10 flex items-center justify-center">
        <div className="w-full max-w-xl rounded-3xl bg-white border border-slate-200 shadow-lg p-6 sm:p-8 space-y-6">
          <div className="flex rounded-xl bg-slate-100 p-1">
            <button
              onClick={() => { setTab('login'); setError(null); }}
              className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-bold transition ${
                tab === 'login' ? 'bg-white text-purple-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Lock className="h-3.5 w-3.5" /> Login
            </button>
            <button
              onClick={() => { setTab('business'); setError(null); }}
              className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-bold transition ${
                tab === 'business' ? 'bg-white text-purple-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" /> Business Sign Up
            </button>
            <button
              onClick={() => { setTab('rider'); setError(null); }}
              className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-bold transition ${
                tab === 'rider' ? 'bg-white text-purple-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Bike className="h-3.5 w-3.5" /> Rider KYC Sign Up
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          {/* TAB 1: LOGIN */}
          {tab === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">Sign in to your account</h2>
                <p className="text-xs text-slate-500 mt-1">Enter your registered business or rider email and password.</p>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="Enter your registered email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-purple-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Password</label>
                <input
                  type="password"
                  required
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-purple-600 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-orange-500 py-3 text-sm font-bold text-white hover:bg-orange-600 disabled:opacity-50 transition shadow-sm"
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}

          {/* TAB 2: GUIDED 3-STEP BUSINESS REGISTRATION WIZARD */}
          {tab === 'business' && (
            <form onSubmit={registerBusiness} className="space-y-5">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Business Registration & Onboarding (Step {bizStep} of 3)</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Complete all 3 steps and upload your Business Registration Certificate. Coura Onboarding reviews and verifies your documents before activation.
                </p>
                <div className="grid grid-cols-3 gap-2 mt-3">
                  {['1. Business Account', '2. Legal & Location', '3. Upload Certificates'].map((lbl, idx) => (
                    <div key={lbl} className="space-y-1">
                      <div className={`h-1.5 rounded-full ${idx + 1 <= bizStep ? 'bg-purple-700' : 'bg-slate-200'}`} />
                      <div className={`text-[10px] font-bold ${idx + 1 === bizStep ? 'text-purple-800' : 'text-slate-400'}`}>{lbl}</div>
                    </div>
                  ))}
                </div>
              </div>

              {bizStep === 1 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">Registered Business Name *</label>
                    <input required placeholder="e.g. Jane Doe Essentials Ltd" value={bizForm.businessName} onChange={(e) => setBizForm({ ...bizForm, businessName: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Business Sector / Category *</label>
                    <select value={bizForm.category} onChange={(e) => setBizForm({ ...bizForm, category: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                      {BUSINESS_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Contact Person Full Name *</label>
                    <input required placeholder="e.g. Jane Doe" value={bizForm.contactPerson} onChange={(e) => setBizForm({ ...bizForm, contactPerson: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Business Login Email *</label>
                    <input required type="email" placeholder="e.g. orders@janedoe.co.ke" value={bizForm.email} onChange={(e) => setBizForm({ ...bizForm, email: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Phone Number (Kept Private) *</label>
                    <input required placeholder="+254712345678" value={bizForm.phone} onChange={(e) => setBizForm({ ...bizForm, phone: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">Create Account Password (min 6 characters) *</label>
                    <input required type="password" minLength={6} placeholder="Enter a secure password" value={bizForm.password} onChange={(e) => setBizForm({ ...bizForm, password: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                </div>
              )}

              {bizStep === 2 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Business Reg / Certificate Number *</label>
                    <input required placeholder="e.g. BN-KE-2026-44102 or PVT-..." value={bizForm.businessRegNo} onChange={(e) => setBizForm({ ...bizForm, businessRegNo: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                    <span className="text-[10px] text-slate-400">Found on your eCitizen / BRS Certificate</span>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">KRA PIN Number *</label>
                    <input required placeholder="e.g. P051234567A" value={bizForm.kraPin} onChange={(e) => setBizForm({ ...bizForm, kraPin: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase" />
                    <span className="text-[10px] text-slate-400">Company or sole proprietor KRA PIN</span>
                  </div>
                  <div className="sm:col-span-2 rounded-xl border border-purple-200 bg-purple-50/60 px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <span className="font-bold text-purple-950">Operating City: Nairobi</span>
                    <span className="text-[11px] text-purple-700">State where in Nairobi your business is located - riders deliver from Nairobi to anywhere</span>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Estate / Part of Nairobi *</label>
                    <input
                      required
                      list="nairobi-environs-list"
                      placeholder="e.g. Kilimani, Westlands, CBD, Ruaka, Syokimau..."
                      value={bizForm.area}
                      onChange={(e) => setBizForm({ ...bizForm, area: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                    <datalist id="nairobi-environs-list">
                      {NAIROBI_ENVIRONS_SUGGESTIONS.map((a) => <option key={a} value={a} />)}
                    </datalist>
                    <span className="text-[10px] text-slate-400">State your exact part of Nairobi / environs</span>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Estimated Weekly Deliveries</label>
                    <select value={bizForm.estimatedWeeklyOrders} onChange={(e) => setBizForm({ ...bizForm, estimatedWeeklyOrders: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                      <option value="1 - 10 orders/week">1 - 10 orders/week</option>
                      <option value="10 - 30 orders/week">10 - 30 orders/week</option>
                      <option value="30 - 60 orders/week">30 - 60 orders/week</option>
                      <option value="60+ orders/week">60+ orders/week</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">Exact Store / Pickup Building & Street *</label>
                    <input required placeholder="e.g. Adlife Plaza 2nd Floor, Ring Rd Kilimani" value={bizForm.pickupAddress} onChange={(e) => setBizForm({ ...bizForm, pickupAddress: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                </div>
              )}

              {bizStep === 3 && (
                <div className="space-y-3.5">
                  <div className="rounded-xl bg-purple-50 border border-purple-200 p-3 text-xs text-purple-900">
                    <strong>Upload Limits & Rules:</strong> Accepted formats: <strong>PDF, JPG, PNG, WEBP</strong> - Maximum <strong>2 MB per file</strong> - Up to <strong>4 documents</strong>.
                  </div>

                  {[
                    { type: 'Business Registration Certificate', required: true, hint: 'BRS Certificate of Incorporation / Business Name Registration' },
                    { type: 'KRA PIN Certificate', required: false, hint: 'KRA iTax PIN Certificate or Nairobi County Permit' },
                    { type: 'Director National ID', required: false, hint: 'Optional ID copy of the registered business contact' },
                  ].map((slot) => {
                    const existing = bizDocs.find((d) => d.docType === slot.type);
                    return (
                      <div key={slot.type} className="rounded-xl border border-slate-200 p-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                            {existing ? <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" /> : <FileText className="h-4 w-4 text-purple-600 shrink-0" />}
                            <span>{slot.type}</span>
                            {slot.required && <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-800">Required</span>}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                            {existing ? `${existing.fileName} (${formatBytes(existing.fileSizeBytes)})` : slot.hint}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {existing && (
                            <button
                              type="button"
                              onClick={() => setBizDocs((prev) => prev.filter((d) => d.docType !== slot.type))}
                              className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                              title="Remove file"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <label className="cursor-pointer inline-flex items-center gap-1 rounded-xl bg-purple-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-purple-800">
                            <Upload className="h-3.5 w-3.5" /> {existing ? 'Replace' : 'Upload'}
                            <input
                              type="file"
                              accept=".pdf,image/jpeg,image/png,image/webp"
                              className="hidden"
                              onChange={(e) => handleFileSelect(e, slot.type, bizDocs, setBizDocs)}
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                {bizStep > 1 ? (
                  <button type="button" onClick={() => setBizStep((s) => s - 1)} className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
                    <ChevronLeft className="h-4 w-4" /> Back
                  </button>
                ) : <div />}

                {bizStep < 3 ? (
                  <button
                    key="biz-next-step"
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setError(null);
                      if (bizStep === 1 && (!bizForm.businessName || !bizForm.contactPerson || !bizForm.email || bizForm.password.length < 6)) {
                        setError('Please fill in Business Name, Contact Person, Email, and Password (min 6 chars) before continuing.');
                        return;
                      }
                      if (bizStep === 2 && (!bizForm.businessRegNo || !bizForm.kraPin || !bizForm.pickupAddress)) {
                        setError('Please fill in Business Registration No., KRA PIN, and Store Pickup Address.');
                        return;
                      }
                      setBizStep((s) => s + 1);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-purple-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-purple-800"
                  >
                    Next Step <ChevronRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button key="biz-submit" type="submit" disabled={loading} className="rounded-xl bg-orange-500 px-6 py-2.5 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-50">
                    {loading ? 'Submitting Application...' : 'Submit Business for Onboarding Review'}
                  </button>
                )}
              </div>
            </form>
          )}

          {/* TAB 3: GUIDED 3-STEP RIDER KYC WIZARD */}
          {tab === 'rider' && (
            <form onSubmit={registerRider} className="space-y-5">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Rider KYC Registration (Step {riderStep} of 3)</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Provide your personal details, NTSA driving licence, motorcycle plate, and upload your verification documents.
                </p>
                <div className="grid grid-cols-3 gap-2 mt-3">
                  {['1. Personal & Kin', '2. Licence & Bike', '3. Upload KYC Docs'].map((lbl, idx) => (
                    <div key={lbl} className="space-y-1">
                      <div className={`h-1.5 rounded-full ${idx + 1 <= riderStep ? 'bg-orange-500' : 'bg-slate-200'}`} />
                      <div className={`text-[10px] font-bold ${idx + 1 === riderStep ? 'text-orange-700' : 'text-slate-400'}`}>{lbl}</div>
                    </div>
                  ))}
                </div>
              </div>

              {riderStep === 1 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">Full Legal Name (As on National ID) *</label>
                    <input required placeholder="e.g. John Doe" value={riderForm.fullName} onChange={(e) => setRiderForm({ ...riderForm, fullName: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Email Address *</label>
                    <input required type="email" placeholder="e.g. john.doe@riders.co.ke" value={riderForm.email} onChange={(e) => setRiderForm({ ...riderForm, email: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">M-Pesa Phone Number (Private) *</label>
                    <input required placeholder="+254712345678" value={riderForm.phone} onChange={(e) => setRiderForm({ ...riderForm, phone: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Next of Kin Full Name *</label>
                    <input required placeholder="e.g. Jane Doe" value={riderForm.nextOfKinName} onChange={(e) => setRiderForm({ ...riderForm, nextOfKinName: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Next of Kin Phone *</label>
                    <input required placeholder="+254722000111" value={riderForm.nextOfKinPhone} onChange={(e) => setRiderForm({ ...riderForm, nextOfKinPhone: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">Create Account Password (min 6 characters) *</label>
                    <input required type="password" minLength={6} placeholder="Enter a secure password" value={riderForm.password} onChange={(e) => setRiderForm({ ...riderForm, password: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                </div>
              )}

              {riderStep === 2 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Kenya National ID Number *</label>
                    <input required placeholder="e.g. 34567890" value={riderForm.nationalIdNumber} onChange={(e) => setRiderForm({ ...riderForm, nationalIdNumber: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">NTSA Driving Licence Number *</label>
                    <input required placeholder="e.g. DL-KE-884120" value={riderForm.licenceNumber} onChange={(e) => setRiderForm({ ...riderForm, licenceNumber: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Driving Licence Expiry Date *</label>
                    <input type="date" required value={riderForm.licenceExpiry} onChange={(e) => setRiderForm({ ...riderForm, licenceExpiry: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Vehicle Type *</label>
                    <select value={riderForm.vehicleType} onChange={(e) => setRiderForm({ ...riderForm, vehicleType: e.target.value as any })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                      <option value="Motorcycle">Motorcycle</option>
                      <option value="Van">Delivery Van</option>
                      <option value="Bicycle">Bicycle</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Vehicle Registration Plate *</label>
                    <input required placeholder="e.g. KMEB 412A" value={riderForm.vehiclePlate} onChange={(e) => setRiderForm({ ...riderForm, vehiclePlate: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Primary Base Area (Nairobi & Environs) *</label>
                    <input
                      required
                      list="nairobi-environs-rider-list"
                      placeholder="e.g. Westlands, Ruaka, Ngong, Ruiru, CBD..."
                      value={riderForm.serviceArea}
                      onChange={(e) => setRiderForm({ ...riderForm, serviceArea: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                    <datalist id="nairobi-environs-rider-list">
                      {NAIROBI_ENVIRONS_SUGGESTIONS.map((a) => <option key={a} value={a} />)}
                    </datalist>
                  </div>
                </div>
              )}

              {riderStep === 3 && (
                <div className="space-y-3">
                  <div className="rounded-xl bg-orange-50 border border-orange-200 p-3 text-xs text-orange-950">
                    <strong>KYC Upload Limits:</strong> Accepted formats: <strong>PDF, JPG, PNG, WEBP</strong> - Maximum <strong>2 MB per file</strong> - Up to <strong>4 documents</strong>. Your documents are visible to Coura Admin ONLY.
                  </div>

                  {[
                    { type: 'Driving Licence', required: true, hint: 'Clear photo or PDF of valid NTSA Smart Driving Licence' },
                    { type: 'National ID', required: true, hint: 'Clear copy of your Kenya National ID card' },
                    { type: 'Vehicle Insurance / Logbook', required: false, hint: 'Optional motorcycle logbook or active PSV/third-party insurance' },
                    { type: 'Rider Passport Photo', required: false, hint: 'Optional clear portrait photo for approved profile' },
                  ].map((slot) => {
                    const existing = riderDocs.find((d) => d.docType === slot.type);
                    return (
                      <div key={slot.type} className="rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                            {existing ? <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" /> : <FileText className="h-4 w-4 text-orange-500 shrink-0" />}
                            <span>{slot.type}</span>
                            {slot.required && <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-800">Required</span>}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                            {existing ? `${existing.fileName} (${formatBytes(existing.fileSizeBytes)})` : slot.hint}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {existing && (
                            <button
                              type="button"
                              onClick={() => setRiderDocs((prev) => prev.filter((d) => d.docType !== slot.type))}
                              className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <label className="cursor-pointer inline-flex items-center gap-1 rounded-xl bg-purple-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-purple-800">
                            <Upload className="h-3.5 w-3.5" /> {existing ? 'Replace' : 'Upload'}
                            <input
                              type="file"
                              accept=".pdf,image/jpeg,image/png,image/webp"
                              className="hidden"
                              onChange={(e) => handleFileSelect(e, slot.type, riderDocs, setRiderDocs)}
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                {riderStep > 1 ? (
                  <button type="button" onClick={() => setRiderStep((s) => s - 1)} className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
                    <ChevronLeft className="h-4 w-4" /> Back
                  </button>
                ) : <div />}

                {riderStep < 3 ? (
                  <button
                    key="rider-next-step"
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setError(null);
                      if (riderStep === 1 && (!riderForm.fullName || !riderForm.email || !riderForm.nextOfKinName || riderForm.password.length < 6)) {
                        setError('Please fill in Full Name, Email, Next of Kin, and Password (min 6 chars).');
                        return;
                      }
                      if (riderStep === 2 && (!riderForm.nationalIdNumber || !riderForm.licenceNumber || !riderForm.vehiclePlate)) {
                        setError('Please fill in National ID Number, Driving Licence Number, and Vehicle Plate.');
                        return;
                      }
                      setRiderStep((s) => s + 1);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-purple-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-purple-800"
                  >
                    Next Step <ChevronRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button key="rider-submit" type="submit" disabled={loading} className="rounded-xl bg-orange-500 px-6 py-2.5 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-50">
                    {loading ? 'Submitting KYC...' : 'Submit Rider KYC for Onboarding Review'}
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
