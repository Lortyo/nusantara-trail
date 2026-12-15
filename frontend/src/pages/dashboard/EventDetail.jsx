import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { getErrorMessage } from '../../api/client';
import { eventsAPI } from '../../api/events';
import { registrationsAPI } from '../../api/registrations';
import Spinner from '../../components/ui/Spinner';
import { inputClass } from '../../components/ui/styles';
import { canRegister, eventState, formatLocation, getId } from '../../lib/event';
import { formatDate, formatDateTime, rupiah } from '../../lib/format';
import { useAuthStore } from '../../stores/authStore';
import { toast } from '../../stores/toastStore';

const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

const STATE_BADGE = {
  open: { label: 'REGISTRATION OPEN', className: 'bg-[#e3f1e7] text-[#1d6b3b]' },
  spots_left: { label: 'SPOTS LEFT', className: 'bg-[#fdeee3] text-[#d9541c]' },
  waitlist: { label: 'WAITLIST', className: 'bg-amber-50 text-amber-700 border border-amber-200' },
  opening_soon: { label: 'OPENING SOON', className: 'bg-gray-100 text-gray-600' },
  closed: { label: 'REGISTRATION CLOSED', className: 'bg-gray-100 text-gray-600' },
  finished: { label: 'FINISHED', className: 'bg-gray-100 text-gray-600' },
};

