import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, ShieldCheck, Send, Lock, Zap, Award, AlertTriangle } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { StatusBadge } from '../../components/StatusBadge';
import { StarRating } from '../../components/StarRating';
import { apiRequest } from '../../lib/api';
import { NAIROBI_AREAS, shortArea } from '../../lib/nairobi';

export function BusinessDirectory() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [availability, setAvailability] = useState('All');
  const [area, setArea] = useState('All');
  const [sortBy, setSortBy] = useState<'default' | 'reliable' | 'rating' | 'fastest'>('default');
  const [riders, setRiders] = useState<any[]>([]);
  const [privacyNotice, setPrivacyNotice] = useState('');
  const [accessError, setAccessError] = useState<string | null>(null);
  const [selectedRiderId, setSelectedRiderId] = useState<string | null>(null);

  const searchRiders = useCallback(async () => {
    setAccessError(null);
    const qs = new URLSearchParams();
    if (query.trim()) qs.set('q', query.trim());
    if (availability !== 'All') qs.set('availability', availability);
    if (area !== 'All') qs.set('area', area);
    if (sortBy !== 'default') qs.set('sortBy', sortBy);
    try {
      const data = await apiRequest<{ riders: any[]; privacyNotice: string }>(`/business/rider-directory?${qs.toString()}`);
      setRiders(data.riders);
      setPrivacyNotice(data.privacyNotice);
    } catch (err: any) {
      setAccessError(err.message);
      setRiders([]);
    }
  }, [query, availability, area, sortBy]);

  useEffect(() => {
    const timer = setTimeout(searchRiders, 180);
    return () => clearTimeout(timer);
  }, [searchRiders]);

  const handleCardClick = (r: any) => {
    setSelectedRiderId(r.rider_id);
    apiRequest('/business/track-click', {
      method: 'POST',
      body: { eventType: 'RIDER_PROFILE_CLICK', riderId: r.rider_id, area: r.service_area },
    }).catch(() => {});
  };

  const handleRequestOffer = (e: React.MouseEvent, r: any) => {
    e.stopPropagation();
    apiRequest('/business/track-click', {
      method: 'POST',
      body: { eventType: 'OFFER_CLICK', riderId: r.rider_id, area: r.service_area },
    }).catch(() => {});
    navigate(`/business/request?riderId=${r.rider_id}`);
  };

  const formatSpeed = (sec: number | null) => {
    if (!sec) return 'Fast';
    return sec < 60 ? `${sec}s avg` : `${(sec / 60).toFixed(1)}m avg`;
  };

  const topReliableId =
    riders.length > 0 ? [...riders].sort((a, b) => b.reliability_score - a.reliability_score)[0]?.rider_id : null;
  const fastestId =
    riders.length > 0
      ? [...riders].sort((a, b) => Number(a.avg_response_seconds || 999) - Number(b.avg_response_seconds || 999))[0]?.rider_id
      : null;

  return (
    <Layout
      title="Locate Registered Coura Riders"
      subtitle="Compare 5-star reliability ratings, response speed & Nairobi zones - send an offer directly to the rider you trust"
    >
      <div className="space-y-6">
        {accessError && (
          <div className="rounded-2xl border border-orange-300 bg-orange-50 p-5 flex items-start gap-3 text-sm text-orange-950">
            <AlertTriangle className="h-5 w-5 text-orange-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Business Registration Approval Required</div>
              <p className="text-xs mt-1">{accessError}</p>
            </div>
          </div>
        )}

        {/* Privacy Notice */}
        <div className="rounded-xl border border-purple-200 bg-purple-50 px-4 py-3 text-xs text-purple-950 flex items-start gap-2.5">
          <Lock className="h-4 w-4 text-purple-700 shrink-0 mt-0.5" />
          <div>
            <strong>Coura Privacy & Verified Network:</strong>{' '}
            {privacyNotice || 'Only Coura-approved riders are listed. Personal phone numbers, identity documents, and exact live GPS remain hidden until an authorised delivery is assigned.'}
          </div>
        </div>

        {/* Quick Nairobi Area Chips (tracks which Nairobi zones are most clicked!) */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-purple-900">Nairobi Zones:</span>
          {['All', ...NAIROBI_AREAS.slice(0, 7).map((a) => a.name)].map((z) => (
            <button
              key={z}
              onClick={() => setArea(z)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition ${
                area === z
                  ? 'bg-purple-700 text-white border-purple-700 shadow-sm'
                  : 'bg-white text-purple-900 border-purple-200 hover:border-orange-400 hover:bg-orange-50'
              }`}
            >
              {z === 'All' ? 'All Nairobi' : shortArea(z)}
            </button>
          ))}
        </div>

        {/* Search & Reliability Sort Controls */}
        <div className="rounded-2xl border border-purple-200 bg-white p-4 shadow-sm flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="h-4 w-4 text-purple-400 absolute left-3 top-2.5" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search rider name (e.g. Faith) or Rider ID (e.g. RID-001)..."
              className="w-full rounded-xl border border-purple-200 pl-9 pr-3 py-2 text-sm focus:border-purple-600 focus:outline-none"
            />
          </div>
          <select value={availability} onChange={(e) => setAvailability(e.target.value)} className="rounded-xl border border-purple-200 px-3 py-2 text-xs font-semibold text-purple-950">
            <option value="All">All Availability</option>
            <option value="Available">Available Now</option>
            <option value="Busy">Busy</option>
            <option value="Offline">Offline</option>
          </select>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="rounded-xl border border-purple-200 px-3 py-2 text-xs font-semibold text-purple-950">
            <option value="default">Sort: Available + Most Reliable</option>
            <option value="reliable">Sort: Highest Reliability Score</option>
            <option value="rating">Sort: Highest 5-Star Rating</option>
            <option value="fastest">Sort: Fastest Responding</option>
          </select>
          <div className="flex items-center px-3.5 rounded-xl bg-purple-100 text-xs font-extrabold text-purple-900">
            Matches: {riders.length}
          </div>
        </div>

        {/* Rider Cards Grid with 5-Star Reliability Ratings */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {riders.map((r) => {
            const isSelected = selectedRiderId === r.rider_id;
            return (
              <div
                key={r.rider_id}
                onClick={() => handleCardClick(r)}
                className={`cursor-pointer rounded-2xl border-2 bg-white p-5 shadow-sm flex flex-col justify-between space-y-4 transition ${
                  isSelected ? 'border-orange-500 ring-2 ring-orange-100' : 'border-purple-100 hover:border-purple-400'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-purple-800 to-purple-600 text-white font-extrabold text-sm shadow-sm">
                        {r.name.split(' ').map((x: string) => x[0]).join('').slice(0, 2)}
                      </div>
                      <div>
                        <div className="text-sm font-extrabold text-purple-950">{r.name}</div>
                        <div className="text-xs font-mono text-slate-500">{r.rider_id} • {r.vehicle_type}</div>
                      </div>
                    </div>
                    <StatusBadge value={r.availability} />
                  </div>

                  {/* Prominent 5-Star Reliability Row */}
                  <div className="rounded-xl bg-gradient-to-r from-purple-50 to-orange-50/70 border border-purple-100 px-3 py-2.5 flex items-center justify-between">
                    <StarRating rating={r.rating} size="sm" />
                    <span className="rounded-lg bg-purple-800 px-2 py-0.5 text-[10px] font-bold text-white">
                      {r.reliability_score}/100 Reliable
                    </span>
                  </div>

                  {/* Badges for Top Reliable / Fastest Responder */}
                  <div className="flex flex-wrap gap-1.5">
                    {r.rider_id === topReliableId && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 border border-orange-300 px-2.5 py-0.5 text-[10px] font-bold text-orange-800">
                        <Award className="h-3 w-3" /> Most Reliable Rider
                      </span>
                    )}
                    {r.rider_id === fastestId && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 border border-purple-300 px-2.5 py-0.5 text-[10px] font-bold text-purple-800">
                        <Zap className="h-3 w-3" /> Fastest Responder
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700">
                      <ShieldCheck className="h-3 w-3 text-purple-600" /> {r.verification_status}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 p-2">
                      <div className="text-[10px] text-slate-400 font-semibold">Zone</div>
                      <div className="font-bold text-purple-950 truncate">{shortArea(r.service_area)}</div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2">
                      <div className="text-[10px] text-slate-400 font-semibold">Response</div>
                      <div className="font-bold text-orange-600">{formatSpeed(r.avg_response_seconds)}</div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2">
                      <div className="text-[10px] text-slate-400 font-semibold">Done Rate</div>
                      <div className="font-bold text-purple-800">{r.completion_rate}%</div>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-purple-50">
                  <div className="text-[11px] text-slate-400 flex items-center justify-between">
                    <span>Phone & ID: Hidden</span>
                    <span>{r.completed_deliveries_count} completed jobs</span>
                  </div>
                  <button
                    disabled={!r.can_request_immediately}
                    onClick={(e) => handleRequestOffer(e, r)}
                    className={`w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                      r.can_request_immediately
                        ? 'bg-gradient-to-r from-purple-700 to-orange-500 text-white hover:from-purple-800 hover:to-orange-600 shadow-sm'
                        : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <Send className="h-3.5 w-3.5" />
                    {r.can_request_immediately
                      ? `Send Offer to ${r.name}`
                      : r.availability === 'Offline'
                        ? 'Offline - Unavailable Now'
                        : 'Currently Busy on Delivery'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Layout>
  );
}
