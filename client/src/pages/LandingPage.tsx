import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Bike,
  Star,
  MessageSquare,
  ShieldCheck,
  Smartphone,
  Download,
  CheckCircle2,
  Target,
  Eye,
  Clock,
  Lock,
  X,
} from 'lucide-react';

export function LandingPage() {
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [appModalOpen, setAppModalOpen] = useState(false);
  const [installMsg, setInstallMsg] = useState<string | null>(null);
  const [appInfo, setAppInfo] = useState<{ origin: string; lanUrls: string[] } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    fetch('/api/public/app-info')
      .then((r) => r.json())
      .then((d) => setAppInfo({ origin: d.origin, lanUrls: d.lanUrls || [] }))
      .catch(() => {});
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const triggerNativeInstall = async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const res = await installPrompt.userChoice;
      setInstallMsg(
        res.outcome === 'accepted'
          ? 'Coura Deliveries app installed directly on your device!'
          : 'Native install dismissed - you can install anytime or download the shortcut below.'
      );
      setInstallPrompt(null);
      if (res.outcome === 'accepted') setAppModalOpen(false);
    } else {
      setAppModalOpen(true);
    }
  };

  const triggerPwaInstall = async () => {
    if (installPrompt) {
      await triggerNativeInstall();
    } else {
      setAppModalOpen(true);
    }
  };

  const downloadShortcut = (platform: 'windows' | 'mobile') => {
    window.location.href = `/api/public/download-app?platform=${platform}`;
    setAppModalOpen(false);
    setInstallMsg(
      platform === 'windows'
        ? 'Downloaded Coura-Deliveries-App.url - double-click it anytime from your Desktop or Downloads folder!'
        : 'Downloaded Coura-Deliveries-Launcher.html - open it in any browser to launch Coura Deliveries!'
    );
  };

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Clean White Sticky Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-purple-700 to-orange-500 text-white font-black text-base shadow-sm">
              CD
            </div>
            <div>
              <span className="text-base font-extrabold tracking-tight text-slate-900">Coura Deliveries</span>
              <span className="hidden sm:block text-[11px] font-medium text-purple-700">Nairobi Business Logistics</span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#offers" className="hover:text-purple-700 transition">What We Offer</a>
            <a href="#vision-mission" className="hover:text-purple-700 transition">Vision & Mission</a>
            <a href="#flow" className="hover:text-purple-700 transition">Delivery Flow</a>
            <a href="#download-app" className="hover:text-purple-700 transition">Get the App</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              onClick={triggerPwaInstall}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-3.5 py-2 text-xs font-bold text-purple-800 hover:bg-purple-100 transition"
            >
              <Download className="h-3.5 w-3.5 text-orange-500" /> Download App
            </button>
            <Link
              to="/login"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:border-purple-400 hover:text-purple-800 transition"
            >
              Login
            </Link>
            <Link
              to="/login?mode=signup"
              className="rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white hover:bg-orange-600 transition shadow-sm"
            >
              Sign Up
            </Link>
          </div>
        </div>
      </header>

      {/* Register as a Business Scrolling Banner */}
      <div className="bg-gradient-to-r from-purple-700 via-purple-600 to-orange-500 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-medium">
            <Building2 className="h-4 w-4 text-orange-200 shrink-0" />
            <span>Running a business in Nairobi? Register your store with Coura Deliveries to locate 5-star verified riders instantly.</span>
          </div>
          <Link
            to="/login?mode=business"
            className="inline-flex items-center gap-1 rounded-full bg-white px-3.5 py-1 text-xs font-extrabold text-purple-800 hover:bg-orange-50 transition"
          >
            Register as a Business <ArrowRight className="h-3.5 w-3.5 text-orange-500" />
          </Link>
        </div>
      </div>

      {/* Hero Section (White-First, Balanced Purple & Orange + Branded Rider Motorcycle Photo) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-purple-200 bg-purple-50 px-3.5 py-1.5 text-xs font-semibold text-purple-800">
              <span className="h-2 w-2 rounded-full bg-orange-500" /> Nairobi's Trusted Business-to-Rider Courier Platform
            </div>

            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.12]">
              Fast, Reliable{' '}
              <span className="text-purple-700">Coura Deliveries</span>{' '}
              for Nairobi Businesses
            </h1>

            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Connect your registered business directly with our vetted, 5-star rated Coura motorcycle riders across Westlands, Kilimani, CBD, Karen, Eastlands, and Thika Road - with live in-app chat, clear step-by-step tracking, and archived receipts.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/login?mode=business"
                className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-6 py-3.5 text-sm font-bold text-white hover:bg-orange-600 transition shadow-md shadow-orange-200"
              >
                Register as a Business <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-purple-300 bg-white px-6 py-3.5 text-sm font-bold text-purple-800 hover:bg-purple-50 transition"
              >
                Have an Account? Login
              </Link>
              <button
                onClick={triggerPwaInstall}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-5 py-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 transition"
              >
                <Smartphone className="h-4 w-4 text-purple-700" /> Get iOS / Android App
              </button>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-4 border-t border-slate-100">
              <div>
                <div className="text-xl font-extrabold text-purple-800">5-Star</div>
                <div className="text-xs text-slate-500">Rated Coura riders</div>
              </div>
              <div>
                <div className="text-xl font-extrabold text-orange-600">&lt; 2 min</div>
                <div className="text-xs text-slate-500">Avg rider response</div>
              </div>
              <div>
                <div className="text-xl font-extrabold text-slate-900">100%</div>
                <div className="text-xs text-slate-500">Coura-controlled & audited</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative rounded-3xl overflow-hidden border border-slate-200 shadow-xl bg-slate-50">
              <img
                src="/images/coura-hero-rider.jpg"
                alt="Coura Deliveries Nairobi rider next to branded purple, white, and orange delivery motorcycle"
                className="w-full h-[360px] sm:h-[420px] object-cover"
              />
              <div className="absolute bottom-4 left-4 right-4 rounded-2xl bg-white/95 backdrop-blur border border-slate-200 p-4 flex items-center justify-between shadow-lg">
                <div>
                  <div className="text-xs font-bold text-slate-900">Verified Coura Deliveries Fleet</div>
                  <div className="text-[11px] text-slate-500">Trusted by Glow by Bee, Naicomm & Savannah Roasters</div>
                </div>
                <div className="flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 px-3 py-1 text-xs font-extrabold text-orange-600">
                  <Star className="h-3.5 w-3.5 fill-orange-500 text-orange-500" /> 4.8 Avg
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Vision & Mission Section */}
      <section id="vision-mission" className="bg-slate-50 border-y border-slate-200/80 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="text-center max-w-2xl mx-auto">
            <span className="text-xs font-bold uppercase tracking-wider text-orange-600">Who We Are</span>
            <h2 className="mt-2 text-3xl font-extrabold text-slate-900">Our Vision & Mission</h2>
            <p className="mt-2 text-sm text-slate-600">
              Built in Nairobi to give growing businesses dependable delivery capacity and give professional riders structured, transparent earnings.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-2xl bg-white border border-slate-200 border-t-4 border-t-purple-700 p-8 shadow-sm space-y-3">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-purple-50 text-purple-700">
                <Eye className="h-5 w-5" />
              </div>
              <h3 className="text-xl font-extrabold text-slate-900">Our Vision</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                To become East Africa's most trusted, business-first delivery network - starting in Nairobi - where every merchant can locate a verified, 5-star rider in seconds and scale their deliveries with total confidence and zero guesswork.
              </p>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200 border-t-4 border-t-orange-500 p-8 shadow-sm space-y-3">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                <Target className="h-5 w-5" />
              </div>
              <h3 className="text-xl font-extrabold text-slate-900">Our Mission</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                To operate a single, company-owned platform that connects registered businesses with trained, background-verified Coura riders, delivering fast pickups, seamless live in-app chat, transparent M-Pesa settlements, and real-time operational accountability.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* What Coura Deliveries Offers */}
      <section id="offers" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5">
            <img
              src="/images/coura-business-handoff.jpg"
              alt="Business owner handing parcel to Coura Deliveries motorcycle rider"
              className="w-full h-[340px] object-cover rounded-3xl border border-slate-200 shadow-lg"
            />
          </div>
          <div className="lg:col-span-7 space-y-6">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-purple-700">What Coura Offers</span>
              <h2 className="mt-1.5 text-3xl font-extrabold text-slate-900">Everything Your Business Needs to Dispatch Faster</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
                <Star className="h-5 w-5 text-orange-500" />
                <h3 className="text-sm font-bold text-slate-900">Locate 5-Star Registered Riders</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Registered businesses browse our vetted Nairobi riders by zone, star reliability rating, and response speed, or let Coura auto-allocate.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
                <MessageSquare className="h-5 w-5 text-purple-700" />
                <h3 className="text-sm font-bold text-slate-900">Live Chat & Read-Only Receipts</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Message your assigned rider directly in-app with privacy protection. Once marked Delivered, chats and receipts archive cleanly as read-only.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
                <ShieldCheck className="h-5 w-5 text-purple-700" />
                <h3 className="text-sm font-bold text-slate-900">Coura-Controlled Quality & KYC</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Every business and rider is verified by Coura Deliveries before taking part - protecting parcels, brand trust, and fair payouts.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
                <Bike className="h-5 w-5 text-orange-500" />
                <h3 className="text-sm font-bold text-slate-900">Nairobi Express Fleet Coverage</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Dedicated motorcycle and van riders stationed across Kilimani, Westlands, CBD, Karen, Eastlands, Lavington, and Thika Road.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5-Step Delivery Flow + Fleet Showcase */}
      <section id="flow" className="bg-slate-50 border-y border-slate-200/80 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="text-center max-w-2xl mx-auto">
            <span className="text-xs font-bold uppercase tracking-wider text-orange-600">Clear & Traceable</span>
            <h2 className="mt-2 text-3xl font-extrabold text-slate-900">How Every Coura Delivery Flows</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { step: '1', title: 'Awaiting Rider Approval', desc: 'Business selects a rider or GPS match; offer sent for acceptance.', icon: Clock },
              { step: '2', title: 'Order Assigned', desc: 'Rider accepts; live chat opens between business and rider.', icon: CheckCircle2 },
              { step: '3', title: 'Order Picked', desc: 'Rider confirms parcel pickup at the business store.', icon: Bike },
              { step: '4', title: 'In Transit', desc: 'Live GPS updates stream to the business while en route.', icon: ArrowRight },
              { step: '5', title: 'Delivered (Archived)', desc: 'Marked Delivered; receipt & chat lock to read-only and stars update.', icon: Lock },
            ].map((s) => {
              const Icon = s.icon;
              return (
                <div key={s.step} className="rounded-2xl bg-white border border-slate-200 p-5 shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-purple-100 text-xs font-extrabold text-purple-800">
                      {s.step}
                    </span>
                    <Icon className="h-4 w-4 text-orange-500" />
                  </div>
                  <div className="text-sm font-bold text-slate-900">{s.title}</div>
                  <p className="text-xs text-slate-600 leading-relaxed">{s.desc}</p>
                </div>
              );
            })}
          </div>

          {/* Branded Fleet Photo + Mid-Page Register as Business Banner */}
          <div className="rounded-3xl bg-white border border-slate-200 shadow-md overflow-hidden grid grid-cols-1 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <img
                src="/images/coura-fleet-bikes.jpg"
                alt="Coura Deliveries branded motorcycles parked in Nairobi business district"
                className="w-full h-72 lg:h-full object-cover"
              />
            </div>
            <div className="lg:col-span-6 p-8 lg:p-10 flex flex-col justify-center space-y-4">
              <span className="inline-block w-fit rounded-full bg-orange-50 border border-orange-200 px-3 py-1 text-xs font-bold text-orange-700">
                Grow With Coura Deliveries
              </span>
              <h3 className="text-2xl font-extrabold text-slate-900">Ready to Streamline Your Store Deliveries?</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Join registered Nairobi businesses like Glow by Bee, Naicomm, and Savannah Roasters. Register your business in 60 seconds or join our approved rider fleet.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  to="/login?mode=business"
                  className="inline-flex items-center gap-2 rounded-xl bg-purple-700 px-5 py-3 text-xs font-bold text-white hover:bg-purple-800 transition"
                >
                  <Building2 className="h-4 w-4" /> Register as a Business
                </Link>
                <Link
                  to="/login?mode=rider"
                  className="inline-flex items-center gap-2 rounded-xl border border-orange-300 bg-orange-50 px-5 py-3 text-xs font-bold text-orange-700 hover:bg-orange-100 transition"
                >
                  <Bike className="h-4 w-4" /> Apply as a Coura Rider
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Download the App Section (iOS, Android & Web PWA) */}
      <section id="download-app" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="rounded-3xl border border-purple-200 bg-gradient-to-br from-purple-50 via-white to-orange-50 p-8 sm:p-12 flex flex-col lg:flex-row items-center justify-between gap-8">
          <div className="space-y-3 max-w-xl">
            <span className="text-xs font-bold uppercase tracking-wider text-purple-700">Web - iOS - Android Ready</span>
            <h2 className="text-3xl font-extrabold text-slate-900">Download the Coura Deliveries App</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Built with cross-platform React + Capacitor + Progressive Web App technology so businesses and riders can run Coura Deliveries natively on iPhone (iOS), Android smartphones, or any desktop browser.
            </p>
            {installMsg && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2 text-xs font-semibold text-emerald-800">
                {installMsg}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={triggerPwaInstall}
              className="inline-flex items-center gap-2.5 rounded-2xl bg-slate-900 px-5 py-3.5 text-left text-white hover:bg-slate-800 transition shadow-sm"
            >
              <Smartphone className="h-6 w-6 text-orange-400" />
              <div>
                <div className="text-[10px] text-slate-300">Install on iPhone</div>
                <div className="text-sm font-bold">iOS App (PWA / Capacitor)</div>
              </div>
            </button>
            <button
              onClick={triggerPwaInstall}
              className="inline-flex items-center gap-2.5 rounded-2xl bg-purple-700 px-5 py-3.5 text-left text-white hover:bg-purple-800 transition shadow-sm"
            >
              <Download className="h-6 w-6 text-orange-300" />
              <div>
                <div className="text-[10px] text-purple-200">Install on Android</div>
                <div className="text-sm font-bold">Android App (APK / PWA)</div>
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* Clean Public Footer (Coura HQ URL intentionally hidden from public UI) */}
      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="font-extrabold text-slate-900">Coura Deliveries</span>
            <span>- Company-Owned Nairobi Courier Platform</span>
          </div>
          <div className="flex items-center gap-5">
            <Link to="/login" className="hover:text-purple-700 font-medium">Business & Rider Login</Link>
            <Link to="/login?mode=business" className="text-orange-600 hover:text-purple-700 font-semibold">
              Register as a Business
            </Link>
            <Link to="/login?mode=rider" className="hover:text-purple-700 font-medium">
              Apply as a Rider
            </Link>
          </div>
        </div>
      </footer>

      {/* Working App Download & Install Modal */}
      {appModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl space-y-4 my-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img src="/icons/icon-192.png" alt="Coura App Icon" className="h-9 w-9 rounded-xl shadow-xs" />
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">Download & Install Coura Deliveries</h3>
                  <p className="text-[11px] text-slate-500">Works on Android, iPhone (iOS), Windows & Mac</p>
                </div>
              </div>
              <button onClick={() => setAppModalOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Direct Working Downloads */}
            <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-4 space-y-2.5">
              <div className="text-xs font-extrabold text-purple-950">Instant One-Click App Download</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {installPrompt && (
                  <button
                    onClick={triggerNativeInstall}
                    className="sm:col-span-2 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-700 to-orange-500 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:opacity-95"
                  >
                    <Download className="h-4 w-4" /> Install Native App on This Device Now
                  </button>
                )}
                <button
                  onClick={() => downloadShortcut('windows')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5 text-orange-400" /> Desktop App Shortcut (.url)
                </button>
                <button
                  onClick={() => downloadShortcut('mobile')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-purple-700 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-purple-800"
                >
                  <Smartphone className="h-3.5 w-3.5 text-orange-300" /> Universal App Launcher (.html)
                </button>
              </div>
            </div>

            {/* Phone Access URL on Same Wi-Fi */}
            {appInfo && (appInfo.lanUrls.length > 0 || appInfo.origin) && (
              <div className="rounded-xl border border-orange-200 bg-orange-50/50 p-3.5 space-y-2">
                <div className="text-xs font-bold text-orange-950">Open on Your Android or iPhone (Same Wi-Fi)</div>
                <div className="flex items-center justify-between gap-2 rounded-lg bg-white border border-orange-200 px-3 py-2">
                  <code className="text-xs font-mono font-bold text-purple-800 truncate">
                    {appInfo.lanUrls[0] || appInfo.origin}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(appInfo.lanUrls[0] || appInfo.origin);
                      setCopiedUrl(true);
                      setTimeout(() => setCopiedUrl(false), 2000);
                    }}
                    className="rounded-lg bg-orange-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-orange-600 shrink-0"
                  >
                    {copiedUrl ? 'Copied!' : 'Copy URL'}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-600">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="font-bold text-purple-900">Android (Chrome)</div>
                <p className="mt-1 text-[11px]">
                  Open the URL in Chrome, tap menu (3 dots), then choose <strong>"Install app"</strong> or <strong>"Add to Home screen"</strong>.
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="font-bold text-orange-900">iPhone / iPad (Safari)</div>
                <p className="mt-1 text-[11px]">
                  Open the URL in Safari, tap <strong>Share</strong>, then choose <strong>"Add to Home Screen"</strong> to install as an app icon.
                </p>
              </div>
            </div>

            <button onClick={() => setAppModalOpen(false)} className="w-full rounded-xl border border-slate-300 bg-white py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50">
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
