import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { eventsAPI } from '../../api/events';
import { registrationsAPI } from '../../api/registrations';
import Spinner from '../../components/ui/Spinner';
import { buttonPrimary } from '../../components/ui/styles';
import { formatDate, formatDateTime, rupiah } from '../../lib/format';

function KitStatusBadge({ reg, collected }) {
  const status = String(reg?.status ?? '').toLowerCase();
  const isOverdue =
    status === 'pending' && reg?.expiresAt && new Date(reg.expiresAt) < Date.now();
  const effectiveStatus = isOverdue ? 'expired' : status;

  if (effectiveStatus !== 'paid' && effectiveStatus !== 'completed') {
    const labelMap = {
      pending: 'Pending Payment',
      expired: 'Expired',
      cancelled: 'Cancelled',
    };
    const styleMap = {
      pending: 'bg-amber-50 text-amber-700 border border-amber-200',
      expired: 'bg-gray-100 text-gray-500',
      cancelled: 'bg-gray-100 text-gray-500',
    };
    return (
      <span
        className={`${
          styleMap[effectiveStatus] || 'bg-gray-100 text-gray-500'
        } text-[10px] font-bold px-3 py-1.5 rounded-full uppercase tracking-wide`}
      >
        {labelMap[effectiveStatus] || effectiveStatus}
      </span>
    );
  }

  return collected ? (
    <span className="bg-[#e4f5e8] text-[#2e7d32] text-[10px] font-bold px-3 py-1.5 rounded-full uppercase tracking-wide">
      Collected
    </span>
  ) : (
    <span className="bg-[#fde9de] text-[#b45309] text-[10px] font-bold px-3 py-1.5 rounded-full uppercase tracking-wide">
      Not Collected
    </span>
  );
}

