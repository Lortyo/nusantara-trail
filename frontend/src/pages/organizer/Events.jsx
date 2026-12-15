import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  MagnifyingGlass,
  DotsThree,
  CaretLeft,
  CaretRight,
  Question,
} from '@phosphor-icons/react';
import { getErrorMessage } from '../../api/client';
import { eventsAPI } from '../../api/events';
import { organizerAPI } from '../../api/organizer';
import Spinner from '../../components/ui/Spinner';
import { getId } from '../../lib/event';
import { formatDate } from '../../lib/format';
import { toast } from '../../stores/toastStore';

const ACTIONS = {
  draft: [['publish', 'Open registration']],
  open: [
    ['close', 'Close registration'],
    ['finish', 'Mark finished'],
  ],
  closed: [
    ['reopen', 'Reopen'],
    ['finish', 'Mark finished'],
  ],
  finished: [],
};

const STATUS_BADGES = {
  open: { label: 'Registration open', className: 'bg-[#e3f0e8] text-emerald-800' },
  draft: { label: 'Draft', className: 'bg-[#fdf0d5] text-[#a8670f]' },
  closed: { label: 'Registration closed', className: 'bg-[#f0efea] text-stone-600' },
  finished: { label: 'Completed', className: 'bg-stone-100 text-stone-700' },
};

