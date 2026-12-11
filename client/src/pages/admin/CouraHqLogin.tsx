import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Shield, ArrowLeft, Lock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isHqRole } from '../../types';

export function CouraHqLogin() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const signInHq = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const u = await login(identifier.trim(), password);
      if (!isHqRole(u.role)) {
        setError('This internal portal is restricted to authorized Coura Deliveries staff only.');
        return;
      }
      navigate('/admin/dashboard');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4">
      <div className="max-w-md w-full mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-purple-700">
            <ArrowLeft className="h-4 w-4" /> Coura Home
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-50 border border-purple-200 px-3 py-1 text-[11px] font-bold text-purple-800">
            <Shield className="h-3.5 w-3.5 text-orange-500" /> Internal Staff Access
          </span>
        </div>

        <div className="rounded-3xl bg-white border border-slate-200 p-7 sm:p-8 shadow-sm space-y-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-purple-700 to-orange-500 text-white font-black text-base shadow-sm">
              CD
            </div>
            <div>
              <div className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-600 uppercase tracking-wider">
                <Lock className="h-3 w-3" /> Restricted Staff Portal
              </div>
              <h1 className="text-xl font-extrabold text-slate-900">Coura Deliveries HQ</h1>
            </div>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            Sign in with the username or work email and password issued by Coura Deliveries Administration. First-time logins will be prompted to set a private password.
          </p>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={signInHq} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Staff Username or Email</label>
              <input
                type="text"
                required
                autoComplete="username"
                placeholder="Enter your staff username or email"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-purple-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-purple-600 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-purple-700 py-3 text-sm font-bold text-white hover:bg-purple-800 disabled:opacity-50 transition shadow-sm"
            >
              {loading ? 'Authenticating...' : 'Sign In to Coura HQ'}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-400">
            Staff accounts, department permissions, and password resets are managed exclusively by Coura Administration.
          </div>
        </div>
      </div>
    </div>
  );
}
