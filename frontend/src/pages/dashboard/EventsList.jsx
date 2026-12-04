import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getErrorMessage } from '../../api/client';
import { eventsAPI } from '../../api/events';
import Spinner from '../../components/ui/Spinner';
import { eventState, formatLocation, getId } from '../../lib/event';
import { formatDate, rupiah } from '../../lib/format';

const BADGE_STYLE = {
  open: { label: 'REGISTRATION OPEN', className: 'bg-[#e3f1e7] text-[#1d6b3b]' },
  spots_left: { label: null, className: 'bg-[#fdeee3] text-[#d9541c]' },
  waitlist: { label: 'WAITLIST', className: 'bg-white/90 text-gray-600' },
  opening_soon: { label: 'OPENING SOON', className: 'bg-white/90 text-gray-600' },
  closed: { label: 'REGISTRATION CLOSED', className: 'bg-white/90 text-gray-600' },
  finished: { label: 'FINISHED', className: 'bg-white/90 text-gray-600' },
};

function getSpotsLeft(ev) {
  if (typeof ev.spotsLeft === 'number') return ev.spotsLeft;
  if (typeof ev.slotsAvailable === 'number') return ev.slotsAvailable;
  if (!Array.isArray(ev.categories) || ev.categories.length === 0) return null;
  const sum = ev.categories.reduce(
    (acc, c) => acc + (typeof c.slotsAvailable === 'number' ? c.slotsAvailable : 0),
    0
  );
  return sum > 0 ? sum : null;
}

function getMinPrice(ev) {
  if (typeof ev.minPrice === 'number') return ev.minPrice;
  if (!Array.isArray(ev.categories) || ev.categories.length === 0) return null;
  const prices = ev.categories
    .map((c) => c.price?.local ?? c.priceLocal ?? c.price)
    .filter((p) => typeof p === 'number' && p > 0);
  return prices.length > 0 ? Math.min(...prices) : null;
}

// Menyamakan state kartu dengan pilihan filter dropdown
function matchesSelectedStatus(ev, selectedStatus) {
  if (!selectedStatus) return true;
  const state = eventState(ev);

  if (selectedStatus === 'open') {
    return state === 'open' || state === 'spots_left';
  }
  if (selectedStatus === 'closed') {
    return state === 'closed' || state === 'waitlist' || state === 'opening_soon';
  }
  if (selectedStatus === 'finished') {
    return state === 'finished' || ev.status === 'finished';
  }
  return state === selectedStatus;
}

