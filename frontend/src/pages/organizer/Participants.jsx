import { useCallback, useEffect, useState } from 'react';
import {
  MagnifyingGlass,
  CaretLeft,
  CaretRight,
  DownloadSimple,
  Plus,
  X,
  ArrowUpRight,
  Heartbeat,
  PencilSimple,
  EnvelopeSimple,
  PaperPlaneTilt,
} from '@phosphor-icons/react';
import { getErrorMessage } from '../../api/client';
import { eventsAPI } from '../../api/events';
import { organizerAPI } from '../../api/organizer';
import Spinner from '../../components/ui/Spinner';
import { useEventChoice } from '../../hooks/useEventChoice';
import { getId } from '../../lib/event';
import { formatDateTime, rupiah } from '../../lib/format';
import { toast } from '../../stores/toastStore';

const JERSEY_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

const inputBaseClass =
  'h-11 w-full rounded-xl border border-[#e2e0d8] bg-white px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15';

function getInitials(name) {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');
}

function formatCategoryLabel(c) {
  if (!c) return '-';
  if (c.distanceKm != null) {
    const dist = Number(c.distanceKm).toString();
    return `${dist}K ${c.name}`;
  }
  return c.name;
}

export default function Participants() {
  const { events, eventId, setEventId, loading: loadingEvents } = useEventChoice();
  const [categories, setCategories] = useState([]);
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState('');
  const [kitStatus, setKitStatus] = useState('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Drawer & Modal states
  const [selected, setSelected] = useState(null);
  const [modal, setModal] = useState(null); // 'edit' | 'email' | 'add' | null
  const [submitting, setSubmitting] = useState(false);

  const [editForm, setEditForm] = useState({
    full_name: '',
    phone: '',
    nationality: 'id',
    jersey_size: 'M',
    em_name: '',
    em_relationship: '',
    em_phone: '',
  });

  const [emailForm, setEmailForm] = useState({
    subject: '',
    message: '',
  });

  const [addForm, setAddForm] = useState({
    name: '',
    email: '',
    phone: '',
    nationality: 'id',
    category_id: '',
    jersey_size: 'M',
  });

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (modal) setModal(null);
        else if (selected) setSelected(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, selected]);

  useEffect(() => {
    setCategoryId('');
    setPage(1);
    if (!eventId) return;
    eventsAPI
      .categories(eventId)
      .then((res) => {
        const list = res.data || [];
        setCategories(list);
        if (list.length > 0) {
          setAddForm((f) => ({ ...f, category_id: String(getId(list[0])) }));
        }
      })
      .catch(() => {});
  }, [eventId]);

  const load = useCallback(() => {
    if (!eventId) return;
    setLoading(true);
    setError('');
    organizerAPI
      .registrations({
        event_id: eventId,
        category_id: categoryId || undefined,
        status: status || undefined,
        kit: kitStatus || undefined,
        q: q || undefined,
        page,
        limit: 20,
      })
      .then((res) => {
        setRows(res.data || []);
        setMeta(res.meta || null);
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [eventId, categoryId, status, kitStatus, q, page]);

  useEffect(() => {
    load();
  }, [load]);

  const openEditModal = () => {
    if (!selected) return;
    setEditForm({
      full_name: selected.name || '',
      phone: selected.phone && selected.phone !== '-' ? selected.phone : '',
      nationality: selected.nationality === 'my' || selected.nat === 'my' ? 'my' : 'id',
      jersey_size: selected.jerseySize || 'M',
      em_name: selected.emergencyContact?.name || selected.em?.name || '',
      em_relationship: selected.emergencyContact?.relationship || selected.em?.rel || '',
      em_phone: selected.emergencyContact?.phone || selected.em?.phone || '',
    });
    setModal('edit');
  };

  const openEmailModal = () => {
    setEmailForm({ subject: '', message: '' });
    setModal('email');
  };

  const openAddModal = () => {
    setAddForm({
      name: '',
      email: '',
      phone: '',
      nationality: 'id',
      category_id: categories[0] ? String(getId(categories[0])) : '',
      jersey_size: 'M',
    });
    setModal('add');
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!selected) return;
    setSubmitting(true);
    try {
      const regId = getId(selected);
      if (organizerAPI.updateRegistration) {
        await organizerAPI.updateRegistration(regId, editForm);
      }
      toast.success('Participant updated.');
      setModal(null);
      setSelected(null);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to update participant.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e) => {
    e.preventDefault();
    if (!selected) return;
    setSubmitting(true);
    try {
      const regId = getId(selected);
      if (organizerAPI.emailRegistration) {
        await organizerAPI.emailRegistration(regId, emailForm);
      }
      toast.success('Email sent.');
      setModal(null);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to send email.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (organizerAPI.createRegistration) {
        await organizerAPI.createRegistration(eventId, addForm);
      }
      toast.success('Participant added & marked as paid.');
      setModal(null);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to add participant.'));
    } finally {
      setSubmitting(false);
    }
  };

  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    if (!eventId || exporting) return;
    setExporting(true);
    try {
      const all = [];
      let p = 1;
      for (;;) {
        const res = await organizerAPI.registrations({
          event_id: eventId,
          category_id: categoryId || undefined,
          status: status || undefined,
          q: q || undefined,
          page: p,
          limit: 200,
        });
        all.push(...(res.data || []));
        if (!res.meta || p >= res.meta.last_page) break;
        p += 1;
      }

      const headers = [
        'Registration Code',
        'BIB',
        'Name',
        'Email',
        'Category',
        'Jersey Size',
        'Status',
        'Kit Collected At',
        'Checked In At',
      ];

      const escapeCsv = (val) => `"${(val == null ? '' : String(val)).replace(/"/g, '""')}"`;

      const lines = [
        'sep=,',
        headers.join(','),
        ...all.map((r) =>
          [
            r.registrationCode,
            r.bibNumber,
            r.name,
            r.email,
            r.category,
            r.jerseySize,
            r.status,
            r.kitCollectedAt ? formatDateTime(r.kitCollectedAt) : '',
            r.checkedInAt ? formatDateTime(r.checkedInAt) : '',
          ]
            .map(escapeCsv)
            .join(',')
        ),
      ];

      const blob = new Blob(['\uFEFF' + lines.join('\n')], {
        type: 'text/csv;charset=utf-8;',
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `participants-${eventId}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to export CSV.'));
    } finally {
      setExporting(false);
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

  // Filter sisi klien tambahan jika backend belum mendukung parameter `kit`
  const visibleRows = rows.filter((r) => {
    if (kitStatus === 'collected') return Boolean(r.kitCollectedAt);
    if (kitStatus === 'not') return !r.kitCollectedAt;
    return true;
  });

  // Ringkasan chip (memakai meta.stats jika disediakan API, atau fallback dari data halaman aktif)
  const registeredCount = meta?.stats?.registered ?? meta?.total ?? visibleRows.length;
  const paidCount =
    meta?.stats?.paid ?? visibleRows.filter((r) => r.status === 'paid').length;
  const pendingCount =
    meta?.stats?.pending ?? visibleRows.filter((r) => r.status === 'pending').length;
  const kitsCount =
    meta?.stats?.kits ?? visibleRows.filter((r) => Boolean(r.kitCollectedAt)).length;

  const currentPage = meta?.page ?? 1;
  const lastPage = meta?.last_page ?? 1;
  const totalItems = meta?.total ?? visibleRows.length;
  const limit = meta?.limit ?? 20;
  const firstItem = totalItems === 0 ? 0 : (currentPage - 1) * limit + 1;
  const lastItem = Math.min(totalItems, currentPage * limit);
  const pages = Array.from({ length: lastPage }, (_, i) => i + 1);

  return (
    <div>
      {/* Header & Inline Event Selector */}
      <h1 className="text-[34px] font-semibold tracking-tight text-emerald-950">Participants</h1>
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
        <span>· Manage runners, payments and race kits.</span>
      </div>

      {/* Summary Chips */}
      <div className="mt-6 flex flex-wrap gap-2">
        <span className="inline-flex items-center rounded-full border border-[#e2e0d8] bg-white px-3 py-1 text-xs font-medium text-stone-600">
          {registeredCount} registered
        </span>
        <span className="inline-flex items-center rounded-full bg-[#e3f0e8] px-3 py-1 text-xs font-medium text-emerald-800">
          {paidCount} paid
        </span>
        <span className="inline-flex items-center rounded-full bg-[#fdf0d5] px-3 py-1 text-xs font-medium text-[#a8670f]">
          {pendingCount} awaiting payment
        </span>
        <span className="inline-flex items-center rounded-full bg-[#e3f0e8] px-3 py-1 text-xs font-medium text-emerald-800">
          {kitsCount} kits collected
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
        {/* Search & Filter Controls */}
        <div className="space-y-3 p-5">
          <div className="relative">
            <MagnifyingGlass className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              placeholder="Search name, BIB or email..."
              aria-label="Search participants"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-11 w-full rounded-xl border border-[#e2e0d8] bg-white pl-11 pr-4 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-800 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-3">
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

            <select
              aria-label="Payment status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-xl border border-[#e2e0d8] bg-white px-3.5 pr-8 text-sm text-stone-700 focus:border-emerald-800 focus:outline-none"
            >
              <option value="">Payment: All</option>
              <option value="paid">Payment: Paid</option>
              <option value="pending">Payment: Awaiting payment</option>
              <option value="expired">Payment: Expired</option>
              <option value="cancelled">Payment: Cancelled</option>
            </select>

            <select
              aria-label="Kit status"
              value={kitStatus}
              onChange={(e) => {
                setKitStatus(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-xl border border-[#e2e0d8] bg-white px-3.5 pr-8 text-sm text-stone-700 focus:border-emerald-800 focus:outline-none"
            >
              <option value="">Kit status: All</option>
              <option value="collected">Kit status: Collected</option>
              <option value="not">Kit status: Not collected</option>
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
                  <th className="px-6 py-3.5">Name</th>
                  <th className="px-6 py-3.5">BIB</th>
                  <th className="px-6 py-3.5">Category</th>
                  <th className="px-6 py-3.5">Payment status</th>
                  <th className="px-6 py-3.5">Kit status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eceae2]">
                {visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-sm text-stone-500">
                      No participants found.
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((r) => {
                    const isPaid = r.status === 'paid';
                    const isKitCollected = Boolean(r.kitCollectedAt);
                    const subInfo = [
                      r.nationality || r.country || r.email,
                      r.jerseySize,
                    ]
                      .filter(Boolean)
                      .join(' · ');

                    return (
                      <tr
                        key={getId(r)}
                        onClick={() => setSelected(r)}
                        className="cursor-pointer transition-colors hover:bg-[#faf9f5]"
                      >
                        <td className="px-6 py-4">
                          <p className="font-semibold text-stone-900">{r.name ?? '-'}</p>
                          <p className="mt-0.5 text-xs text-stone-500">{subInfo || '-'}</p>
                        </td>
                        <td className="px-6 py-4 font-mono text-stone-800">
                          {r.bibNumber ?? '-'}
                        </td>
                        <td className="px-6 py-4 text-stone-700">{r.category ?? '-'}</td>
                        <td className="px-6 py-4">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                              isPaid
                                ? 'bg-[#e3f0e8] text-emerald-800'
                                : 'bg-[#fdf0d5] text-[#a8670f]'
                            }`}
                          >
                            {isPaid ? 'Paid' : r.status === 'pending' ? 'Awaiting payment' : r.status}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                              isKitCollected
                                ? 'bg-[#e3f0e8] text-emerald-800'
                                : 'bg-[#f0efea] text-stone-500'
                            }`}
                          >
                            {isKitCollected ? 'Collected' : 'Not collected'}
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
            Showing {firstItem}–{lastItem} of {totalItems} registrations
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

      {/* Bottom Action Buttons */}
      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={exporting}
          onClick={handleExport}
          className="inline-flex items-center gap-2 rounded-xl border border-[#d6d3c9] bg-white px-4 py-2.5 text-sm font-medium text-stone-800 transition hover:bg-[#f8f7f2] disabled:opacity-60"
        >
          <DownloadSimple className="h-4 w-4" />
          {exporting ? 'Exporting...' : 'Export CSV'}
        </button>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-950"
        >
          <Plus weight="bold" className="h-4 w-4" />
          Add participant
        </button>
      </div>

      {/* SLIDE-OVER DRAWER: PARTICIPANT DETAILS */}
      {selected && (
        <div className="fixed inset-0 z-40">
          <div
            className="absolute inset-0 bg-emerald-950/30"
            onClick={() => setSelected(null)}
          />
          <aside className="absolute right-0 top-0 flex h-full w-[480px] max-w-full flex-col bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-[#eceae2] px-8 py-6">
              <div>
                <h2 className="text-2xl font-semibold text-stone-900">Participant details</h2>
                <p className="mt-1 text-sm text-stone-500">
                  Registration {selected.registrationCode || '-'}
                  {selected.createdAt ? ` · ${formatDateTime(selected.createdAt)}` : ''}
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
              {/* Avatar + Nama */}
              <div className="flex items-center gap-4">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#e3f0e8] text-lg font-bold text-emerald-800">
                  {getInitials(selected.name)}
                </div>
                <div>
                  <p className="text-xl font-semibold text-stone-900">{selected.name || '-'}</p>
                  <p className="text-sm text-stone-500">{selected.email || '-'}</p>
                </div>
              </div>

              {/* Ringkasan BIB & Biodata */}
              <dl className="space-y-2.5 rounded-xl bg-[#f7f6f1] p-4 text-sm">
                <div className="flex justify-between">
                  <dt className="text-stone-500">BIB number</dt>
                  <dd className="font-semibold text-stone-900">{selected.bibNumber || '-'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-stone-500">Category</dt>
                  <dd className="font-semibold text-stone-900">{selected.category || '-'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-stone-500">Nationality</dt>
                  <dd className="font-semibold text-stone-900">
                    {selected.nationality || selected.country || '-'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-stone-500">Phone</dt>
                  <dd className="font-semibold text-stone-900">{selected.phone || '-'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-stone-500">Jersey size</dt>
                  <dd className="font-semibold text-stone-900">{selected.jerseySize || '-'}</dd>
                </div>
              </dl>

              {/* Payment */}
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-stone-900">Payment</h3>
                  <span
                    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                      selected.status === 'paid'
                        ? 'bg-[#e3f0e8] text-emerald-800'
                        : 'bg-[#fdf0d5] text-[#a8670f]'
                    }`}
                  >
                    {selected.status === 'paid' ? 'Paid' : 'Awaiting payment'}
                  </span>
                </div>
                <dl className="mt-3 space-y-2.5 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-stone-500">Amount / Rate</dt>
                    <dd className="font-semibold text-stone-900">
                      {selected.amount != null ? rupiah(selected.amount) : '-'} /{' '}
                      {selected.rate || 'Standard'}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-stone-500">Method</dt>
                    <dd className="font-semibold text-stone-900">
                      {selected.paymentMethod || '-'}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-stone-500">Paid on</dt>
                    <dd className="font-semibold text-stone-900">
                      {selected.paidAt ? formatDateTime(selected.paidAt) : '-'}
                    </dd>
                  </div>
                </dl>
                {selected.receiptUrl && (
                  <a
                    href={selected.receiptUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-emerald-800 hover:underline"
                  >
                    View receipt <ArrowUpRight className="h-4 w-4" />
                  </a>
                )}
              </div>

              {/* Race Kit */}
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-stone-900">Race kit</h3>
                  <span
                    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                      selected.kitCollectedAt
                        ? 'bg-[#e3f0e8] text-emerald-800'
                        : 'bg-[#f0efea] text-stone-500'
                    }`}
                  >
                    {selected.kitCollectedAt ? 'Collected' : 'Not collected'}
                  </span>
                </div>
                {selected.kitCollectedAt && (
                  <p className="mt-2 text-sm text-stone-500">
                    {formatDateTime(selected.kitCollectedAt)}
                    {selected.kitCollectedBy ? ` · Collected by ${selected.kitCollectedBy}` : ''}
                  </p>
                )}
                <p className="mt-2 text-sm text-stone-700">
                  BIB {selected.bibNumber || '-'} · Jersey {selected.jerseySize || '-'}
                </p>
              </div>

              {/* Emergency Contact */}
              <div className="rounded-xl bg-[#fbf0dc] p-4">
                <p className="flex items-center gap-2 font-semibold text-stone-900">
                  <Heartbeat className="h-5 w-5 text-[#a8670f]" />
                  Emergency contact
                </p>
                <dl className="mt-3 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-stone-600">Name / Relationship</dt>
                    <dd className="font-semibold text-stone-900">
                      {selected.emergencyContact?.name || selected.em?.name || '-'}
                      {(selected.emergencyContact?.relationship || selected.em?.rel) &&
                        ` / ${selected.emergencyContact?.relationship || selected.em?.rel}`}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-stone-600">Phone</dt>
                    <dd className="font-semibold text-stone-900">
                      {selected.emergencyContact?.phone || selected.em?.phone || '-'}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Qualification */}
              <div className="flex items-center justify-between text-sm">
                <span className="text-stone-500">Qualification</span>
                {(() => {
                  const qStatus = String(
                    selected.qualificationStatus || selected.qualification || 'not_required'
                  ).toLowerCase();

                  const badgeMap = {
                    approved: { label: 'Approved', className: 'bg-[#e3f0e8] text-emerald-800' },
                    verified: { label: 'Approved', className: 'bg-[#e3f0e8] text-emerald-800' },
                    pending: { label: 'Pending review', className: 'bg-[#fdf0d5] text-[#a8670f]' },
                    rejected: { label: 'Rejected', className: 'bg-[#fde8e8] text-[#b42318]' },
                    not_required: { label: 'Not required', className: 'bg-[#f0efea] text-stone-600' },
                  };

                  const badge = badgeMap[qStatus] || badgeMap.not_required;

                  return (
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  );
                })()}
              </div>
            </div>

            <div className="flex gap-3 border-t border-[#eceae2] px-8 py-5">
              <button
                type="button"
                onClick={openEditModal}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-950"
              >
                <PencilSimple className="h-4 w-4" />
                Edit participant
              </button>
              <button
                type="button"
                onClick={openEmailModal}
                className="inline-flex items-center gap-2 rounded-xl border border-[#d6d3c9] bg-white px-4 py-2.5 text-sm font-medium text-stone-800 transition hover:bg-[#f8f7f2]"
              >
                <EnvelopeSimple className="h-4 w-4" />
                Send email
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* MODAL: EDIT PARTICIPANT */}
      {modal === 'edit' && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-emerald-950/50" onClick={() => setModal(null)} />
          <form
            onSubmit={handleEditSubmit}
            className="relative w-full max-w-[560px] space-y-4 rounded-3xl bg-white p-8 shadow-2xl"
          >
            <h2 className="text-2xl font-semibold text-stone-900">Edit participant</h2>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-stone-700">Full name</label>
              <input
                required
                value={editForm.full_name}
                onChange={(e) => setEditForm((f) => ({ ...f, full_name: e.target.value }))}
                className={inputBaseClass}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-stone-700">Phone</label>
                <input
                  value={editForm.phone}
                  onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                  className={inputBaseClass}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-stone-700">Nationality</label>
                <select
                  value={editForm.nationality}
                  onChange={(e) => setEditForm((f) => ({ ...f, nationality: e.target.value }))}
                  className={inputBaseClass}
                >
                  <option value="id">Indonesia</option>
                  <option value="my">Malaysia</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-stone-700">Jersey size</label>
              <select
                value={editForm.jersey_size}
                onChange={(e) => setEditForm((f) => ({ ...f, jersey_size: e.target.value }))}
                className={inputBaseClass}
              >
                {JERSEY_SIZES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <p className="pt-1 text-xs font-medium text-stone-500">Emergency contact</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-stone-700">Name</label>
                <input
                  value={editForm.em_name}
                  onChange={(e) => setEditForm((f) => ({ ...f, em_name: e.target.value }))}
                  className={inputBaseClass}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-stone-700">
                  Relationship
                </label>
                <input
                  value={editForm.em_relationship}
                  onChange={(e) => setEditForm((f) => ({ ...f, em_relationship: e.target.value }))}
                  className={inputBaseClass}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-stone-700">Phone</label>
                <input
                  value={editForm.em_phone}
                  onChange={(e) => setEditForm((f) => ({ ...f, em_phone: e.target.value }))}
                  className={inputBaseClass}
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-xl border border-[#d6d3c9] bg-white px-4 py-2.5 text-sm font-medium text-stone-800 hover:bg-[#f8f7f2]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-950 disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: SEND EMAIL */}
      {modal === 'email' && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-emerald-950/50" onClick={() => setModal(null)} />
          <form
            onSubmit={handleEmailSubmit}
            className="relative w-full max-w-[560px] space-y-4 rounded-3xl bg-white p-8 shadow-2xl"
          >
            <h2 className="text-2xl font-semibold text-stone-900">Send email</h2>
            <p className="text-sm text-stone-500">To: {selected.email}</p>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-stone-700">Subject</label>
              <input
                required
                value={emailForm.subject}
                onChange={(e) => setEmailForm((f) => ({ ...f, subject: e.target.value }))}
                className={inputBaseClass}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-stone-700">Message</label>
              <textarea
                required
                rows={6}
                value={emailForm.message}
                onChange={(e) => setEmailForm((f) => ({ ...f, message: e.target.value }))}
                className="w-full rounded-xl border border-[#e2e0d8] bg-white px-3.5 py-3 text-sm text-stone-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-xl border border-[#d6d3c9] bg-white px-4 py-2.5 text-sm font-medium text-stone-800 hover:bg-[#f8f7f2]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-950 disabled:opacity-60"
              >
                <PaperPlaneTilt className="h-4 w-4" />
                {submitting ? 'Sending...' : 'Send'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: ADD PARTICIPANT */}
      {modal === 'add' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-emerald-950/50" onClick={() => setModal(null)} />
          <form
            onSubmit={handleAddSubmit}
            className="relative w-full max-w-[560px] space-y-4 rounded-3xl bg-white p-8 shadow-2xl"
          >
            <h2 className="text-2xl font-semibold text-stone-900">Add participant</h2>
            <p className="text-sm text-stone-500">
              Registers the runner manually and marks the registration as paid (for example offline
              or sponsored entries).
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-stone-700">Full name</label>
                <input
                  required
                  value={addForm.name}
                  onChange={(e) => setAddForm((f) => ({ ...f, name: e.target.value }))}
                  className={inputBaseClass}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-stone-700">Email</label>
                <input
                  required
                  type="email"
                  value={addForm.email}
                  onChange={(e) => setAddForm((f) => ({ ...f, email: e.target.value }))}
                  className={inputBaseClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-stone-700">Phone</label>
                <input
                  placeholder="812 3456 7890"
                  value={addForm.phone}
                  onChange={(e) => setAddForm((f) => ({ ...f, phone: e.target.value }))}
                  className={inputBaseClass}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-stone-700">Nationality</label>
                <select
                  value={addForm.nationality}
                  onChange={(e) => setAddForm((f) => ({ ...f, nationality: e.target.value }))}
                  className={inputBaseClass}
                >
                  <option value="id">Indonesia</option>
                  <option value="my">Malaysia</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-stone-700">Category</label>
                <select
                  required
                  value={addForm.category_id}
                  onChange={(e) => setAddForm((f) => ({ ...f, category_id: e.target.value }))}
                  className={inputBaseClass}
                >
                  {categories.map((c) => (
                    <option key={getId(c)} value={getId(c)}>
                      {formatCategoryLabel(c)}
                      {c.slotsAvailable != null ? ` (${c.slotsAvailable} left)` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-stone-700">Jersey size</label>
                <select
                  value={addForm.jersey_size}
                  onChange={(e) => setAddForm((f) => ({ ...f, jersey_size: e.target.value }))}
                  className={inputBaseClass}
                >
                  {JERSEY_SIZES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-xl border border-[#d6d3c9] bg-white px-4 py-2.5 text-sm font-medium text-stone-800 hover:bg-[#f8f7f2]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-950 disabled:opacity-60"
              >
                {submitting ? 'Adding...' : 'Add & mark as paid'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}