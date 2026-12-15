import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getErrorMessage } from '../../api/client';
import { registrationsAPI } from '../../api/registrations';
import Spinner from '../../components/ui/Spinner';
import { buttonPrimary } from '../../components/ui/styles';
import { formatCountdown, useCountdown } from '../../hooks/useCountdown';
import { rupiah } from '../../lib/format';
import { toast } from '../../stores/toastStore';

function formatPaymentMethod(method) {
  if (!method) return 'Midtrans';
  const val = String(method).trim();
  const map = {
    qris: 'QRIS',
    gopay: 'GoPay',
    shopeepay: 'ShopeePay',
    bank_transfer: 'Bank Transfer (VA)',
    echannel: 'Mandiri Bill',
    permata: 'Permata VA',
    bca_va: 'BCA Virtual Account',
    bni_va: 'BNI Virtual Account',
    bri_va: 'BRI Virtual Account',
    cimb_va: 'CIMB Virtual Account',
    credit_card: 'Credit Card',
    cstore: 'Convenience Store',
  };
  return map[val.toLowerCase()] || val.toUpperCase();
}

function Timer({ iso }) {
  const left = useCountdown(iso);
  return left > 0 ? (
    <span className="font-mono text-xs font-semibold text-orange-700">
      {formatCountdown(left)} left
    </span>
  ) : (
    <span className="text-xs text-gray-400">Reservation expired</span>
  );
}

function EventStatusBadge({ status }) {
  const normalized = String(status ?? '').toLowerCase();

  if (normalized === 'completed') {
    return (
      <span className="bg-[#e4f5e8] text-[#2e7d32] text-[10px] font-bold px-3 py-1.5 rounded-full uppercase tracking-wide">
        Completed
      </span>
    );
  }

  if (normalized === 'paid') {
    return (
      <span className="bg-[#fde9de] text-[#b45309] text-[10px] font-bold px-3 py-1.5 rounded-full uppercase tracking-wide">
        Paid
      </span>
    );
  }

  if (normalized === 'pending') {
    return (
      <span className="bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold px-3 py-1.5 rounded-full uppercase tracking-wide">
        Pending
      </span>
    );
  }

  return (
    <span className="bg-gray-100 text-gray-500 text-[10px] font-bold px-3 py-1.5 rounded-full uppercase tracking-wide">
      {status || 'Expired'}
    </span>
  );
}

function formatPaymentDate(dateStr) {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function ActionMenu({ item, onSelectView, onSelectShowQr }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  return (
    <div ref={menuRef} className="relative inline-block text-left">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="text-sm font-bold text-[#183626] hover:bg-gray-100 px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition"
      >
        <span>View option</span>
        <svg
          className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 mt-1.5 w-44 rounded-xl bg-white shadow-lg border border-gray-100 py-1.5 z-20">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onSelectView(item);
            }}
            className="w-full text-left px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 hover:text-[#183626] flex items-center gap-2.5"
          >
            <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
            View
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onSelectShowQr(item);
            }}
            className="w-full text-left px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 hover:text-[#183626] flex items-center gap-2.5"
          >
            <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
            </svg>
            Show QR
          </button>
        </div>
      )}
    </div>
  );
}

