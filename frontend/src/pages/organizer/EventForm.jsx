import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowSquareOut,
  CheckCircle,
  Circle,
} from '@phosphor-icons/react';
import { getErrorMessage } from '../../api/client';
import { eventsAPI } from '../../api/events';
import { organizerAPI } from '../../api/organizer';
import Spinner from '../../components/ui/Spinner';
import { getFieldErrors } from '../../lib/errors';
import { getId } from '../../lib/event';
import { formatDate } from '../../lib/format';
import { toast } from '../../stores/toastStore';
import CategoryManager from './CategoryManager';

const EMPTY = {
  name: '',
  eventDate: '',
  startTime: '06:00',
  venue: '',
  city: '',
  province: '',
  description: '',
  organizer: '',
  contactEmail: '',
  timezone: 'Asia/Makassar',
  currency: 'IDR',
  registrationOpenAt: '',
  registrationCloseAt: '',
  transferDeadline: '',
  categoryChangeDeadline: '',
  bannerUrl: '',
  kitDate: '',
  kitStartTime: '',
  kitEndTime: '',
  kitVenue: '',
  kitAddress: '',
  kitMapUrl: '',
};

const ALIAS = {
  venue: 'location.venue',
  city: 'location.city',
  province: 'location.province',
};

const STATUS_BADGES = {
  open: { label: 'Registration open', className: 'bg-[#e3f0e8] text-emerald-800' },
  draft: { label: 'Draft', className: 'bg-[#fdf0d5] text-[#a8670f]' },
  closed: { label: 'Registration closed', className: 'bg-[#f0efea] text-stone-600' },
  finished: { label: 'Completed', className: 'bg-stone-100 text-stone-700' },
};

const STATUS_DESCRIPTIONS = {
  draft: 'This event is a draft. Only your team can see it.',
  open: 'Your event is live. Changes to race information will appear on the public registration page.',
  closed: 'Registration is closed. Runners can no longer register.',
  finished: 'This event is completed.',
};

const STATUS_ACTIONS = {
  draft: [['publish', 'Publish event', 'primary']],
  open: [['close', 'Close registration', 'outline']],
  closed: [
    ['reopen', 'Reopen registration', 'outline'],
    ['finish', 'Mark as completed', 'outline'],
  ],
  finished: [],
};

const pad = (n) => String(n).padStart(2, '0');

function toInputDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const fromInputDateTime = (v) => (v ? new Date(v).toISOString() : null);
const dateOnly = (iso) => (iso ? String(iso).slice(0, 10) : '');
const nul = (v) => (v === '' || v == null ? null : v);

function toForm(e) {
  return {
    ...EMPTY,
    name: e.name ?? '',
    eventDate: dateOnly(e.eventDate),
    startTime: e.startTime ?? '',
    venue: e.location?.venue ?? '',
    city: e.location?.city ?? '',
    province: e.location?.province ?? '',
    description: e.description ?? '',
    organizer: e.organizer ?? '',
    contactEmail: e.contactEmail ?? '',
    timezone: e.timezone ?? 'Asia/Makassar',
    currency: e.currency ?? 'IDR',
    registrationOpenAt: toInputDateTime(e.registrationOpenAt),
    registrationCloseAt: toInputDateTime(e.registrationCloseAt),
    transferDeadline: toInputDateTime(e.transferDeadline),
    categoryChangeDeadline: toInputDateTime(e.categoryChangeDeadline),
    bannerUrl: e.bannerUrl ?? '',
    kitDate: dateOnly(e.kitDate),
    kitStartTime: e.kitStartTime ?? '',
    kitEndTime: e.kitEndTime ?? '',
    kitVenue: e.kitVenue ?? '',
    kitAddress: e.kitAddress ?? '',
    kitMapUrl: e.kitMapUrl ?? '',
  };
}

function toFormData(f, bannerFile, removeBanner, isUpdate = false) {
  const fd = new FormData();

  if (isUpdate) {
    fd.append('_method', 'PUT');
  }

  fd.append('name', f.name);
  fd.append('eventDate', f.eventDate);
  fd.append('startTime', f.startTime);
  fd.append('location[venue]', f.venue);
  fd.append('location[city]', f.city);
  fd.append('location[province]', f.province);
  fd.append('timezone', f.timezone);
  fd.append('currency', f.currency || 'IDR');

  const optionalFields = {
    description: nul(f.description),
    organizer: nul(f.organizer),
    contactEmail: nul(f.contactEmail),
    registrationOpenAt: fromInputDateTime(f.registrationOpenAt),
    registrationCloseAt: fromInputDateTime(f.registrationCloseAt),
    transferDeadline: fromInputDateTime(f.transferDeadline),
    categoryChangeDeadline: fromInputDateTime(f.categoryChangeDeadline),
    kitDate: nul(f.kitDate),
    kitStartTime: nul(f.kitStartTime),
    kitEndTime: nul(f.kitEndTime),
    kitVenue: nul(f.kitVenue),
    kitAddress: nul(f.kitAddress),
    kitMapUrl: nul(f.kitMapUrl),
  };

  Object.entries(optionalFields).forEach(([key, val]) => {
    if (val !== null) {
      fd.append(key, val);
    }
  });

  if (bannerFile) {
    fd.append('banner', bannerFile);
  } else if (removeBanner) {
    fd.append('remove_banner', '1');
  }

  return fd;
}

