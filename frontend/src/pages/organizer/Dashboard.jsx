import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  DownloadSimple,
  Mountains,
  Users,
  Wallet,
  Flag,
  Package,
  SealWarning,
  SealCheck,
  ArrowRight,
} from '@phosphor-icons/react';
import { getErrorMessage } from '../../api/client';
import { organizerAPI } from '../../api/organizer';
import Spinner from '../../components/ui/Spinner';
import { buttonPrimary } from '../../components/ui/styles';
import { useEventChoice } from '../../hooks/useEventChoice';
import { getId } from '../../lib/event';
import { formatDate, rupiah } from '../../lib/format';
import { toast } from '../../stores/toastStore';

const STATUS_LABELS = {
  open: 'Registration open',
  draft: 'Draft',
  closed: 'Registration closed',
  finished: 'Completed',
};

function StatCard({ label, value, sub, icon: Icon, compactValue = false }) {
  return (
    <div className="rounded-2xl border border-[#eceae2] bg-white p-6">
      <div className="flex items-center justify-between text-sm text-stone-500">
        <span>{label}</span>
        {Icon && <Icon className="h-5 w-5 text-stone-400" />}
      </div>
      <p
        className={`mt-3 font-semibold leading-none text-stone-900 ${
          compactValue ? 'text-[30px] sm:text-[34px]' : 'text-[38px] sm:text-[42px]'
        }`}
      >
        {value}
      </p>
      {sub && <p className="mt-4 text-sm text-stone-500">{sub}</p>}
    </div>
  );
}

export default function Dashboard() {
  const { events, eventId, setEventId, loading: loadingEvents } = useEventChoice();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!eventId) return undefined;
    let cancelled = false;
    const load = () =>
      organizerAPI
        .summary({ event_id: eventId })
        .then((res) => {
          if (cancelled) return;
          setData(res.data);
          setError('');
        })
        .catch((err) => !cancelled && setError(getErrorMessage(err)));

    load();
    const timer = setInterval(load, 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [eventId]);

