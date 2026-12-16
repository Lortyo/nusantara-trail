import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowsLeftRight,
  CalendarBlank,
  CheckCircle,
  Clock,
  PaperPlaneTilt,
  Ticket,
  User,
  Warning,
} from '@phosphor-icons/react';
import { getErrorMessage } from '../../api/client';
import { registrationsAPI } from '../../api/registrations';
import { transfersAPI } from '../../api/transfers';
import Spinner from '../../components/ui/Spinner';
import StatusPill from '../../components/ui/StatusPill';
import { buttonPrimary, buttonSecondary } from '../../components/ui/styles';
import { formatDate, formatDateTime } from '../../lib/format';
import { toast } from '../../stores/toastStore';
import { eventsAPI } from '../../api/events';

export default function BibTransfer() {
  const [paid, setPaid] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [regId, setRegId] = useState('');
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const [windowDate, setWindowDate] = useState(null);

  useEffect(() => {
    const selectedReg = paid.find((r) => r.id === regId);
    const eventId = selectedReg?.event_id || selectedReg?.eventId;

    if (!eventId) {
      setWindowDate(selectedReg?.transferDeadline || selectedReg?.eventDate || null);
      return;
    }

    if (selectedReg?.transferDeadline) {
      setWindowDate(selectedReg.transferDeadline);
      return;
    }

    let cancelled = false;
    eventsAPI
      .get(eventId)
      .then((res) => {
        if (cancelled) return;
        const ev = res.data?.event ?? res.data;
        setWindowDate(ev?.transferDeadline || ev?.eventDate || null);
      })
      .catch(() => {
        if (!cancelled) setWindowDate(null);
      });

    return () => {
      cancelled = true;
    };
  }, [regId, paid]);

  const load = useCallback(async () => {
    try {
      const [regs, tr] = await Promise.all([registrationsAPI.my(), transfersAPI.list()]);
      const list = regs.data.filter((r) => r.status === 'paid');
      setPaid(list);
      setTransfers(tr.data);
      setRegId((current) => current || list[0]?.id || '');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const send = async (e) => {
    e.preventDefault();
    setError('');
    setSending(true);
    try {
      await registrationsAPI.transfer(regId, email.trim());
      toast.success('Transfer request sent. The recipient must accept it.');
      setEmail('');
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const respond = async (id, action) => {
    try {
      await transfersAPI.respond(id, action);
      toast.success(action === 'accept' ? 'BIB transferred to you.' : 'Done.');
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  if (loading) return <Spinner />;

  // Ambil deadline transfer dari registrasi yang sedang dipilih jika tersedia
  const selectedReg = paid.find((r) => r.id === regId);
  const transferDeadline = selectedReg?.transferDeadline;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header & Breadcrumb */}
      <div>
        <nav className="mb-2 text-xs font-semibold tracking-wider text-stone-400 uppercase">
          PARTICIPANT PORTAL <span className="mx-1.5">/</span>
          <span className="text-stone-600">BIB TRANSFER</span>
        </nav>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ArrowsLeftRight className="h-6 w-6 text-stone-800" weight="bold" />
            <h1 className="text-2xl font-extrabold tracking-tight text-stone-900">BIB transfer</h1>
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#fdf3d7] text-[#b4781e]">
              <Ticket className="h-4 w-4" weight="duotone" />
            </span>
          </div>

          {/* Info Pills di Kanan Atas */}
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e0d8] bg-white px-3 py-1.5 text-stone-600 shadow-2xs">
              <CalendarBlank className="h-4 w-4 text-stone-500" />
              <span>
                Transfer Window:{' '}
                <strong className="font-semibold text-stone-900">
                  {windowDate ? `Open until ${formatDate(windowDate)}` : 'Open'}
                </strong>
              </span>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e0d8] bg-white px-3 py-1.5 text-stone-600 shadow-2xs">
              <Clock className="h-4 w-4 text-stone-500" />
              <span>
                Available slots: <strong className="font-semibold text-stone-900">{paid.length}</strong>
              </span>
            </div>
          </div>
        </div>

        <p className="mt-1.5 text-sm text-stone-600">
          Give your slot to another registered runner. They must accept, and their profile must be complete.
        </p>
      </div>

      {/* Card Form Send a transfer */}
      <form
        onSubmit={send}
        className="space-y-5 rounded-2xl border border-[#e2e0d8] bg-white p-6 shadow-2xs"
      >
        <div>
          <h2 className="text-lg font-bold text-stone-900">Send a transfer</h2>
          <p className="text-sm text-stone-500">Transfer your race registration to another runner</p>
        </div>

        {paid.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#e2e0d8] bg-[#f8f7f2] p-5 text-center text-sm text-stone-500">
            You have no paid registration that can be transferred.
          </div>
        ) : (
          <>
            {/* Select Registration */}
            <div>
              <label
                htmlFor="registration"
                className="mb-1.5 block text-sm font-semibold text-stone-800"
              >
                Select Registration
              </label>
              <div className="relative">
                <CalendarBlank className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-500" />
                <select
                  id="registration"
                  name="registration"
                  value={regId}
                  onChange={(e) => setRegId(e.target.value)}
                  className="h-11 w-full appearance-none rounded-xl border border-[#e2e0d8] bg-white pr-10 pl-10 text-sm font-medium text-stone-900 transition focus:border-emerald-800 focus:ring-2 focus:ring-emerald-800/15 focus:outline-none"
                >
                  {paid.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.event} · {r.category} · BIB {r.bibNumber ?? '-'}
                    </option>
                  ))}
                </select>
                <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-xs text-stone-400">
                  ▼
                </span>
              </div>
            </div>

            {/* Recipient Email */}
            <div>
              <label
                htmlFor="recipient_email"
                className="mb-1.5 block text-sm font-semibold text-stone-800"
              >
                Recipient email
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-500" />
                <input
                  id="recipient_email"
                  name="recipient_email"
                  type="email"
                  required
                  placeholder="runner@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#e2e0d8] bg-white pr-4 pl-10 text-sm text-stone-900 placeholder:text-stone-400 transition focus:border-emerald-800 focus:ring-2 focus:ring-emerald-800/15 focus:outline-none"
                />
              </div>
              <p className="mt-1.5 text-xs text-stone-500">
                The recipient must already have a Nusantara Trail account.
              </p>
            </div>

            {/* Note Banner */}
            <div className="flex items-start gap-2.5 rounded-xl border border-[#ebdcb9] bg-[#faf4e4] px-4 py-3 text-xs text-[#6e5623]">
              <Warning className="mt-0.5 h-4 w-4 shrink-0 text-[#a87924]" weight="bold" />
              <p>
                <strong className="font-semibold">Note:</strong> BIB transfers are final once accepted
                by the recipient. A transfer fee may apply.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-2 rounded-xl bg-[#164b33] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#103826] disabled:opacity-60"
            >
              <span>{sending ? 'Sending...' : 'Send Transfer Request'}</span>
              {!sending && <ArrowRight className="h-4 w-4" weight="bold" />}
            </button>
          </>
        )}
      </form>

      {/* Requests History */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold text-stone-900">Requests history</h2>
          <span className="inline-flex items-center justify-center rounded-md bg-[#e8e6df] px-2 py-0.5 text-xs font-semibold text-stone-600">
            ({transfers.length})
          </span>
        </div>

        {transfers.length === 0 ? (
          <div className="rounded-2xl border border-[#e2e0d8] bg-white p-6 text-center text-sm text-stone-500">
            No transfer requests yet.
          </div>
        ) : (
          <div className="space-y-3">
            {transfers.map((t) => {
              const isAccepted = t.status === 'accepted';
              const isPending = t.status === 'requested';

              return (
                <article
                  key={t.id}
                  className="rounded-2xl border border-[#e2e0d8] bg-white p-5 shadow-2xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    {/* Kiri: Detail Event & Progress Stepper */}
                    <div className="space-y-1 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-stone-900">{t.event}</span>
                        <span className="text-stone-400">·</span>
                        <span className="rounded-full bg-[#164b33] px-2.5 py-0.5 text-xs font-bold text-white">
                          {t.category}
                        </span>
                      </div>

                      <p className="text-stone-600">
                        {t.direction === 'outgoing' ? 'To' : 'From'}:{' '}
                        <span className="font-medium text-stone-800">{t.counterpart}</span> · BIB{' '}
                        {t.bibNumber ?? '-'}
                      </p>

                      <p className="text-xs text-stone-400">{formatDateTime(t.createdAt)}</p>

                      {/* Mini Progress Stepper (Sent -> Pending -> Accepted) */}
                      <div className="flex flex-wrap items-center gap-2 pt-2 text-xs font-medium">
                        <span className="inline-flex items-center gap-1 text-emerald-800">
                          <PaperPlaneTilt className="h-3.5 w-3.5" />
                          Sent
                        </span>
                        <span className="text-stone-300">→</span>
                        <span
                          className={`inline-flex items-center gap-1 ${
                            isPending || isAccepted ? 'text-emerald-800' : 'text-stone-400'
                          }`}
                        >
                          <Clock className="h-3.5 w-3.5" />
                          Pending
                        </span>
                        <span className="text-stone-300">→</span>
                        {isAccepted ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                            <CheckCircle className="h-3.5 w-3.5" weight="fill" />
                            Accepted
                          </span>
                        ) : (
                          <span className="capitalize text-stone-500">
                            {t.status === 'requested' ? 'Waiting' : t.status}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Kanan: Status Pill & Action */}
                    <div className="flex flex-col items-end gap-2">
                      <StatusPill status={t.status} />
                      {isAccepted && (
                        <span className="text-xs font-medium text-stone-400">Completed</span>
                      )}
                    </div>
                  </div>

                  {/* Tombol Aksi jika masih Requested */}
                  {isPending && (
                    <div className="mt-4 flex gap-2 border-t border-[#f0eee8] pt-3">
                      {t.direction === 'incoming' ? (
                        <>
                          <button
                            type="button"
                            className={buttonPrimary}
                            onClick={() => respond(t.id, 'accept')}
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            className={buttonSecondary}
                            onClick={() => respond(t.id, 'reject')}
                          >
                            Reject
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className={buttonSecondary}
                          onClick={() => respond(t.id, 'cancel')}
                        >
                          Cancel request
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}