export default function EventDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);

  const [event, setEvent] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [jersey, setJersey] = useState('M');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    eventsAPI
      .get(id)
      .then((res) => {
        if (cancelled) return;
        setEvent(res.data.event);
        setCategories(res.data.categories);
      })
      .catch((err) => !cancelled && setError(getErrorMessage(err, 'Event not found.')))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Perbarui kuota setiap 10 detik selama tab terlihat
  useEffect(() => {
    if (!event) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      eventsAPI
        .categories(id)
        .then((res) => setCategories(res.data))
        .catch(() => {});
    }, 10000);
    return () => clearInterval(timer);
  }, [event, id]);

  if (loading) return <Spinner />;

  if (error || !event) {
    return (
      <div className="mx-auto max-w-5xl py-12">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-10 text-center">
          <p className="text-sm text-gray-600">{error || 'Event not found.'}</p>
          <Link
            to="/dashboard/events"
            className="mt-4 inline-block bg-black hover:bg-gray-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition"
          >
            Back to events
          </Link>
        </div>
      </div>
    );
  }

  const state = eventState(event, categories);
  const open = canRegister(state);
  const selected = categories.find((c) => getId(c) === categoryId);
  const badge = STATE_BADGE[state] || {
    label: String(state || 'OPEN').toUpperCase(),
    className: 'bg-[#e3f1e7] text-[#1d6b3b]',
  };

  const reserve = async () => {
    if (!isAuthenticated) {
      navigate('/login', { state: { from: location } });
      return;
    }
    setFormError('');
    setSubmitting(true);
    try {
      const res = await registrationsAPI.create({
        event_id: id,
        category_id: categoryId,
        jerseySize: jersey,
      });
      toast.success('Slot reserved. Complete your payment within 15 minutes.');
      navigate(`/payment/${res.data.id}`);
    } catch (err) {
      setFormError(getErrorMessage(err, 'Could not reserve the slot.'));
      eventsAPI
        .categories(id)
        .then((r) => setCategories(r.data))
        .catch(() => {});
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl pb-10 space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
        <div>
          <p className="text-orange-500 text-[11px] font-bold uppercase mb-1 tracking-wider">
            Event Overview
          </p>
          <h2 className="text-3xl font-bold text-gray-900">{event.name}</h2>
          <p className="text-sm text-gray-500 mt-1">
            {formatDate(event.eventDate)}
            {event.startTime ? ` · ${event.startTime}` : ''} · {formatLocation(event.location)}
          </p>
        </div>
        <span className="bg-white px-4 py-2 rounded-full shadow-sm text-sm font-semibold flex items-center gap-2 border border-gray-200 self-start sm:self-auto">
          <span className="w-2 h-2 bg-green-500 rounded-full" /> Nusantara Trail Series
        </span>
      </div>

      {/* Hero & Event Summary Card */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="relative aspect-[3/1] w-full overflow-hidden rounded-2xl bg-emerald-950">
          {event.bannerUrl && (
            <img
              src={event.bannerUrl}
              alt={event.name || ''}
              className="h-full w-full object-cover"
            />
          )}
          <span
            className={`text-[10px] font-bold px-3 py-1.5 rounded-full uppercase tracking-wide absolute top-4 left-4 ${badge.className}`}
          >
            {badge.label}
          </span>
        </div>

        <div className="p-6">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div>
              {event.organizer && (
                <p className="text-xs font-semibold text-gray-500">
                  Organized by <span className="text-gray-800">{event.organizer}</span>
                </p>
              )}
              <p className="text-xs text-gray-400 mt-1">
                Registration: {formatDateTime(event.registrationOpenAt)} to{' '}
                {formatDateTime(event.registrationCloseAt)}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                to="/dashboard/events"
                className="rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 px-3.5 py-2 text-xs font-bold text-gray-700 transition"
              >
                ← All events
              </Link>
              <Link
                to={`/dashboard/events/${id}/entry-list`}
                className="rounded-xl border border-gray-200 bg-white hover:bg-gray-50 px-3.5 py-2 text-xs font-bold text-gray-800 transition"
              >
                Entry list
              </Link>
              <Link
                to={`/dashboard/events/${id}/results`}
                className="rounded-xl border border-gray-200 bg-white hover:bg-gray-50 px-3.5 py-2 text-xs font-bold text-gray-800 transition"
              >
                Results
              </Link>
            </div>
          </div>

          {event.description && (
            <p className="mt-4 pt-4 border-t border-gray-100 whitespace-pre-line text-sm text-gray-600 leading-relaxed">
              {event.description}
            </p>
          )}
        </div>
      </div>

      {/* Race Categories Card */}
      <div id="categories" className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
          <div>
            <h3 className="font-bold text-lg text-gray-900">Race categories</h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Slots update automatically every 10 seconds.
            </p>
          </div>
          {selected && (
            <span className="bg-[#e4f5e8] text-[#2e7d32] text-[10px] font-bold px-3 py-1.5 rounded-full uppercase tracking-wide self-start sm:self-auto">
              Selected: {selected.name}
            </span>
          )}
        </div>

        {categories.length === 0 ? (
          <p className="text-sm text-gray-500 py-6 text-center">No categories yet.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {categories.map((c) => {
              const cid = getId(c);
              const left = c.slotsAvailable ?? 0;
              const pct = c.quota ? Math.round(((c.quota - left) / c.quota) * 100) : 0;
              const soldOut = left <= 0;
              const active = categoryId === cid;

              return (
                <button
                  type="button"
                  key={cid}
                  disabled={!open || soldOut}
                  onClick={() => setCategoryId(cid)}
                  aria-pressed={active}
                  className={`rounded-2xl border p-5 text-left transition flex flex-col justify-between gap-3 disabled:cursor-not-allowed disabled:opacity-60 ${
                    active
                      ? 'border-[#183626] bg-[#e4f5e8]/30 ring-2 ring-[#183626]/20'
                      : 'border-gray-200 bg-white hover:border-gray-300'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-base font-bold text-gray-900">{c.name}</h4>
                      <span className="text-xs font-bold text-[#183626] bg-[#e4f5e8] px-2.5 py-0.5 rounded-full">
                        {c.distanceKm} km
                      </span>
                    </div>

                    <p className="mt-1.5 text-xs text-gray-500">
                      Elevation gain {c.elevationGain} m · Cut-off {c.cutOffHours} h
                    </p>

                    <p className="mt-2.5 text-xs font-semibold text-gray-800">
                      Local {rupiah(c.price?.local)} · Foreigner {rupiah(c.price?.foreigner)}
                    </p>
                  </div>

                  <div>
                    <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                      <div
                        className={`h-full ${soldOut ? 'bg-red-500' : 'bg-[#183626]'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p
                      className={`mt-1.5 text-xs ${
                        soldOut ? 'font-semibold text-red-600' : 'text-gray-500'
                      }`}
                    >
                      {soldOut ? 'Sold out' : `${left} of ${c.quota} slots left`}
                    </p>

                    {c.qualification?.required && (
                      <p className="mt-2 text-xs text-orange-700">
                        Requires a finish of at least {c.qualification.minDistanceKm} km within the
                        last {c.qualification.withinYears} years.
                      </p>
                    )}

                    {c.benefits?.length > 0 && (
                      <ul className="mt-2 list-inside list-disc text-xs text-gray-500 space-y-0.5">
                        {c.benefits.map((b) => (
                          <li key={b}>{b}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Reserve Slot Card */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
        <h3 className="font-bold text-lg text-gray-900">Reserve your slot</h3>

        {!open ? (
          <p className="mt-2 text-sm text-gray-500">
            Registration is not available for this event right now.
          </p>
        ) : user?.role === 'admin' ? (
          <p className="mt-2 text-sm text-gray-500">
            Organizer accounts cannot register for races.
          </p>
        ) : (
          <>
            <p className="mt-1 text-xs text-gray-500 leading-relaxed">
              Your slot is held for 15 minutes while you pay. Complete your{' '}
              <Link to="/dashboard/profile" className="font-bold text-[#183626] hover:underline">
                profile
              </Link>{' '}
              first if you have not yet.
            </p>

            {formError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
              >
                {formError}
              </div>
            )}

            <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto]">
              <div>
                <label
                  htmlFor="jersey"
                  className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-400"
                >
                  Jersey size
                </label>
                <select
                  id="jersey"
                  className={inputClass}
                  value={jersey}
                  onChange={(e) => setJersey(e.target.value)}
                >
                  {SIZES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end">
                <button
                  type="button"
                  disabled={!categoryId || submitting}
                  onClick={reserve}
                  className="w-full sm:w-auto bg-black hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold px-5 py-3 rounded-xl transition"
                >
                  {submitting
                    ? 'Reserving...'
                    : !isAuthenticated
                      ? 'Sign in to register'
                      : selected
                        ? `Reserve ${selected.name}`
                        : 'Select a category'}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}