export default function RaceKits() {
  const [kits, setKits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedKit, setSelectedKit] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await registrationsAPI.my();
        const allRegs = res.data || [];
        const loaded = await Promise.all(
          allRegs.map(async (r) => {
            const isPaid = r.status === 'paid' || r.status === 'completed';
            const [cred, ev] = await Promise.allSettled([
              isPaid ? registrationsAPI.credential(r.id) : Promise.resolve({ data: null }),
              eventsAPI.get(r.event_id),
            ]);
            return {
              reg: r,
              cred: cred.status === 'fulfilled' ? cred.value.data : null,
              event: ev.status === 'fulfilled' ? ev.value.data.event : null,
            };
          })
        );
        if (!cancelled) setKits(loaded);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <Spinner />;

  const isSelectedPaid =
    selectedKit?.reg?.status === 'paid' || selectedKit?.reg?.status === 'completed';

  return (
    <div className="mx-auto max-w-5xl pb-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-8">
        <div>
          <p className="text-orange-500 text-[11px] font-bold uppercase mb-1 tracking-wider">
            Credentials & Pickup
          </p>
          <h2 className="text-3xl font-bold text-gray-900">Race kits & QR passes</h2>
          <p className="text-sm text-gray-500 mt-1">
            Show your QR code to the organizer when you collect your kit and at check-in.
          </p>
        </div>
        <span className="bg-white px-4 py-2 rounded-full shadow-sm text-sm font-semibold flex items-center gap-2 border border-gray-200 self-start sm:self-auto">
          <span className="w-2 h-2 bg-green-500 rounded-full" /> Nusantara Trail Series
        </span>
      </div>

      {/* Empty State */}
      {kits.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-12 text-center shadow-sm">
          <p className="text-gray-600 text-sm">You have not registered for any event yet.</p>
          <Link to="/" className={`${buttonPrimary} mt-4 inline-block`}>
            Browse events
          </Link>
        </div>
      ) : (
        /* Tabel Race Kits */
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="p-6 border-b border-gray-100 flex justify-between items-center">
            <h3 className="font-bold text-lg text-gray-900">Race Kits & History</h3>
            <Link
              to="/dashboard/my-events"
              className="text-xs font-bold text-[#183626] hover:underline"
            >
              View all events →
            </Link>
          </div>

          <div className="p-6 pt-2 divide-y divide-gray-100">
            {kits.map(({ reg, cred, event }) => {
              const isPaid = reg.status === 'paid' || reg.status === 'completed';

              return (
                <div
                  key={reg.id}
                  className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  {/* Kolom 1: Nama Event & Kode Registrasi */}
                  <div className="lg:w-1/4">
                    <div className="font-bold text-sm text-gray-900">{reg.event}</div>
                    <div className="text-xs text-gray-400 font-mono mt-0.5">
                      {reg.registrationCode}
                      {cred?.bibName ? ` • ${cred.bibName}` : ''}
                    </div>
                  </div>

                  {/* Kolom 2: Kategori & Nomor BIB */}
                  <div className="lg:w-1/6 lg:text-center">
                    <div className="font-bold text-sm text-[#183626]">
                      {cred?.category || reg.category}
                    </div>
                    <div className="text-xs font-mono text-gray-500 mt-0.5">
                      BIB #{cred?.bibNumber ?? reg.bibNumber ?? '-'}
                    </div>
                  </div>

                  {/* Kolom 3: Status Pengambilan Kit / Status Registrasi */}
                  <div className="lg:w-1/6 flex lg:justify-center">
                    <KitStatusBadge reg={reg} collected={Boolean(cred?.kitCollectedAt)} />
                  </div>

                  {/* Kolom 4: Jadwal / Lokasi Pickup */}
                  <div className="lg:w-1/5 text-xs text-gray-500 lg:text-center">
                    {event?.kitVenue ? (
                      <>
                        <div className="font-semibold text-gray-700 truncate">{event.kitVenue}</div>
                        <div className="text-gray-400 mt-0.5">{formatDate(event.kitDate)}</div>
                      </>
                    ) : (
                      <span className="text-gray-400">Pickup schedule TBA</span>
                    )}
                  </div>

                  {/* Kolom 5: Button Aksi */}
                  <div className="lg:w-1/4 flex items-center lg:justify-end">
                    {isPaid ? (
                      <button
                        type="button"
                        onClick={() => setSelectedKit({ reg, cred, event })}
                        className="bg-[#183626] hover:opacity-90 text-white text-xs font-bold px-4 py-2 rounded-xl inline-flex items-center gap-1.5 transition"
                      >
                        <span>Show QR & Kit</span>
                        <span aria-hidden="true">→</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSelectedKit({ reg, cred: null, event })}
                        className="border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-bold px-4 py-2 rounded-xl inline-flex items-center gap-1.5 transition"
                      >
                        <span>View details</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal Detail Race Kit / Riwayat Registrasi */}
      {selectedKit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          onClick={() => setSelectedKit(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-gray-200 overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Modal */}
            <div className="px-6 pt-5 pb-4 border-b border-gray-100 flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-orange-500">
                  {isSelectedPaid ? 'Official Race Pass' : 'Registration History'}
                </p>
                <h3 className="text-lg font-bold text-gray-900 mt-0.5">
                  {selectedKit.reg.event}
                </h3>
                <p className="font-mono text-xs text-gray-500 mt-0.5">
                  {selectedKit.reg.registrationCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedKit(null)}
                aria-label="Close modal"
                className="text-gray-400 hover:text-gray-700 text-base font-bold p-1 leading-none"
              >
                ✕
              </button>
            </div>

            {/* Body Modal */}
            <div className="px-6 py-5 space-y-5 max-h-[75vh] overflow-y-auto">
              {!isSelectedPaid ? (
                <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">Registration Status</span>
                    <KitStatusBadge reg={selectedKit.reg} collected={false} />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">Category</span>
                    <span className="font-bold text-[#183626]">
                      {selectedKit.reg.category || '-'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">Jersey Size</span>
                    <span className="font-semibold text-gray-900">
                      {selectedKit.reg.jerseySize || '-'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">Total Amount</span>
                    <span className="font-bold text-gray-900">
                      {rupiah(selectedKit.reg.totalAmount ?? 0)}
                    </span>
                  </div>
                  <p className="pt-2 border-t border-gray-200 text-gray-500">
                    QR pass and BIB number are only issued for completed/paid registrations.
                  </p>
                </div>
              ) : !selectedKit.cred ? (
                <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700">
                  Your ticket could not be loaded. Please refresh the page.
                </div>
              ) : (
                <>
                  {/* QR & BIB Highlight */}
                  <div className="flex flex-col sm:flex-row items-center gap-5 bg-gray-50/80 border border-gray-100 rounded-2xl p-4">
                    <div className="bg-white p-2.5 rounded-xl border border-gray-200 shrink-0">
                      <img
                        src={selectedKit.cred.qrImage}
                        alt={`QR code for BIB ${selectedKit.cred.bibNumber}`}
                        className="h-40 w-40 object-contain"
                      />
                    </div>

                    <div className="w-full space-y-3 text-center sm:text-left">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                          BIB Number
                        </p>
                        <p className="font-mono text-3xl font-black text-[#183626]">
                          {selectedKit.cred.bibNumber}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                            Name on BIB
                          </p>
                          <p className="font-bold text-gray-900 mt-0.5">
                            {selectedKit.cred.bibName}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                            Category
                          </p>
                          <p className="font-bold text-[#183626] mt-0.5">
                            {selectedKit.cred.category}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Status Kit & Check-In */}
                  <div className="grid grid-cols-2 gap-4 pb-4 border-b border-gray-100">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                        Race Kit Status
                      </p>
                      <p className="text-xs font-semibold text-gray-800">
                        {selectedKit.cred.kitCollectedAt
                          ? `Collected (${formatDateTime(selectedKit.cred.kitCollectedAt)})`
                          : 'Not collected yet'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                        Race Check-In
                      </p>
                      <p className="text-xs font-semibold text-gray-800">
                        {selectedKit.cred.checkedInAt
                          ? formatDateTime(selectedKit.cred.checkedInAt)
                          : 'Not checked in'}
                      </p>
                    </div>
                  </div>
                </>
              )}

              {/* Race Kit Pickup Info */}
              {selectedKit.event?.kitVenue && (
                <div className="rounded-xl border border-gray-200 bg-gray-50/60 p-4 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                      Race Kit Pickup Location
                    </p>
                    {selectedKit.event.kitMapUrl && (
                      <a
                        href={selectedKit.event.kitMapUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-bold text-[#183626] hover:underline"
                      >
                        Open map →
                      </a>
                    )}
                  </div>
                  <p className="font-bold text-gray-900 text-sm pt-0.5">
                    {selectedKit.event.kitVenue}
                  </p>
                  {selectedKit.event.kitAddress && (
                    <p className="text-gray-600">{selectedKit.event.kitAddress}</p>
                  )}
                  <p className="text-gray-500 pt-1">
                    {formatDate(selectedKit.event.kitDate)} · {selectedKit.event.kitStartTime} –{' '}
                    {selectedKit.event.kitEndTime}
                  </p>
                </div>
              )}
            </div>

            {/* Footer Modal */}
            <div className="px-6 py-3.5 bg-gray-50/70 border-t border-gray-100 flex items-center justify-end gap-2">
              {isSelectedPaid && selectedKit.cred?.qrImage && (
                <a
                  href={selectedKit.cred.qrImage}
                  download={`bib-${selectedKit.cred.bibNumber}.svg`}
                  className="px-4 py-2 rounded-lg bg-[#183626] hover:opacity-90 text-white text-xs font-bold transition"
                >
                  Download QR
                </a>
              )}
              <button
                type="button"
                onClick={() => setSelectedKit(null)}
                className="px-4 py-2 rounded-lg border border-gray-300 bg-white hover:bg-gray-100 text-xs font-semibold text-gray-700 transition"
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