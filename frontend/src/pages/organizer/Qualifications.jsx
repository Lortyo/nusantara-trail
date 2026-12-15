import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  MagnifyingGlass,
  CaretLeft,
  CaretRight,
  ArrowRight,
  X,
  ArrowsOutSimple,
  File as FileIcon,
  Check,
} from '@phosphor-icons/react';
import { getErrorMessage } from '../../api/client';
import { eventsAPI } from '../../api/events';
import { organizerAPI } from '../../api/organizer';
import Spinner from '../../components/ui/Spinner';
import { useEventChoice } from '../../hooks/useEventChoice';
import { getId } from '../../lib/event';
import { formatDate, formatDateTime } from '../../lib/format';
import { toast } from '../../stores/toastStore';

const STATUS_CHIP = {
  pending: { label: 'Pending review', className: 'bg-[#fdf0d5] text-[#a8670f]' },
  approved: { label: 'Approved', className: 'bg-[#e3f0e8] text-emerald-800' },
  rejected: { label: 'Rejected', className: 'bg-[#fde8e8] text-[#b42318]' },
};

const STATUS_FOOTER_LABEL = {
  pending: 'pending',
  approved: 'approved',
  rejected: 'rejected',
  all: '',
};

function formatCategoryLabel(c) {
  if (!c) return '-';
  if (c.distanceKm != null) {
    const dist = Number(c.distanceKm).toString();
    return `${dist}K ${c.name}`;
  }
  return c.name;
}

function isImageProof(url, mimeOrName) {
  const target = `${mimeOrName || ''} ${url || ''}`.toLowerCase();
  return /\.(jpe?g|png|webp|gif|bmp)(\?|$)/i.test(target) || target.includes('image/');
}