const handleExport = async () => {
  if (!eventId || exporting) return;
  setExporting(true);
  try {
    // Ambil seluruh halaman registrations dari endpoint yang sudah aktif
    const all = [];
    let page = 1;
    for (;;) {
      const res = await organizerAPI.registrations({
        event_id: eventId,
        page,
        limit: 200,
      });
      all.push(...(res.data || []));
      if (!res.meta || page >= res.meta.last_page) break;
      page += 1;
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

    const escapeCsv = (val) => {
      const str = val == null ? '' : String(val);
      return `"${str.replace(/"/g, '""')}"`;
    };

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
          r.kitCollectedAt,
          r.checkedInAt,
        ]
          .map(escapeCsv)
          .join(',')
      ),
    ];

    // Tambah BOM (\uFEFF) supaya rapi saat dibuka di Microsoft Excel
    const blob = new Blob(['\uFEFF' + lines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = activeEvent?.slug || eventId;
    a.download = `race-report-${slug}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  } catch (err) {
    toast.error(getErrorMessage(err, 'Failed to export report.'));
  } finally {
    setExporting(false);
  }
};

  if (loadingEvents) return <Spinner />;

  if (events.length === 0) {
    return (
      <div className="rounded-2xl border border-[#eceae2] bg-white p-10 text-center text-sm text-stone-500">
        <p>You have not created any event yet.</p>
        <Link to="/organizer/events/new" className={`${buttonPrimary} mt-4 inline-flex`}>
          Create your first event
        </Link>
      </div>
    );
  }

  const activeEvent = events.find((e) => String(getId(e)) === String(eventId)) || events[0];
  const eventLocation = [activeEvent?.location?.city, activeEvent?.location?.province]
    .filter(Boolean)
    .join(', ');

  const filledCount = data ? Math.max(0, (data.quota || 0) - (data.quotaRemaining || 0)) : 0;
  const filledPct = data?.quota ? Math.round((filledCount / data.quota) * 100) : 0;
  const kitsPct = data?.totalRegistrations
    ? Math.round(((data.kitCollected || 0) / data.totalRegistrations) * 100)
    : 0;

  const pendingQualifications = data?.pendingQualifications ?? 0;
  const oldestQualificationDays = data?.oldestQualificationDays ?? 0;
  const recentRegistrations = data?.recentRegistrations ?? [];

  return (
    <div className="space-y-6">
      {/* Header & Export */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[34px] font-semibold tracking-tight text-emerald-950">
            Race overview
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            A clear view of your race, from registration to the start line.
          </p>
        </div>

        {activeEvent && (
          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            className="inline-flex items-center gap-2 rounded-xl border border-[#d6d3c9] bg-white px-4 py-2.5 text-sm font-medium text-stone-800 transition hover:bg-[#f8f7f2] disabled:opacity-60"
          >
            <DownloadSimple className="h-4 w-4" />
            {exporting ? 'Exporting...' : 'Export report'}
          </button>
        )}
      </div>

      {/* Active Event Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#cfe3d6] bg-[#eaf3ed] px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <Mountains className="h-6 w-6 text-emerald-800" />
          <select
            value={eventId}
            onChange={(e) => setEventId(e.target.value)}
            aria-label="Select event"
            className="cursor-pointer bg-transparent pr-4 font-semibold text-stone-900 focus:outline-none"
          >
            {events.map((ev) => (
              <option key={getId(ev)} value={getId(ev)}>
                {ev.name}
              </option>
            ))}
          </select>

          {(activeEvent?.eventDate || eventLocation) && (
            <span className="text-sm text-stone-500">
              {[
                activeEvent?.eventDate ? formatDate(activeEvent.eventDate) : null,
                eventLocation,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
        </div>

        <span className="text-sm font-semibold text-emerald-800">
          {STATUS_LABELS[activeEvent?.status] || ''}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {!data ? (
        !error && <Spinner />
      ) : (
        <>
          {/* 4 Kartu Statistik */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total registrations"
              value={data.totalRegistrations}
              sub={
                data.recentWeekRegistrations != null
                  ? `+${data.recentWeekRegistrations} in the last 7 days`
                  : `${data.paid} paid · ${data.pending} pending`
              }
              icon={Users}
            />
            <StatCard
              label="Revenue"
              value={rupiah(data.revenue)}
              sub={`${data.paid} paid · ${data.pending} awaiting payment`}
              icon={Wallet}
              compactValue
            />
            <StatCard
              label="Slots remaining"
              value={data.quotaRemaining}
              sub={`${filledPct}% of total capacity filled`}
              icon={Flag}
            />
            <StatCard
              label="Kits collected"
              value={data.kitCollected}
              sub={`${kitsPct}% of registered runners`}
              icon={Package}
            />
          </div>

          {/* Category Quotas + Qualification Request Card */}
          <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
            <section className="rounded-2xl border border-[#eceae2] bg-white p-7">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-semibold text-stone-900">Category quotas</h2>
                <span className="text-sm text-stone-500">
                  {filledCount} / {data.quota} slots
                </span>
              </div>

              <div className="mt-6 space-y-6">
                {data.categories.map((c) => {
                  const pct = c.quota
                    ? Math.min(100, Math.round((c.registered / c.quota) * 100))
                    : 0;
                  return (
                    <div key={c.id}>
                      <div className="flex justify-between text-sm">
                        <span className="font-semibold text-stone-900">{c.name}</span>
                        <span className="text-stone-500">
                          {c.registered} / {c.quota} · {c.slotsAvailable} left
                        </span>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e8efe9]">
                        <div
                          className="h-2 rounded-full bg-emerald-800 transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                {data.categories.length === 0 && (
                  <p className="text-sm text-stone-500">No categories yet for this event.</p>
                )}
              </div>
            </section>

            {pendingQualifications > 0 ? (
              <section className="rounded-2xl border border-[#f1dfb8] bg-[#fbf0dc] p-7">
                <SealWarning className="h-8 w-8 text-[#a8670f]" />
                <h2 className="mt-3 text-[26px] font-semibold leading-tight text-stone-900">
                  {pendingQualifications} qualification{' '}
                  {pendingQualifications === 1 ? 'request' : 'requests'} waiting for review
                </h2>
                <p className="mt-3 text-sm text-[#a8670f]">
                  The oldest request was submitted {oldestQualificationDays}{' '}
                  {oldestQualificationDays === 1 ? 'day' : 'days'} ago. Keep runners moving toward
                  the start line.
                </p>
                <Link
                  to="/organizer/qualifications?next=1"
                  className="mt-5 inline-flex items-center gap-2 rounded-xl border border-[#d6c299] bg-white/80 px-4 py-2.5 text-sm font-medium text-stone-900 transition hover:bg-white"
                >
                  <ArrowRight className="h-4 w-4" />
                  Review qualifications
                </Link>
              </section>
            ) : (
              <section className="rounded-2xl border border-[#eceae2] bg-white p-7">
                <SealCheck className="h-8 w-8 text-emerald-800" />
                <h2 className="mt-3 text-xl font-semibold text-stone-900">
                  No qualification requests waiting
                </h2>
                <p className="mt-2 text-sm text-stone-500">
                  New requests from runners will appear here for review.
                </p>
              </section>
            )}
          </div>

          {/* Tabel Recent Registrations */}
          <section className="overflow-hidden rounded-2xl border border-[#eceae2] bg-white">
            <div className="flex items-center justify-between p-7 pb-5">
              <h2 className="text-xl font-semibold text-stone-900">Recent registrations</h2>
              <Link
                to="/organizer/participants"
                className="text-sm font-semibold text-emerald-800 hover:underline"
              >
                View all participants →
              </Link>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f8f7f2] text-xs font-medium uppercase tracking-wide text-stone-500">
                  <tr>
                    <th className="px-6 py-3.5">Participant</th>
                    <th className="px-6 py-3.5">BIB</th>
                    <th className="px-6 py-3.5">Category</th>
                    <th className="px-6 py-3.5">Registered</th>
                    <th className="px-6 py-3.5">Payment</th>
                    <th className="px-6 py-3.5">Kit status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eceae2]">
                  {recentRegistrations.length > 0 ? (
                    recentRegistrations.map((r) => (
                      <tr key={r.id || r.bib}>
                        <td className="px-6 py-4">
                          <p className="font-semibold text-stone-900">{r.name}</p>
                          <p className="text-xs text-stone-500">{r.email}</p>
                        </td>
                        <td className="px-6 py-4 text-stone-700">{r.bib || '-'}</td>
                        <td className="px-6 py-4 text-stone-700">{r.category}</td>
                        <td className="px-6 py-4 text-stone-500">{r.registered}</td>
                        <td className="px-6 py-4">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                              r.paid
                                ? 'bg-[#e3f0e8] text-emerald-800'
                                : 'bg-[#fdf0d5] text-[#a8670f]'
                            }`}
                          >
                            {r.paid ? 'Paid' : 'Awaiting payment'}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                              r.kit
                                ? 'bg-[#e3f0e8] text-emerald-800'
                                : 'bg-[#f0efea] text-stone-500'
                            }`}
                          >
                            {r.kit ? 'Collected' : 'Not collected'}
                          </span>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} className="px-6 py-10 text-center text-sm text-stone-500">
                        No registrations yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between border-t border-[#eceae2] px-7 py-4 text-xs text-stone-500">
              <span>Showing the {recentRegistrations.length} most recent registrations</span>
              <span>Updates automatically every 30 seconds</span>
            </div>
          </section>
        </>
      )}
    </div>
  );
}