export default function EventsList() {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('eventDate');
  const [page, setPage] = useState(1);
  const [events, setEvents] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    // Jangan kirim status mentah ke backend jika status dihitung dari tanggal di frontend,
    // atau ambil data lalu filter berdasarkan eventState(e) agar akurat
    eventsAPI
      .list({
        q: q || undefined,
        sort,
        page: status ? 1 : page,
        limit: status ? 100 : 9,
      })
      .then((res) => {
        if (cancelled) return;
        setEvents(res.data);
        setMeta(res.meta);
      })
      .catch((err) => !cancelled && setError(getErrorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [q, status, sort, page]);

  const filteredEvents = useMemo(
    () => events.filter((ev) => matchesSelectedStatus(ev, status)),
    [events, status]
  );

  const totalEvents = status ? filteredEvents.length : (meta?.total ?? filteredEvents.length);
  const currentPage = status ? 1 : (meta?.page ?? page);
  const lastPage = status ? 1 : (meta?.last_page ?? 1);
  const perPage = meta?.limit ?? 9;
  const firstItem = filteredEvents.length > 0 ? (currentPage - 1) * perPage + 1 : 0;
  const lastItem = filteredEvents.length > 0 ? firstItem + filteredEvents.length - 1 : 0;
  const pageNumbers = Array.from({ length: Math.max(lastPage, 1) }, (_, i) => i + 1);

  return (
    <div className="mx-auto max-w-6xl pb-10">
      {/* Header Halaman */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-8">
        <div>
          <p className="text-orange-500 text-[11px] font-bold uppercase mb-1 tracking-wider">
            Find events
          </p>
          <h2 className="text-3xl font-bold text-gray-900">Find trail events</h2>
          <p className="text-sm text-gray-500 mt-1">
            Discover upcoming events and track your registration status.
          </p>
        </div>
        <span className="bg-white px-4 py-2 rounded-full shadow-sm text-sm font-semibold flex items-center gap-2 border border-gray-200 self-start sm:self-auto">
          <span className="w-2 h-2 bg-green-500 rounded-full" /> Nusantara Trail Series
        </span>
      </div>

      {/* Card Pencarian */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setQ(search.trim());
          setPage(1);
        }}
        className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 sm:p-7"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase text-orange-500 tracking-wider">
              Find events
            </p>
            <h3 className="text-2xl font-bold text-gray-900 mt-1">Search by event name</h3>
          </div>
          <span className="text-xs font-bold bg-[#e3f1e7] text-[#1d6b3b] px-3.5 py-1.5 rounded-full uppercase tracking-wide">
            {totalEvents} upcoming events
          </span>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
          <div className="relative">
            <svg
              className="w-5 h-5 text-gray-400 absolute left-4 top-3.5 pointer-events-none"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 104.5 4.5a7.5 7.5 0 0012.15 12.15z"
              />
            </svg>
            <input
              type="search"
              placeholder="Search event name..."
              aria-label="Search events"
              className="w-full h-12 rounded-xl border border-gray-200 pl-12 pr-4 text-sm text-gray-900 focus:outline-none focus:border-gray-900"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            aria-label="Filter by status"
            className="h-12 rounded-xl border border-gray-200 bg-white px-4 text-sm text-gray-700 focus:outline-none focus:border-gray-900"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="open">Open</option>
            <option value="closed">Closed</option>
            <option value="finished">Finished</option>
          </select>

          <select
            aria-label="Sort events"
            className="h-12 rounded-xl border border-gray-200 bg-white px-4 text-sm text-gray-700 focus:outline-none focus:border-gray-900"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
          >
            <option value="eventDate">Date: earliest first</option>
            <option value="-eventDate">Date: latest first</option>
            <option value="name">Name: A to Z</option>
          </select>
        </div>
      </form>

      {/* Section Title */}
      <div className="mt-10">
        <p className="text-[13px] font-bold uppercase text-orange-500 tracking-wider">
          Race calendar
        </p>
        <h2 className="text-[32px] font-bold text-gray-900 leading-tight">Upcoming events</h2>
        <p className="text-sm text-gray-500 mt-1">
          {totalEvents} events found for the {new Date().getFullYear()} season
        </p>
      </div>

      {/* Error Alert */}
      {error && (
        <div
          role="alert"
          className="mt-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* Grid Event Cards */}
      {loading ? (
        <div className="py-12">
          <Spinner />
        </div>
      ) : filteredEvents.length === 0 && !error ? (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-10 text-gray-500 text-sm mt-6 text-center">
          No events found for this filter.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-7 mt-6">
          {filteredEvents.map((e) => {
            const id = getId(e);
            const state = eventState(e) || 'open';
            const left = getSpotsLeft(e);
            const badge = BADGE_STYLE[state] || BADGE_STYLE.open;
            const badgeText =
              state === 'spots_left' ? `${left ?? 0} SPOTS LEFT` : badge.label;
            const priceFrom = getMinPrice(e);
            const categoryChips = Array.isArray(e.categories)
              ? e.categories.map((c) => c.name || `${c.distanceKm}K`).filter(Boolean)
              : [];

            return (
              <div
                key={id}
                className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col"
              >
                {/* Banner */}
                <div className="relative h-[220px] bg-gradient-to-br from-[#183626] to-gray-900">
                  {e.bannerUrl && (
                    <img
                      src={e.bannerUrl}
                      alt={e.name || ''}
                      className="absolute inset-0 w-full h-full object-cover"
                      loading="lazy"
                    />
                  )}
                  <span
                    className={`text-[10px] font-bold px-3 py-1.5 rounded-full uppercase tracking-wide absolute top-4 left-4 ${badge.className}`}
                  >
                    {badgeText}
                  </span>
                  <span className="absolute bottom-4 left-4 rounded-lg bg-white/90 px-3 py-1.5 text-xs font-bold text-gray-900 uppercase tracking-wide">
                    {formatDate(e.eventDate)}
                  </span>
                </div>

                {/* Body */}
                <div className="p-6 flex flex-col flex-1">
                  <h3 className="text-xl font-bold text-gray-900">{e.name}</h3>
                  <p className="mt-2 flex items-center gap-2 text-sm text-gray-500">
                    <span className="text-orange-500 font-bold" aria-hidden="true">
                      •
                    </span>
                    <span>{formatLocation(e.location)}</span>
                  </p>

                  {categoryChips.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-4">
                      {categoryChips.map((chip) => (
                        <span
                          key={chip}
                          className="text-[11px] font-semibold bg-[#eeeee9] text-gray-700 px-2.5 py-1 rounded-full"
                        >
                          {chip}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Footer Card */}
                  <div className="mt-auto pt-6 flex flex-wrap items-end justify-between gap-x-3 gap-y-4">
                    <div>
                      <p className="text-xs text-gray-500">From</p>
                      <p className="text-lg font-bold text-gray-900 whitespace-nowrap">
                        {priceFrom ? rupiah(priceFrom) : '-'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <Link
                        to={`/dashboard/events/${id}`}
                        className="text-sm font-bold text-[#183626] hover:underline whitespace-nowrap"
                      >
                        View details
                      </Link>

                      {state === 'open' || state === 'spots_left' ? (
                        <Link
                          to={`/dashboard/events/${id}#categories`}
                          className="bg-gray-900 hover:bg-gray-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition whitespace-nowrap"
                        >
                          Register
                        </Link>
                      ) : (
                        <span className="bg-gray-100 text-gray-400 text-xs font-bold px-3.5 py-2 rounded-xl opacity-70 whitespace-nowrap">
                          {state === 'waitlist'
                            ? 'Waitlist'
                            : state === 'opening_soon'
                            ? 'Opening Soon'
                            : 'Closed'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {!loading && totalEvents > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-10 text-sm text-gray-500">
          <span>
            Showing {firstItem}–{lastItem} of {totalEvents} events
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-4 h-11 rounded-xl bg-white border border-gray-200 font-semibold text-gray-700 disabled:opacity-50 hover:bg-gray-50 transition"
            >
              Previous
            </button>

            {pageNumbers.map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => setPage(num)}
                className={`w-11 h-11 rounded-xl flex items-center justify-center font-semibold transition ${
                  num === currentPage
                    ? 'bg-gray-900 text-white'
                    : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
                }`}
              >
                {num}
              </button>
            ))}

            <button
              type="button"
              disabled={currentPage >= lastPage}
              onClick={() => setPage((p) => Math.min(lastPage, p + 1))}
              className="px-4 h-11 rounded-xl bg-white border border-gray-200 font-semibold text-gray-700 disabled:opacity-50 hover:bg-gray-50 transition"
            >
              Next →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}