const inputBaseClass =
  'h-11 w-full rounded-xl border border-[#e2e0d8] bg-white px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15';

function FormField({ label, error, hint, required, children }) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-stone-700">
        {label} {required && <span className="text-red-600">*</span>}
      </label>
      {children}
      {hint && !error && <p className="mt-1.5 text-xs text-stone-500">{hint}</p>}
      {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}
    </div>
  );
}

export default function EventForm() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const rawTab = params.get('tab');
  const activeTab = ['info', 'categories', 'settings'].includes(rawTab) ? rawTab : 'info';

  const [form, setForm] = useState(EMPTY);
  const [meta, setMeta] = useState({
    status: 'draft',
    slug: '',
    updatedAt: null,
    categoriesCount: 0,
  });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [bannerFile, setBannerFile] = useState(null);
  const [bannerPreview, setBannerPreview] = useState('');
  const [removeBanner, setRemoveBanner] = useState(false);

  // Helper agar path '/storage/...' otomatis mengarah ke URL backend Laravel
  const resolveImageUrl = (url) => {
    if (!url) return '';
    if (url.startsWith('/storage/')) {
      const apiBase = import.meta.env.VITE_API_URL?.replace(/\/api\/?$/, '') || 'http://localhost:8000';
      return `${apiBase}${url}`;
    }
    return url;
  };

  const loadEvent = () => {
    if (isNew) return;
    organizerAPI
      .event(id)
      .then((res) => {
        const ev = res.data.event;
        const categories = res.data.categories ?? ev.categories ?? [];
        setForm(toForm(ev));
        setBannerFile(null);
        setRemoveBanner(false);
        setBannerPreview(resolveImageUrl(ev.bannerUrl));
        setMeta({
          status: ev.status ?? 'draft',
          slug: ev.slug ?? '',
          updatedAt: ev.updatedAt ?? ev.updated_at ?? null,
          categoriesCount: Array.isArray(categories) ? categories.length : (ev.categoriesCount ?? 0),
        });
      })
      .catch((err) => {
        toast.error(getErrorMessage(err, 'Event not found.'));
        navigate('/organizer/events');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadEvent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isNew]);

  const setTab = (nextTab) => {
    if (nextTab === 'info') {
      setParams({});
    } else {
      setParams({ tab: nextTab });
    }
  };

  const onChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((er) => ({ ...er, [ALIAS[name] ?? name]: undefined }));
  };

  const getErr = (name) => errors[ALIAS[name] ?? name];

  const onSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      if (isNew) {
        const res = await eventsAPI.create(toFormData(form, bannerFile, false, false));
        toast.success('Event created. Now add the race categories.');
        navigate(`/organizer/events/${getId(res.data)}?tab=categories`, { replace: true });
      } else {
        await eventsAPI.update(id, toFormData(form, bannerFile, removeBanner, true));
        toast.success('Event saved.');
        loadEvent();
      }
    } catch (err) {
      const fieldErrs = getFieldErrors(err);
      setErrors(fieldErrs);
      toast.error(getErrorMessage(err, 'Could not save the event.'));

      // Pindahkan tab otomatis jika error berasal dari tab Settings
      const settingsKeys = [
        'registrationOpenAt',
        'registrationCloseAt',
        'transferDeadline',
        'categoryChangeDeadline',
        'kitDate',
        'kitStartTime',
        'kitEndTime',
        'kitVenue',
        'kitAddress',
        'kitMapUrl',
      ];
      if (Object.keys(fieldErrs).some((k) => settingsKeys.includes(k))) {
        setTab('settings');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleStatusAction = async (action) => {
    setUpdatingStatus(true);
    try {
      await eventsAPI.setStatus(id, action);
      toast.success('Event status updated.');
      loadEvent();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setUpdatingStatus(false);
    }
  };

  if (loading) return <Spinner />;

  // Checklist kesiapan lomba ("Ready for the start line")
  const infoComplete = Boolean(
    form.name.trim() &&
    form.eventDate &&
    form.startTime &&
    form.venue.trim() &&
    form.city.trim() &&
    form.province.trim()
  );
  const datesComplete = Boolean(form.registrationOpenAt && form.registrationCloseAt);
  const categoriesCount = meta.categoriesCount;

  const readinessChecks = [
    { label: 'Event information complete', ok: infoComplete },
    {
      label: `${categoriesCount} ${categoriesCount === 1 ? 'category' : 'categories'} configured`,
      ok: categoriesCount > 0,
    },
    { label: 'Registration dates set', ok: datesComplete },
  ];

  const badge = STATUS_BADGES[meta.status] || {
    label: meta.status,
    className: 'bg-stone-100 text-stone-700',
  };

  const publicUrl = `${window.location.origin}/events/${meta.slug || id}`;

  const tabs = isNew
    ? [
      { key: 'info', label: 'Info' },
      { key: 'settings', label: 'Settings' },
    ]
    : [
      { key: 'info', label: 'Info' },
      { key: 'categories', label: 'Categories' },
      { key: 'settings', label: 'Settings' },
    ];

  return (
    <div>
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            to="/organizer/events"
            className="text-xs font-medium text-emerald-800 hover:underline"
          >
            ← Back to events
          </Link>
          <h1 className="mt-1 text-[28px] font-semibold tracking-tight text-emerald-950">
            {isNew ? 'New event' : form.name || 'Edit event'}
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            Event settings / {isNew ? 'not saved yet' : (meta.slug || id).toUpperCase()}
            {!isNew && meta.updatedAt && ` · Last saved ${formatDate(meta.updatedAt)}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!isNew && (
            <Link
              to={`/events/${meta.slug || id}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-[#d6d3c9] bg-white px-4 py-2.5 text-sm font-medium text-stone-800 transition hover:bg-[#f8f7f2]"
            >
              <ArrowSquareOut className="h-4 w-4" />
              Preview event
            </Link>
          )}
          {activeTab !== 'categories' && (
            <button
              type="submit"
              form="event-form"
              disabled={saving}
              className="inline-flex items-center rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-950 disabled:opacity-60"
            >
              {saving ? 'Saving...' : isNew ? 'Create event' : 'Save changes'}
            </button>
          )}
        </div>
      </div>

      {/* Tab Bar */}
      <div className="mt-6 flex gap-8 border-b border-[#e2e0d8]">
        {tabs.map((t) => {
          const isActive = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`-mb-px border-b-2 pb-3 text-sm font-semibold transition-colors ${isActive
                ? 'border-emerald-800 text-emerald-800'
                : 'border-transparent text-stone-500 hover:text-stone-900'
                }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB CATEGORIES */}
      {activeTab === 'categories' && !isNew ? (
        <div className="mt-6">
          <CategoryManager eventId={id} />
        </div>
      ) : (
        /* TAB INFO & SETTINGS */
        <div className="mt-6 grid grid-cols-1 items-start gap-6 xl:grid-cols-[1fr_320px]">
          <form id="event-form" onSubmit={onSubmit} className="space-y-6">
            {/* Tab Info */}
            {activeTab === 'info' && (
              <div className="rounded-2xl border border-[#eceae2] bg-white p-6">
                <h2 className="mb-5 text-lg font-semibold text-stone-900">Event information</h2>
                <div className="space-y-5">
                  <FormField label="Event name" required error={getErr('name')}>
                    <input
                      name="name"
                      required
                      value={form.name}
                      onChange={onChange}
                      className={inputBaseClass}
                    />
                  </FormField>

                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <FormField label="Race date" required error={getErr('eventDate')}>
                      <input
                        type="date"
                        name="eventDate"
                        required
                        value={form.eventDate}
                        onChange={onChange}
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField label="Start time" required error={getErr('startTime')}>
                      <input
                        type="time"
                        name="startTime"
                        required
                        value={form.startTime}
                        onChange={onChange}
                        className={inputBaseClass}
                      />
                    </FormField>
                  </div>

                  <FormField label="Venue" required error={getErr('venue')}>
                    <input
                      name="venue"
                      required
                      value={form.venue}
                      onChange={onChange}
                      className={inputBaseClass}
                    />
                  </FormField>

                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <FormField label="City" required error={getErr('city')}>
                      <input
                        name="city"
                        required
                        value={form.city}
                        onChange={onChange}
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField label="Province" required error={getErr('province')}>
                      <input
                        name="province"
                        required
                        value={form.province}
                        onChange={onChange}
                        className={inputBaseClass}
                      />
                    </FormField>
                  </div>

                  <FormField label="Event description" error={getErr('description')}>
                    <textarea
                      name="description"
                      rows={4}
                      maxLength={3000}
                      value={form.description}
                      onChange={onChange}
                      className="w-full rounded-xl border border-[#e2e0d8] bg-white px-3.5 py-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                    />
                  </FormField>

                  <FormField label="Event banner" error={getErr('banner')}>
                    <div className="relative flex aspect-[16/9] w-full items-center justify-center overflow-hidden rounded-xl border border-dashed border-[#d8d6cc] bg-[#f8f7f2]">
                      {bannerPreview && !removeBanner ? (
                        <img
                          src={bannerPreview}
                          alt="Banner preview"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <p className="px-4 text-center text-sm text-stone-500">
                          No banner yet. JPG, PNG or WebP, max 5 MB. Recommended 1500 × 500.
                        </p>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-4">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          if (file.size > 5 * 1024 * 1024) {
                            setErrors((er) => ({ ...er, banner: 'Ukuran file maksimal 5 MB.' }));
                            e.target.value = '';
                            return;
                          }
                          setBannerFile(file);
                          setBannerPreview(URL.createObjectURL(file));
                          setRemoveBanner(false);
                          setErrors((er) => ({ ...er, banner: undefined }));
                        }}
                        className="text-sm text-stone-600 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-[#eeeee9] file:px-4 file:py-2 file:font-semibold file:text-stone-800 hover:file:bg-[#e2e1da]"
                      />

                      {(bannerPreview || form.bannerUrl) && (
                        <label className="flex cursor-pointer items-center gap-2 text-sm text-stone-600">
                          <input
                            type="checkbox"
                            checked={removeBanner}
                            onChange={(e) => {
                              setRemoveBanner(e.target.checked);
                              if (e.target.checked) setBannerFile(null);
                            }}
                          />
                          Remove banner
                        </label>
                      )}
                    </div>
                  </FormField>

                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <FormField label="Organizer" error={getErr('organizer')}>
                      <input
                        name="organizer"
                        value={form.organizer}
                        onChange={onChange}
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField label="Contact email" error={getErr('contactEmail')}>
                      <input
                        type="email"
                        name="contactEmail"
                        value={form.contactEmail}
                        onChange={onChange}
                        className={inputBaseClass}
                      />
                    </FormField>
                  </div>

                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <FormField label="Timezone" error={getErr('timezone')}>
                      <select
                        name="timezone"
                        value={form.timezone}
                        onChange={onChange}
                        className={inputBaseClass}
                      >
                        <option value="Asia/Jakarta">Asia/Jakarta (WIB, UTC+7)</option>
                        <option value="Asia/Makassar">Asia/Makassar (WITA, UTC+8)</option>
                        <option value="Asia/Jayapura">Asia/Jayapura (WIT, UTC+9)</option>
                      </select>
                    </FormField>

                    <FormField label="Currency">
                      <select
                        name="currency"
                        value={form.currency}
                        onChange={onChange}
                        className={inputBaseClass}
                      >
                        <option value="IDR">IDR · Indonesian rupiah</option>
                      </select>
                    </FormField>
                  </div>
                </div>
              </div>
            )}

            {/* Tab Settings */}
            {activeTab === 'settings' && (
              <>
                <div className="rounded-2xl border border-[#eceae2] bg-white p-6">
                  <h2 className="text-lg font-semibold text-stone-900">
                    Registration &amp; deadlines
                  </h2>
                  <p className="mb-5 mt-1 text-sm text-stone-500">
                    Times follow the event timezone. The event can only be published when both
                    registration dates are set.
                  </p>

                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <FormField label="Registration opens" error={getErr('registrationOpenAt')}>
                      <input
                        type="datetime-local"
                        name="registrationOpenAt"
                        value={form.registrationOpenAt}
                        onChange={onChange}
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField
                      label="Registration closes"
                      error={getErr('registrationCloseAt')}
                      hint="Must be before the event date."
                    >
                      <input
                        type="datetime-local"
                        name="registrationCloseAt"
                        value={form.registrationCloseAt}
                        onChange={onChange}
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField
                      label="BIB transfer deadline"
                      error={getErr('transferDeadline')}
                      hint="Runners can transfer their BIB until this date."
                    >
                      <input
                        type="datetime-local"
                        name="transferDeadline"
                        value={form.transferDeadline}
                        onChange={onChange}
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField
                      label="Category change deadline"
                      error={getErr('categoryChangeDeadline')}
                      hint="Runners can upgrade or downgrade until this date."
                    >
                      <input
                        type="datetime-local"
                        name="categoryChangeDeadline"
                        value={form.categoryChangeDeadline}
                        onChange={onChange}
                        className={inputBaseClass}
                      />
                    </FormField>
                  </div>
                </div>

                <div className="rounded-2xl border border-[#eceae2] bg-white p-6">
                  <h2 className="text-lg font-semibold text-stone-900">Race kit collection</h2>
                  <p className="mb-5 mt-1 text-sm text-stone-500">
                    Shown to runners on their Race kit page. Leave empty if not announced yet.
                  </p>

                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                    <FormField label="Date" error={getErr('kitDate')}>
                      <input
                        type="date"
                        name="kitDate"
                        value={form.kitDate}
                        onChange={onChange}
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField label="Start time" error={getErr('kitStartTime')}>
                      <input
                        type="time"
                        name="kitStartTime"
                        value={form.kitStartTime}
                        onChange={onChange}
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField label="End time" error={getErr('kitEndTime')}>
                      <input
                        type="time"
                        name="kitEndTime"
                        value={form.kitEndTime}
                        onChange={onChange}
                        className={inputBaseClass}
                      />
                    </FormField>
                  </div>

                  <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <FormField label="Location name" error={getErr('kitVenue')}>
                      <input
                        name="kitVenue"
                        value={form.kitVenue}
                        onChange={onChange}
                        className={inputBaseClass}
                      />
                    </FormField>
                    <FormField label="Map link (optional)" error={getErr('kitMapUrl')}>
                      <input
                        type="url"
                        name="kitMapUrl"
                        placeholder="https://maps.google.com/..."
                        value={form.kitMapUrl}
                        onChange={onChange}
                        className={inputBaseClass}
                      />
                    </FormField>
                  </div>

                  <div className="mt-5">
                    <FormField label="Address" error={getErr('kitAddress')}>
                      <input
                        name="kitAddress"
                        value={form.kitAddress}
                        onChange={onChange}
                        className={inputBaseClass}
                      />
                    </FormField>
                  </div>
                </div>
              </>
            )}
          </form>

          {/* Kolom Kanan (Sidebar Status & Readiness) */}
          <aside className="space-y-5">
            <div className="rounded-2xl border border-[#eceae2] bg-white p-6">
              <h3 className="mb-4 text-lg font-semibold text-stone-900">Publication</h3>

              {isNew ? (
                <p className="text-sm text-stone-500">
                  Save the event to get its public page. New events start as a draft.
                </p>
              ) : (
                <>
                  <span
                    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                  <p className="mt-3 text-sm text-stone-500">
                    {STATUS_DESCRIPTIONS[meta.status] || ''}
                  </p>

                  <label className="mb-1.5 mt-5 block text-sm font-medium text-stone-700">
                    Event URL
                  </label>
                  <input
                    readOnly
                    value={publicUrl}
                    onClick={(e) => e.target.select()}
                    className="h-11 w-full rounded-xl border border-[#e2e0d8] bg-stone-50 px-3.5 text-sm text-stone-600 focus:outline-none"
                  />

                  <Link
                    to={`/events/${meta.slug || id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#d6d3c9] bg-white px-4 py-2.5 text-sm font-medium text-stone-800 transition hover:bg-[#f8f7f2]"
                  >
                    <ArrowSquareOut className="h-4 w-4" />
                    Open registration page
                  </Link>

                  {(STATUS_ACTIONS[meta.status] ?? []).map(([action, label, variant]) => (
                    <button
                      key={action}
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => handleStatusAction(action)}
                      className={`mt-3 w-full rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-60 ${variant === 'primary'
                        ? 'bg-emerald-900 text-white hover:bg-emerald-950'
                        : 'border border-[#d6d3c9] bg-white text-stone-800 hover:bg-[#f8f7f2]'
                        }`}
                    >
                      {label}
                    </button>
                  ))}
                </>
              )}
            </div>

            <div className="rounded-2xl bg-[#e8f1ea] p-6">
              <h3 className="mb-4 font-semibold text-stone-900">Ready for the start line</h3>
              <ul className="space-y-3 text-sm">
                {readinessChecks.map((item) => (
                  <li
                    key={item.label}
                    className={`flex items-center gap-2.5 ${item.ok ? 'text-stone-900' : 'text-stone-400'
                      }`}
                  >
                    {item.ok ? (
                      <CheckCircle weight="fill" className="h-5 w-5 shrink-0 text-emerald-800" />
                    ) : (
                      <Circle className="h-5 w-5 shrink-0 text-stone-400" />
                    )}
                    <span>{item.label}</span>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}