function StatusBadge({ status }) {
  const badge = STATUS_BADGES[status] || {
    label: status || '-',
    className: 'bg-stone-100 text-stone-600',
  };
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${badge.className}`}>
      {badge.label}
    </span>
  );
}

function ActionMenu({ event, onChangeStatus, onRemove }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  const id = getId(event);
  const statusActions = ACTIONS[event.status] ?? [];

  useEffect(() => {
    if (!open) return undefined;
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="More actions"
        className="flex h-8 w-8 items-center justify-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
      >
        <DotsThree weight="bold" className="h-5 w-5" />
      </button>

      {open && (
        <div className="absolute right-0 z-20 mt-1 w-48 rounded-xl border border-[#e9e7df] bg-white py-1 shadow-lg">
          {statusActions.map(([action, label]) => (
            <button
              key={action}
              type="button"
              onClick={() => {
                setOpen(false);
                onChangeStatus(id, action);
              }}
              className="block w-full px-4 py-2 text-left text-sm text-stone-700 hover:bg-[#f8f7f2]"
            >
              {label}
            </button>
          ))}

          {statusActions.length > 0 && <div className="my-1 border-t border-[#eceae2]" />}

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onRemove(event);
            }}
            className="block w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50"
          >
            Delete event
          </button>
        </div>
      )}
    </div>
  );
}

export default function Events() {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [season, setSeason] = useState('');
  const [page, setPage] = useState(1);
  const [events, setEvents] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);

  const currentYear = new Date().getFullYear();
  const seasons = [currentYear + 1, currentYear, currentYear - 1, currentYear - 2];

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(() => {
    setLoading(true);
    organizerAPI
      .events({
        q: q || undefined,
        status: status || undefined,
        season: season || undefined,
        page,
        limit: 10,
      })
      .then((res) => {
        setEvents(res.data);
        setMeta(res.meta);
      })
      .catch((err) => toast.error(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [q, status, season, page]);

  useEffect(() => {
    load();
  }, [load]);

  const changeStatus = async (id, action) => {
    try {
      await eventsAPI.setStatus(id, action);
      toast.success('Event status updated.');
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const remove = async (e) => {
    if (!window.confirm(`Delete "${e.name}" and its categories? This cannot be undone.`)) return;
    try {
      await eventsAPI.remove(getId(e));
      toast.success('Event deleted.');
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  // Hitung ringkasan chip (menggunakan meta.counts jika API menyediakannya, atau fallback dari data halaman aktif)
  const totalCount = meta?.counts?.total ?? meta?.total ?? events.length;
  const openCount =
    meta?.counts?.open ?? events.filter((ev) => ev.status === 'open').length;
  const draftCount =
    meta?.counts?.draft ?? events.filter((ev) => ev.status === 'draft').length;

  const currentPage = meta?.page ?? 1;
  const lastPage = meta?.last_page ?? 1;
  const totalItems = meta?.total ?? events.length;
  const pages = Array.from({ length: lastPage }, (_, i) => i + 1);

  return (
    <div>
      {/* Header & Summary Chips */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-emerald-950">Events</h1>
          <p className="mt-1 text-sm text-stone-500">
            Plan the route. Open the gates. Manage every race in one place.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="inline-flex items-center rounded-full border border-[#e2e0d8] bg-white px-3 py-1 text-xs font-medium text-stone-600">
              {totalCount} {totalCount === 1 ? 'event' : 'events'}
            </span>
            <span className="inline-flex items-center rounded-full bg-[#e3f0e8] px-3 py-1 text-xs font-medium text-emerald-800">
              {openCount} registration open
            </span>
            <span className="inline-flex items-center rounded-full bg-[#fdf0d5] px-3 py-1 text-xs font-medium text-[#a8670f]">
              {draftCount} draft
            </span>
          </div>
        </div>

        <Link
          to="/organizer/events/new"
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-950"
        >
          <Plus weight="bold" className="h-4 w-4" />
          Create event
        </Link>
      </div>

      {/* Main Card Container */}
      <div className="mt-6 overflow-visible rounded-2xl border border-[#eceae2] bg-white">
        {/* Toolbar Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="relative w-full max-w-[320px]">
            <MagnifyingGlass className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              placeholder="Search events..."
              aria-label="Search events"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-10 w-full rounded-xl border border-[#e2e0d8] bg-white pl-10 pr-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-800 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-3">
            <select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-xl border border-[#e2e0d8] bg-white px-3.5 pr-8 text-sm text-stone-700 focus:border-emerald-800 focus:outline-none"
            >
              <option value="">All statuses</option>
              <option value="draft">Draft</option>
              <option value="open">Registration open</option>
              <option value="closed">Registration closed</option>
              <option value="finished">Completed</option>
            </select>

            <select
              aria-label="Filter by season"
              value={season}
              onChange={(e) => {
                setSeason(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-xl border border-[#e2e0d8] bg-white px-3.5 pr-8 text-sm text-stone-700 focus:border-emerald-800 focus:outline-none"
            >
              <option value="">All seasons</option>
              {seasons.map((y) => (
                <option key={y} value={y}>
                  Season: {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Table */}
        {loading ? (
          <div className="py-12">
            <Spinner />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#f8f7f2] text-xs font-medium uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-6 py-3.5">Event</th>
                  <th className="px-6 py-3.5">Race date</th>
                  <th className="px-6 py-3.5">Categories</th>
                  <th className="px-6 py-3.5">Registrations</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eceae2]">
                {events.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-sm text-stone-500">
                      No events found. Click "Create event" to add the first one.
                    </td>
                  </tr>
                ) : (
                  events.map((e) => {
                    const id = getId(e);
                    const locationText = [e.location?.city, e.location?.province]
                      .filter(Boolean)
                      .join(', ');

                    return (
                      <tr key={id} className="hover:bg-[#faf9f5]">
                        <td className="px-6 py-4">
                          <Link
                            to={`/organizer/events/${id}`}
                            className="font-semibold text-stone-900 hover:underline"
                          >
                            {e.name}
                          </Link>
                          <p className="mt-0.5 text-xs text-stone-500">{locationText || '-'}</p>
                        </td>
                        <td className="px-6 py-4 text-stone-700">
                          {e.eventDate ? formatDate(e.eventDate) : '-'}
                        </td>
                        <td className="px-6 py-4 text-stone-700">{e.stats?.label || '-'}</td>
                        <td className="px-6 py-4 text-stone-700">
                          {e.stats?.taken ?? 0} / {e.stats?.total ?? 0}
                        </td>
                        <td className="px-6 py-4">
                          <StatusBadge status={e.status} />
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <Link
                              to={`/organizer/events/${id}`}
                              className="font-semibold text-emerald-800 hover:underline"
                            >
                              Manage
                            </Link>
                            <ActionMenu
                              event={e}
                              onChangeStatus={changeStatus}
                              onRemove={remove}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer & Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eceae2] px-6 py-4 text-sm text-stone-500">
          <span>
            Showing {events.length} of {totalItems} events
          </span>

          {lastPage > 1 && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="text-stone-600 transition hover:text-stone-900 disabled:cursor-not-allowed disabled:text-stone-300"
              >
                <CaretLeft className="h-4 w-4" />
              </button>

              {pages.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPage(p)}
                  className={
                    p === currentPage
                      ? 'font-bold text-stone-900'
                      : 'text-stone-500 hover:text-stone-900'
                  }
                >
                  {p}
                </button>
              ))}

              <button
                type="button"
                disabled={currentPage >= lastPage}
                onClick={() => setPage((p) => Math.min(lastPage, p + 1))}
                aria-label="Next page"
                className="text-stone-600 transition hover:text-stone-900 disabled:cursor-not-allowed disabled:text-stone-300"
              >
                <CaretRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Helper Note */}
      <p className="mt-6 flex items-center gap-2 text-xs text-stone-500">
        <Question className="h-4 w-4 shrink-0" />
        Draft events are only visible to your team. Publish an event when categories and
        registration dates are ready.
      </p>
    </div>
  );
}