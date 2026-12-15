import { useCallback, useEffect, useState } from 'react';
import {
  MagnifyingGlass,
  CaretLeft,
  CaretRight,
  FloppyDisk,
  Question,
} from '@phosphor-icons/react';
import { getErrorMessage } from '../../api/client';
import { eventsAPI } from '../../api/events';
import { organizerAPI } from '../../api/organizer';
import Spinner from '../../components/ui/Spinner';
import { useEventChoice } from '../../hooks/useEventChoice';
import { getId } from '../../lib/event';
import { toast } from '../../stores/toastStore';

const TIME = /^\d{1,2}:[0-5]\d:[0-5]\d$/;

async function fetchAllResults(eventId) {
  const all = [];
  let page = 1;
  for (;;) {
    const res = await eventsAPI.results(eventId, { page, limit: 200 });
    all.push(...res.data);
    if (page >= res.meta.last_page) break;
    page += 1;
  }
  return all;
}

export default function Results() {
  const { events, eventId, setEventId, loading: loadingEvents } = useEventChoice();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [existing, setExisting] = useState({}); // bibNumber -> hasil tersimpan
  const [edits, setEdits] = useState({}); // registration_id -> {finishTime, status}
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [search]);

  const loadExisting = useCallback(async () => {
    if (!eventId) return;
    try {
      const all = await fetchAllResults(eventId);
      setExisting(Object.fromEntries(all.filter((r) => r.bibNumber).map((r) => [r.bibNumber, r])));
    } catch {
      setExisting({});
    }
  }, [eventId]);

  useEffect(() => {
    setEdits({});
    setPage(1);
    loadExisting();
  }, [eventId, loadExisting]);

  useEffect(() => {
    if (!eventId) return undefined;
    let cancelled = false;
    setLoading(true);
    organizerAPI
      .registrations({
        event_id: eventId,
        status: 'paid',
        q: q || undefined,
        page,
        limit: 50,
        sort: 'created_at',
      })
      .then((res) => {
        if (cancelled) return;
        setRows(res.data || []);
        setMeta(res.meta || null);
      })
      .catch((err) => !cancelled && toast.error(getErrorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [eventId, q, page]);

  const current = (r) =>
    edits[r.id] ?? {
      finishTime: existing[r.bibNumber]?.finishTime ?? '',
      status: existing[r.bibNumber]?.status ?? 'finished',
    };

  const setField = (r, field, value) =>
    setEdits((e) => ({ ...e, [r.id]: { ...current(r), [field]: value } }));

  const changed = Object.keys(edits).length;

  const save = async () => {
    const payload = [];
    const bad = [];
    Object.entries(edits).forEach(([registration_id, v]) => {
      if (v.status === 'finished' && !TIME.test(v.finishTime)) {
        bad.push(registration_id);
        return;
      }
      payload.push({
        registration_id,
        status: v.status,
        ...(v.status === 'finished' ? { finishTime: v.finishTime } : {}),
      });
    });

    if (bad.length) {
      toast.error(`${bad.length} row(s) need a finish time in HH:MM:SS format.`);
      return;
    }
    if (payload.length === 0) return;

    setSaving(true);
    try {
      const res = await organizerAPI.inputResults(eventId, payload);
      toast.success(`Saved: ${res.data.inserted} new, ${res.data.updated} updated.`);
      setEdits({});
      await loadExisting();
    } catch (err) {
      const errs = err.response?.data?.errors;
      const first = errs ? Object.values(errs).flat()[0] : null;
      toast.error(first || getErrorMessage(err, 'Could not save the results.'));
    } finally {
      setSaving(false);
    }
  };

  if (loadingEvents) return <Spinner />;

  if (events.length === 0) {
    return (
      <div className="rounded-2xl border border-[#eceae2] bg-white p-10 text-sm text-stone-500">
        No events yet.
      </div>
    );
  }

  // Hitung ringkasan chip dari hasil tersimpan
  const existingList = Object.values(existing);
  const recordedTotal = existingList.length;
  const finishedCount = existingList.filter((item) => item.status === 'finished').length;
  const otherStatusCount = recordedTotal - finishedCount;

  const currentPage = meta?.page ?? 1;
  const lastPage = meta?.last_page ?? 1;
  const totalItems = meta?.total ?? rows.length;
  const limit = meta?.limit ?? 50;
  const firstItem = totalItems === 0 ? 0 : (currentPage - 1) * limit + 1;
  const lastItem = Math.min(totalItems, currentPage * limit);
  const pages = Array.from({ length: lastPage }, (_, i) => i + 1);

  return (
    <div>
      {/* Header + Tombol Simpan */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[34px] font-semibold tracking-tight text-emerald-950">Results</h1>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-stone-500">
            <select
              value={eventId}
              onChange={(e) => setEventId(e.target.value)}
              aria-label="Select event"
              className="cursor-pointer bg-transparent font-medium text-stone-800 focus:outline-none"
            >
              {events.map((ev) => (
                <option key={getId(ev)} value={getId(ev)}>
                  {ev.name}
                </option>
              ))}
            </select>
            <span>· Record official finish times and publish race rankings.</span>
          </div>

          {/* Summary Chips */}
          <div className="mt-5 flex flex-wrap gap-2">
            <span className="inline-flex items-center rounded-full border border-[#e2e0d8] bg-white px-3 py-1 text-xs font-medium text-stone-600">
              {totalItems} paid runners
            </span>
            <span className="inline-flex items-center rounded-full bg-[#e3f0e8] px-3 py-1 text-xs font-medium text-emerald-800">
              {finishedCount} finished
            </span>
            {otherStatusCount > 0 && (
              <span className="inline-flex items-center rounded-full bg-[#f0efea] px-3 py-1 text-xs font-medium text-stone-600">
                {otherStatusCount} DNF / DNS / DSQ
              </span>
            )}
            {changed > 0 && (
              <span className="inline-flex items-center rounded-full bg-[#fdf0d5] px-3 py-1 text-xs font-medium text-[#a8670f]">
                {changed} unsaved {changed === 1 ? 'change' : 'changes'}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          disabled={saving || changed === 0}
          onClick={save}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-950 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <FloppyDisk className="h-4 w-4" />
          {saving
            ? 'Saving...'
            : `Save ${changed || ''} change${changed === 1 ? '' : 's'}`.replace(/\s+/g, ' ')}
        </button>
      </div>

      {/* Main Table Card */}
      <div className="mt-6 overflow-hidden rounded-2xl border border-[#eceae2] bg-white">
        {/* Search Bar */}
        <div className="p-4">
          <div className="relative max-w-[360px]">
            <MagnifyingGlass className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              placeholder="Search name, BIB or registration code..."
              aria-label="Search participants"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-10 w-full rounded-xl border border-[#e2e0d8] bg-white pl-10 pr-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-800 focus:outline-none"
            />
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
                  <th className="px-6 py-3.5">BIB</th>
                  <th className="px-6 py-3.5">Participant</th>
                  <th className="px-6 py-3.5">Category</th>
                  <th className="px-6 py-3.5">Finish time</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5">Rank</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eceae2]">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-sm text-stone-500">
                      No paid participants found.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => {
                    const v = current(r);
                    const saved = existing[r.bibNumber];
                    const isEdited = Boolean(edits[r.id]);

                    return (
                      <tr
                        key={r.id}
                        className={`transition-colors ${
                          isEdited ? 'bg-[#fbf0dc]/60' : 'hover:bg-[#faf9f5]'
                        }`}
                      >
                        <td className="px-6 py-3.5 font-mono font-semibold text-stone-900">
                          {r.bibNumber ?? '-'}
                        </td>
                        <td className="px-6 py-3.5">
                          <p className="font-semibold text-stone-900">{r.name ?? '-'}</p>
                          {r.email && <p className="text-xs text-stone-500">{r.email}</p>}
                        </td>
                        <td className="px-6 py-3.5 text-stone-700">{r.category ?? '-'}</td>
                        <td className="px-6 py-3.5">
                          <input
                            placeholder="HH:MM:SS"
                            aria-label={`Finish time for BIB ${r.bibNumber}`}
                            disabled={v.status !== 'finished'}
                            value={v.finishTime}
                            onChange={(e) => setField(r, 'finishTime', e.target.value)}
                            className="h-9 w-32 rounded-xl border border-[#e2e0d8] bg-white px-3 font-mono text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-800 focus:outline-none disabled:bg-stone-100 disabled:text-stone-400"
                          />
                        </td>
                        <td className="px-6 py-3.5">
                          <select
                            aria-label={`Status for BIB ${r.bibNumber}`}
                            value={v.status}
                            onChange={(e) => setField(r, 'status', e.target.value)}
                            className="h-9 rounded-xl border border-[#e2e0d8] bg-white px-3 pr-7 text-sm text-stone-800 focus:border-emerald-800 focus:outline-none"
                          >
                            <option value="finished">Finished</option>
                            <option value="dnf">DNF</option>
                            <option value="dns">DNS</option>
                            <option value="dsq">DSQ</option>
                          </select>
                        </td>
                        <td className="px-6 py-3.5">
                          {saved?.overallRank ? (
                            <span className="inline-flex rounded-full bg-[#e3f0e8] px-2.5 py-1 text-xs font-medium text-emerald-800">
                              #{saved.overallRank} overall · #{saved.categoryRank} cat
                            </span>
                          ) : (
                            <span className="text-xs text-stone-400">-</span>
                          )}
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
            Showing {firstItem}–{lastItem} of {totalItems} paid participants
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
        Enter finish times as HH:MM:SS. Ranks are calculated automatically once saved. Changes
        across pages are kept until you click Save.
      </p>
    </div>
  );
}