export default function MyEvents() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [selectedQr, setSelectedQr] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const openDetail = async (item) => {
    setSelectedDetail(item);
    try {
      const res = await registrationsAPI.show(item.id);
      if (res?.data) {
        setSelectedDetail((prev) => ({ ...prev, ...res.data }));
      }
    } catch {

    }
  };

  const load = useCallback(() => {
    setLoading(true);
    registrationsAPI
      .my()
      .then((res) => setItems(res.data))
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const cancel = async (id) => {
    if (!window.confirm('Cancel this reservation? Your slot will be released.')) return;
    try {
      await registrationsAPI.cancel(id);
      toast.success('Reservation cancelled.');
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  if (loading) return <Spinner />;

  const isPaidDetail =
    selectedDetail?.status === 'paid' || selectedDetail?.status === 'completed';

  const detailStatusLabel = isPaidDetail
    ? 'CONFIRMED'
    : String(selectedDetail?.status || 'PENDING').toUpperCase();
  
  const detailStatusBadgeClass = isPaidDetail
    ? 'bg-emerald-100 text-emerald-700'
    : selectedDetail?.status === 'pending'
    ? 'bg-amber-100 text-amber-700'
    : 'bg-gray-100 text-gray-600';

  const isQualified = Boolean(
    selectedDetail?.qualified ??
      (selectedDetail?.status === 'paid' || selectedDetail?.status === 'completed')
  );

  const isKitCollected = Boolean(
    selectedDetail?.kitCollected ??
      selectedDetail?.kit_collected ??
      selectedDetail?.kitCollectedAt
  );

  const isCheckedIn = Boolean(
    selectedDetail?.checkedIn ??
      selectedDetail?.checked_in ??
      selectedDetail?.checkedInAt ??
      selectedDetail?.checked_in_at ??
      selectedDetail?.ticket?.checkedInAt
  );

  const invoiceNumber =
      selectedDetail?.invoiceNumber ??
      selectedDetail?.invoice_number ??
      (isPaidDetail && selectedDetail?.registrationCode
        ? selectedDetail.registrationCode.replace(/^(REG|NTS)-/, 'INV-')
        : '-');

  const paymentMethod = isPaidDetail
      ? formatPaymentMethod(selectedDetail?.paymentMethod ?? selectedDetail?.payment_method)
      : '-';

  const paymentDate = isPaidDetail
      ? formatPaymentDate(
          selectedDetail?.paidAt ?? selectedDetail?.paid_at ?? selectedDetail?.updatedAt
        )
      : '-';

  const orderItems = Array.isArray(selectedDetail?.items) && selectedDetail.items.length > 0
    ? selectedDetail.items
    : [
        {
          name: selectedDetail?.category || selectedDetail?.event || 'Race Registration',
          amount: selectedDetail?.totalAmount ?? 0,
        },
      ];

  return (
    <div className="mx-auto max-w-5xl pb-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-8">
        <div>
          <p className="text-orange-500 text-[11px] font-bold uppercase mb-1 tracking-wider">
            Registration
          </p>
          <h2 className="text-3xl font-bold text-gray-900">My events & registrations</h2>
          <p className="text-sm text-gray-500 mt-1">
            Track your registrations, payments, and upcoming events.
          </p>
        </div>
        <span className="bg-white px-4 py-2 rounded-full shadow-sm text-sm font-semibold flex items-center gap-2 border border-gray-200 self-start sm:self-auto">
          <span className="w-2 h-2 bg-green-500 rounded-full" /> Nusantara Trail Series
        </span>
      </div>

      {/* Error Alert */}
      {error && (
        <div
          role="alert"
          className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* Empty State */}
      {items.length === 0 && !error ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-12 text-center shadow-sm">
          <p className="text-gray-600 text-sm">You have not registered for any event yet.</p>
          <Link to="/" className={`${buttonPrimary} mt-4 inline-block`}>
            Browse events
          </Link>
        </div>
      ) : (
        /* Tabel Races */
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100">
          <div className="p-6 border-b border-gray-100 flex justify-between items-center">
            <h3 className="font-bold text-lg text-gray-900">Races</h3>
            <Link to="/dashboard/events" className="text-xs font-bold text-[#183626] hover:underline">
              + Register new event
            </Link>
          </div>

          <div className="p-6 pt-2 divide-y divide-gray-100">
            {items.map((r) => {
              const overdue =
                r.status === 'pending' && r.expiresAt && new Date(r.expiresAt) < Date.now();
              const status = overdue ? 'expired' : r.status;

              return (
                <div
                  key={r.id}
                  className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  {/* Kolom 1: Nama Event & Kode Registrasi */}
                  <div className="lg:w-1/4">
                    <div className="font-bold text-sm text-gray-900">{r.event}</div>
                    <div className="text-xs text-gray-400 font-mono mt-0.5">
                      {r.registrationCode}
                      {r.bibNumber ? ` • BIB #${r.bibNumber}` : ''}
                    </div>
                  </div>

                  {/* Kolom 2: Kategori */}
                  <div className="lg:w-1/6 font-bold text-sm text-[#183626] lg:text-center">
                    {r.category}
                  </div>

                  {/* Kolom 3: Status Pill */}
                  <div className="lg:w-1/6 flex lg:justify-center">
                    <EventStatusBadge status={status} />
                  </div>

                  {/* Kolom 4: Waktu / Countdown / Nominal */}
                  <div className="lg:w-1/5 text-sm text-gray-400 lg:text-center">
                    {r.status === 'pending' && !overdue ? (
                      <div className="flex flex-col lg:items-center">
                        <Timer iso={r.expiresAt} />
                        <span className="text-xs text-gray-500 mt-0.5">
                          {rupiah(r.totalAmount)}
                        </span>
                      </div>
                    ) : (
                      <span className="font-mono text-gray-500">
                        {r.finishTime || r.resultTime || '00:00:00'}
                      </span>
                    )}
                  </div>

                  {/* Kolom 5: Aksi */}
                  <div className="lg:w-1/4 flex items-center lg:justify-end gap-3">
                    {(r.status === 'paid' || r.status === 'completed') && (
                      <ActionMenu
                        item={r}
                        onSelectView={openDetail}
                        onSelectShowQr={(item) => setSelectedQr(item)}
                      />
                    )}

                    {r.status === 'pending' && !overdue && (
                      <>
                        <Link
                          to={`/payment/${r.id}`}
                          className="bg-black hover:bg-gray-800 text-white text-xs font-bold px-3.5 py-2 rounded-lg transition"
                        >
                          Pay now
                        </Link>
                        <button
                          type="button"
                          onClick={() => cancel(r.id)}
                          className="text-xs font-bold text-red-600 hover:text-red-700 px-2 py-1.5"
                        >
                          Cancel
                        </button>
                      </>
                    )}

                    {status !== 'paid' && status !== 'completed' && status !== 'pending' && (
                      <button
                        type="button"
                        onClick={() => openDetail(r)}
                        className="text-xs font-bold text-[#183626] hover:bg-gray-100 px-3 py-1.5 rounded-lg transition"
                      >
                        View details
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal Registration Details (Sesuai Referensi) */}
      {selectedDetail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          onClick={() => setSelectedDetail(null)}
        >
          <div
            className="bg-white rounded-xl max-w-2xl w-full shadow-2xl border border-gray-200 overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Header */}
            <div className="px-6 pt-5 pb-4 border-b border-gray-100 flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-gray-900">Registration Details</h3>
                <p className="font-mono text-xs text-gray-500 mt-0.5">
                  {selectedDetail.registrationCode || '-'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                aria-label="Close modal"
                className="text-gray-400 hover:text-gray-700 text-base font-bold p-1 leading-none"
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div className="px-6 py-4 space-y-5 max-h-[75vh] overflow-y-auto">
              {/* Event Name */}
              <div className="pb-4 border-b border-gray-100">
                <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  Event Name
                </p>
                <p className="text-sm font-bold text-gray-900 mt-1">
                  {selectedDetail.event || '-'}
                </p>
                {selectedDetail.bibNumber && (
                  <p className="text-xs text-gray-500 mt-1">
                    BIB Number: <span className="font-mono font-semibold text-gray-700">#{selectedDetail.bibNumber}</span>
                  </p>
                )}
              </div>

              {/* Registration Status */}
              <div className="pb-4 border-b border-gray-100">
                <div className="flex items-center gap-1.5 mb-3">
                  <svg className="w-4 h-4 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  <h4 className="text-xs font-bold text-gray-800">Registration Status</h4>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                      Status
                    </p>
                    <span
                      className={`inline-block text-[10px] font-bold px-2.5 py-0.5 rounded uppercase ${detailStatusBadgeClass}`}
                    >
                      {detailStatusLabel}
                    </span>
                  </div>

                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                      Process
                    </p>
                    <span className="inline-block bg-gray-100 text-gray-600 text-[10px] font-bold px-2.5 py-0.5 rounded uppercase">
                      {selectedDetail.process || 'REGISTER'}
                    </span>
                  </div>

                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                      Qualified
                    </p>
                    <span
                      className={`inline-block text-[10px] font-bold px-2.5 py-0.5 rounded uppercase ${
                        isQualified
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {isQualified ? 'YES' : 'NO'}
                    </span>
                  </div>

                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                      Kit Collected
                    </p>
                    <span
                      className={`inline-block text-[10px] font-bold px-2.5 py-0.5 rounded uppercase ${
                        isKitCollected
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-red-100 text-red-600'
                      }`}
                    >
                      {isKitCollected ? 'YES' : 'NO'}
                    </span>
                    {isCheckedIn && (
                      <span className="ml-1.5 inline-block bg-emerald-100 text-emerald-700 text-[10px] font-bold px-2.5 py-0.5 rounded uppercase">
                        CHECKED IN
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Payment Information */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-1.5">
                    <svg className="w-4 h-4 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                    </svg>
                    <h4 className="text-xs font-bold text-gray-800">Payment Information</h4>
                  </div>

                  {(selectedDetail.status === 'paid' || selectedDetail.status === 'completed') && (
                    <span className="bg-emerald-100 text-emerald-700 text-[10px] font-bold px-2.5 py-0.5 rounded uppercase">
                      PAID
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                      Invoice Number
                    </p>
                    <p className="font-mono text-xs font-semibold text-gray-800 mt-1">
                      {invoiceNumber}
                    </p>
                  </div>

                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                      Payment Method
                    </p>
                    <p className="text-xs font-semibold text-gray-800 mt-1">
                      {paymentMethod}
                    </p>
                  </div>

                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                      Payment Date
                    </p>
                    <p className="text-xs font-semibold text-gray-800 mt-1">
                      {paymentDate}
                    </p>
                  </div>
                </div>

                {/* Order Details Box */}
                <div className="rounded-lg border border-gray-200 bg-gray-50/60 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-gray-200">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                      Order Details
                    </p>
                  </div>

                  <div className="divide-y divide-gray-200/80">
                    {orderItems.map((item, idx) => (
                      <div
                        key={item.id ?? `${item.name}-${idx}`}
                        className="px-4 py-3 flex items-center justify-between gap-4 text-xs"
                      >
                        <span className="font-medium text-gray-700">{item.name}</span>
                        <span className="font-semibold text-gray-900">
                          {rupiah(item.amount)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="px-4 py-3 bg-gray-100/70 border-t border-gray-200 flex items-center justify-between gap-4">
                    <span className="text-xs font-semibold text-gray-700">Grand Total</span>
                    <span className="text-sm font-bold text-gray-900">
                      {rupiah(selectedDetail.totalAmount ?? 0)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 bg-gray-50/70 border-t border-gray-100 flex items-center justify-end gap-2">
              {selectedDetail.status === 'paid' && (
                <>
                  <Link
                    to="/dashboard/upgrade-downgrade"
                    className="px-3.5 py-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 transition"
                  >
                    Change category
                  </Link>
                  <Link
                    to="/dashboard/bib-transfer"
                    className="px-3.5 py-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 transition"
                  >
                    Transfer BIB
                  </Link>
                </>
              )}
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="px-4 py-2 rounded-lg border border-gray-300 bg-white hover:bg-gray-100 text-xs font-semibold text-gray-700 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal QR Code (Pilihan "Show QR") */}
      {selectedQr && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSelectedQr(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl border border-gray-100 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-orange-500">
                Race Kit & Check-In
              </span>
              <button
                type="button"
                onClick={() => setSelectedQr(null)}
                className="text-gray-400 hover:text-gray-700 text-lg font-bold px-2"
              >
                ✕
              </button>
            </div>

            <h3 className="text-lg font-bold text-gray-900">{selectedQr.event}</h3>
            <p className="text-xs text-gray-500 mt-0.5">
              {selectedQr.category} • BIB #{selectedQr.bibNumber ?? '-'}
            </p>

            <div className="my-5 p-4 bg-gray-50 rounded-2xl border border-gray-100 inline-flex flex-col items-center">
              {selectedQr.qrCode ? (
                <img
                  src={selectedQr.qrCode}
                  alt={`QR ${selectedQr.registrationCode}`}
                  className="w-44 h-44 object-contain"
                />
              ) : (
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(
                    selectedQr.registrationCode
                  )}`}
                  alt={`QR ${selectedQr.registrationCode}`}
                  className="w-44 h-44 object-contain"
                />
              )}
              <span className="mt-3 font-mono text-xs font-bold text-gray-700">
                {selectedQr.registrationCode}
              </span>
            </div>

            <div className="flex gap-2">
              <Link
                to="/dashboard/race-kits"
                className="flex-1 bg-[#183626] hover:opacity-90 text-white text-xs font-bold py-2.5 rounded-xl transition"
              >
                Open Race Kit Page
              </Link>
              <button
                type="button"
                onClick={() => setSelectedQr(null)}
                className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold py-2.5 rounded-xl transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}