export default function Qualifications() {
  const { events, eventId, setEventId, loading: loadingEvents } = useEventChoice();
  const [searchParams, setSearchParams] = useSearchParams();

  const [categories, setCategories] = useState([]);
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState('pending');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Drawer & Review form state
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [search]);

  // Tutup drawer dengan tombol Escape
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && selected) {
        setSelected(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected]);

  // Ambil kategori yang membutuhkan kualifikasi (atau semua kategori event sebagai fallback)
  useEffect(() => {
    setCategoryId('');
    setPage(1);
    if (!eventId) return;
    eventsAPI
      .categories(eventId)
      .then((res) => {
        const list = res.data || [];
        const qualOnly = list.filter((c) => c.qualificationRequired || c.qualification_required);
        setCategories(qualOnly.length > 0 ? qualOnly : list);
      })
      .catch(() => setCategories([]));
  }, [eventId]);

  const load = useCallback(() => {
    if (!eventId) return;
    setLoading(true);
    setError('');
    organizerAPI
      .qualifications({
        event_id: eventId,
        status: status === 'all' ? undefined : status,
        category_id: categoryId || undefined,
        q: q || undefined,
        page,
        limit: 20,
      })
      .then((res) => {
        const list = res.data || [];
        setRows(list);
        setMeta(res.meta || null);

        // Jika dibuka dengan ?next=1 (misalnya dari kartu dashboard), langsung buka item pending pertama
        if (searchParams.get('next') === '1' && list.length > 0) {
          const firstPending = list.find((r) => r.status === 'pending') || list[0];
          setSelected(firstPending);
          setNote(firstPending.note || '');
          const nextParams = new URLSearchParams(searchParams);
          nextParams.delete('next');
          setSearchParams(nextParams, { replace: true });
        }
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [eventId, status, categoryId, q, page, searchParams, setSearchParams]);

  useEffect(() => {
    load();
  }, [load]);

  const openDrawer = (item) => {
    setSelected(item);
    setNote(item.note || '');
  };

  const reviewNext = () => {
    const pendingList = rows.filter((r) => r.status === 'pending');
    if (pendingList.length === 0) {
      toast.info('No pending qualification requests on this page.');
      return;
    }
    const currentIdx = selected
      ? pendingList.findIndex((r) => getId(r) === getId(selected))
      : -1;
    const nextItem = pendingList[(currentIdx + 1) % pendingList.length];
    openDrawer(nextItem);
  };

  const handleDecision = async (decision) => {
    if (!selected) return;
    if (decision === 'reject' && !note.trim()) {
      toast.error('Please enter a review note before rejecting.');
      return;
    }

    setSubmitting(true);
    try {
      const qualId = getId(selected);
      await organizerAPI.reviewQualification(qualId, {
        decision,
        note: note.trim() || null,
      });
      toast.success(
        decision === 'approve' ? 'Qualification approved.' : 'Qualification rejected.'
      );
      setSelected(null);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not submit review decision.'));
    } finally {
      setSubmitting(false);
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

  // Ringkasan chip & umur request terlama
  const pendingCount =
    meta?.counts?.pending ?? rows.filter((r) => r.status === 'pending').length;
  const approvedCount =
    meta?.counts?.approved ?? rows.filter((r) => r.status === 'approved').length;
  const rejectedCount =
    meta?.counts?.rejected ?? rows.filter((r) => r.status === 'rejected').length;

  const oldestDays = (() => {
    if (meta?.oldestDays !== undefined) return meta.oldestDays;
    const pendingItems = rows.filter((r) => r.status === 'pending' && r.submittedAt);
    if (pendingItems.length === 0) return null;
    const oldestTime = Math.min(...pendingItems.map((r) => new Date(r.submittedAt).getTime()));
    return Math.max(0, Math.floor((Date.now() - oldestTime) / (1000 * 60 * 60 * 24)));
  })();

  const currentPage = meta?.page ?? 1;
  const lastPage = meta?.last_page ?? 1;
  const totalItems = meta?.total ?? rows.length;
  const pages = Array.from({ length: lastPage }, (_, i) => i + 1);

  return (
    <div>
      {/* Header & Inline Event Selector */}
      <h1 className="text-[34px] font-semibold tracking-tight text-emerald-950">
        Qualification review
      </h1>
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
        <span>· Review experience before the start line.</span>
      </div>

      {/* Summary Chips */}
      <div className="mt-6 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="inline-flex items-center rounded-full bg-[#fdf0d5] px-3 py-1 font-medium text-[#a8670f]">
          {pendingCount} pending review
        </span>
        <span className="inline-flex items-center rounded-full bg-[#e3f0e8] px-3 py-1 font-medium text-emerald-800">
          {approvedCount} approved
        </span>
        <span className="inline-flex items-center rounded-full bg-[#fde8e8] px-3 py-1 font-medium text-[#b42318]">
          {rejectedCount} rejected
        </span>
        <span className="ml-1 text-xs text-stone-500">
          {oldestDays === null
            ? 'No pending requests'
            : `Oldest: ${oldestDays} ${oldestDays === 1 ? 'day' : 'days'} ago`}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* Main Card */}
      <div className="mt-5 overflow-hidden rounded-2xl border border-[#eceae2] bg-white">
        {/* Search & Filter Bar */}
        <div className="space-y-3 p-5">
          <div className="relative">
            <MagnifyingGlass className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              placeholder="Search runner or request..."
              aria-label="Search qualification requests"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-11 w-full rounded-xl border border-[#e2e0d8] bg-white pl-11 pr-4 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-800 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-3">
            <select
              aria-label="Status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-xl border border-[#e2e0d8] bg-white px-3.5 pr-8 text-sm text-stone-700 focus:border-emerald-800 focus:outline-none"
            >
              <option value="pending">Status: Pending review</option>
              <option value="approved">Status: Approved</option>
              <option value="rejected">Status: Rejected</option>
              <option value="all">Status: All</option>
            </select>

            <select
              aria-label="Category"
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-xl border border-[#e2e0d8] bg-white px-3.5 pr-8 text-sm text-stone-700 focus:border-emerald-800 focus:outline-none"
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={getId(c)} value={getId(c)}>
                  {formatCategoryLabel(c)}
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
                  <th className="px-6 py-3.5">Runner</th>
                  <th className="px-6 py-3.5">Category</th>
                  <th className="px-6 py-3.5">Claimed race</th>
                  <th className="px-6 py-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eceae2]">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-12 text-center text-sm text-stone-500">
                      No qualification requests found.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => {
                    const badge = STATUS_CHIP[r.status] || {
                      label: r.status || '-',
                      className: 'bg-stone-100 text-stone-600',
                    };
                    const submittedShort = r.submittedAt ? formatDate(r.submittedAt) : r.submittedShort || '-';

                    return (
                      <tr
                        key={getId(r)}
                        onClick={() => openDrawer(r)}
                        className="cursor-pointer transition-colors hover:bg-[#faf9f5]"
                      >
                        <td className="px-6 py-4">
                          <p className="font-semibold text-stone-900">
                            {r.runnerName || r.runner || '-'}
                          </p>
                          <p className="mt-0.5 text-xs text-stone-500">
                            {r.registrationCode || r.code || '-'} · {submittedShort}
                          </p>
                        </td>
                        <td className="px-6 py-4 text-stone-700">{r.category || '-'}</td>
                        <td className="px-6 py-4">
                          <p className="font-semibold text-stone-900">
                            {r.claimedRace || r.race || '-'}
                          </p>
                          <p className="mt-0.5 text-xs text-stone-500">
                            {r.claimedDistance ?? r.distance ?? '-'} km ·{' '}
                            {r.claimedRaceDate ? formatDate(r.claimedRaceDate) : r.raceDate || '-'}
                          </p>
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${badge.className}`}
                          >
                            {badge.label}
                          </span>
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
            Showing {rows.length} of {totalItems} {STATUS_FOOTER_LABEL[status] || ''} requests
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

      {/* Action Bar & Helper Note */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone-500">Select a runner to view their proof of finish.</p>
        <button
          type="button"
          onClick={reviewNext}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-950"
        >
          <ArrowRight className="h-4 w-4" />
          Review next
        </button>
      </div>

      <p className="mt-6 text-sm text-stone-500">
        Approving a qualification does not confirm payment. Runners are notified of every review
        decision by email.
      </p>

      {/* SLIDE-OVER DRAWER: REVIEW QUALIFICATION */}
      {selected && (
        <div className="fixed inset-0 z-40">
          <div
            className="absolute inset-0 bg-emerald-950/30"
            onClick={() => setSelected(null)}
          />
          <aside className="absolute right-0 top-0 flex h-full w-[480px] max-w-full flex-col bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-[#eceae2] px-8 py-6">
              <div>
                <h2 className="text-2xl font-semibold text-stone-900">Review qualification</h2>
                <p className="mt-1 text-sm text-stone-500">
                  Request {selected.registrationCode || selected.code || '-'} · Submitted{' '}
                  {selected.submittedAt
                    ? formatDateTime(selected.submittedAt)
                    : selected.submitted || '-'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close drawer"
                className="text-stone-500 transition hover:text-stone-900"
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto px-8 py-6">
              {/* Runner Info + Status Badge */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-stone-900">
                    {selected.runnerName || selected.runner || '-'}
                  </p>
                  <p className="text-xs text-stone-500">
                    BIB {selected.bibNumber || selected.bib || '-'} · {selected.category || '-'}
                  </p>
                </div>
                <span
                  className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                    (STATUS_CHIP[selected.status] || STATUS_CHIP.pending).className
                  }`}
                >
                  {(STATUS_CHIP[selected.status] || STATUS_CHIP.pending).label}
                </span>
              </div>

              {/* Requirement Box */}
              {selected.requirement && (
                <div className="rounded-xl bg-[#e8f1ea] px-4 py-3">
                  <p className="text-sm font-semibold text-stone-900">
                    Requirement: {selected.requirement}
                  </p>
                  {selected.cutoffDate && (
                    <p className="mt-1 text-xs text-stone-500">
                      Race finish must be on or after {formatDate(selected.cutoffDate)}.
                    </p>
                  )}
                </div>
              )}

              {/* Claimed Race Details */}
              <div>
                <h3 className="font-semibold text-stone-900">Claimed race details</h3>
                <dl className="mt-3 space-y-2.5 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-stone-500">Race</dt>
                    <dd className="text-right font-semibold text-stone-900">
                      {selected.claimedRace || selected.race || '-'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-stone-500">Date / Distance</dt>
                    <dd className="font-semibold text-stone-900">
                      {selected.claimedRaceDate
                        ? formatDate(selected.claimedRaceDate)
                        : selected.raceDate || '-'}{' '}
                      / {selected.claimedDistance ?? selected.distance ?? '-'} km
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-stone-500">Finish time / BIB</dt>
                    <dd className="font-semibold text-stone-900">
                      {selected.claimedFinishTime || selected.finish || '-'} /{' '}
                      {selected.claimedBib || selected.raceBib || '-'}
                    </dd>
                  </div>
                  {selected.resultUrl && (
                    <div className="flex justify-between gap-4">
                      <dt className="text-stone-500">Result link</dt>
                      <dd>
                        <a
                          href={selected.resultUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-emerald-800 underline"
                        >
                          Open
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>
              </div>

              {/* Proof of Finish Preview */}
              {selected.proofUrl && (
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-stone-900">Proof of finish</h3>
                    <a
                      href={selected.proofUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="Open proof in new tab"
                      className="text-stone-500 transition hover:text-stone-900"
                    >
                      <ArrowsOutSimple className="h-4 w-4" />
                    </a>
                  </div>

                  <div className="mt-3 rounded-2xl border border-[#e2e0d8] bg-[#f4f3ee] p-3">
                    {isImageProof(selected.proofUrl, selected.proofName || selected.proofMime) ? (
                      <img
                        src={selected.proofUrl}
                        alt="Proof of finish"
                        className="w-full rounded-lg bg-white object-contain"
                      />
                    ) : (
                      <iframe
                        src={selected.proofUrl}
                        title="Proof of finish document"
                        className="h-[320px] w-full rounded-lg bg-white"
                      />
                    )}
                  </div>

                  {(selected.proofName || selected.proofSize) && (
                    <p className="mt-2 flex items-center gap-2 text-xs text-stone-500">
                      <FileIcon className="h-4 w-4 shrink-0" />
                      <span>
                        {[selected.proofName, selected.proofSize].filter(Boolean).join(' · ')}
                      </span>
                    </p>
                  )}
                </div>
              )}

              {/* Note jika sudah direview */}
              {selected.status !== 'pending' && (
                <div className="rounded-xl bg-[#f4f3ee] px-4 py-3 text-sm">
                  <p className="font-semibold text-stone-900">Review note</p>
                  <p className="mt-1 text-stone-600">{selected.note || 'No note.'}</p>
                </div>
              )}
            </div>

            {/* Form Keputusan (jika masih pending) */}
            {selected.status === 'pending' && (
              <div className="border-t border-[#eceae2] px-8 py-5">
                <label className="text-sm font-semibold text-stone-900">Review note</label>
                <textarea
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Distance and race date meet the requirement."
                  className="mt-2 w-full rounded-xl border border-[#e2e0d8] bg-white px-3.5 py-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                />
                <p className="mt-1.5 text-xs text-stone-500">
                  Required when rejecting. The note is sent to the runner.
                </p>

                <div className="mt-4 flex gap-3">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDecision('approve')}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-emerald-900 px-5 text-sm font-semibold text-white transition hover:bg-emerald-950 disabled:opacity-60"
                  >
                    <Check className="h-4 w-4" />
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDecision('reject')}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#b42318] px-5 text-sm font-semibold text-white transition hover:bg-[#9a1f15] disabled:opacity-60"
                  >
                    <X className="h-4 w-4" />
                    Reject
                  </button>
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}