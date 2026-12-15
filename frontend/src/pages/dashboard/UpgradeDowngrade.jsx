import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getErrorMessage } from '../../api/client';
import { eventsAPI } from '../../api/events';
import { registrationsAPI } from '../../api/registrations';
import Spinner from '../../components/ui/Spinner';
import { getId } from '../../lib/event';
import { rupiah } from '../../lib/format';
import { toast } from '../../stores/toastStore';

export default function UpgradeDowngrade() {
  const navigate = useNavigate();
  const [paid, setPaid] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedRegId, setSelectedRegId] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // State khusus box bukti kualifikasi
  const [showQualBox, setShowQualBox] = useState(false);
  const [proofFile, setProofFile] = useState(null);
  const [proofPreview, setProofPreview] = useState('');
  const [resultUrl, setResultUrl] = useState('');

  const loadRegistrations = useCallback(() => {
    setLoading(true);
    registrationsAPI
      .my()
      .then((res) => {
        const list = res.data.filter((r) => r.status === 'paid');
        setPaid(list);
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadRegistrations();
  }, [loadRegistrations]);

  const selectedReg = paid.find((r) => r.id === selectedRegId) ?? null;
  const targetCategory = categories.find((c) => getId(c) === target) ?? null;
  const needsQualification = Boolean(
    targetCategory?.qualification?.required ??
      targetCategory?.qualificationRequired ??
      targetCategory?.qualification_required
  );

  // Status kualifikasi user untuk kategori tujuan (jika ada)
  const targetQualInfo = target ? selectedReg?.qualifications?.[target] ?? null : null;
  const qualStatus = targetQualInfo?.status ?? null; // 'pending' | 'approved' | 'rejected' | null
  const isQualApproved = !needsQualification || qualStatus === 'approved';

  useEffect(() => {
    setTarget('');
    setCategories([]);
    setShowQualBox(false);
    setProofFile(null);
    setProofPreview('');
    setResultUrl('');
    setError('');
    if (!selectedReg) return;
    setLoadingCategories(true);
    eventsAPI
      .categories(selectedReg.event_id)
      .then((res) => setCategories(res.data))
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoadingCategories(false));
  }, [selectedReg?.id, selectedReg?.event_id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setShowQualBox(false);
    setProofFile(null);
    setProofPreview('');
    setResultUrl('');
    setError('');
  }, [target]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0] || null;
    setProofFile(file);
    if (file) {
      setProofPreview(URL.createObjectURL(file));
    } else {
      setProofPreview('');
    }
  };

  const handlePrimaryAction = () => {
    if (!selectedReg || !target) return;
    if (!isQualApproved && !showQualBox) {
      setError('');
      setShowQualBox(true);
      return;
    }
    submitChangeCategory();
  };

  const submitVerification = async () => {
    if (!selectedReg || !target) return;
    if (!proofFile) {
      setError('Upload gambar bukti terlebih dahulu.');
      return;
    }
    if (!resultUrl.trim()) {
      setError('Masukkan link hasil lomba terlebih dahulu.');
      return;
    }

    setError('');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('category_id', target);
      fd.append('proof_image', proofFile);
      fd.append('result_url', resultUrl.trim());

      await registrationsAPI.submitQualification(selectedReg.id, fd);
      toast.success('Bukti terkirim! Menunggu verifikasi admin sebelum pembayaran.');
      setShowQualBox(false);
      loadRegistrations();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const submitChangeCategory = async () => {
    if (!selectedReg || !target) return;
    setError('');
    setBusy(true);
    try {
      await registrationsAPI.changeCategory(selectedReg.id, { new_category_id: target });
      toast.success('Category changed.');
      navigate('/dashboard/my-events');
    } catch (err) {
      const status = err.response?.status;
      const data = err.response?.data?.data;
      if (status === 402 && data?.change_id) {
        toast.info('Please pay the price difference to complete the change.');
        navigate(
          `/payment/${selectedReg.id}?change=${data.change_id}&total=${data.total}&expires=${encodeURIComponent(
            data.expiresAt
          )}`
        );
        return;
      }
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Spinner />;

  return (
    <div className="mx-auto max-w-5xl pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-8">
        <div>
          <p className="text-orange-500 text-[11px] font-bold uppercase mb-1 tracking-wider">
            Race Modification
          </p>
          <h2 className="text-3xl font-bold text-gray-900">Upgrade or downgrade</h2>
          <p className="text-sm text-gray-500 mt-1">
            Moving to a more expensive category requires paying the difference. Moving to a cheaper
            one is free, but the difference is not refunded.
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
      {paid.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-12 text-center shadow-sm">
          <p className="text-gray-600 text-sm">You need a paid registration to change category.</p>
          <Link
            to="/dashboard/events"
            className="mt-4 inline-block bg-black hover:bg-gray-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition"
          >
            Browse events
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Tahap 1: Daftar Semua Event Paid */}
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="p-6 border-b border-gray-100 flex items-center justify-between">
              <h3 className="font-bold text-lg text-gray-900">Your events</h3>
              <span className="text-xs text-gray-400">
                {selectedReg
                  ? 'Click another event to switch'
                  : 'Select an event to view category options'}
              </span>
            </div>

            <div className="p-6 pt-2 divide-y divide-gray-100">
              {paid.map((r) => {
                const isActive = r.id === selectedRegId;
                return (
                  <div
                    key={r.id}
                    onClick={() => setSelectedRegId(r.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedRegId(r.id);
                      }
                    }}
                    className={`py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 cursor-pointer transition rounded-xl ${
                      isActive ? 'bg-[#e4f5e8]/50 -mx-2 px-3' : 'hover:bg-gray-50/70'
                    }`}
                  >
                    <div className="lg:w-1/4">
                      <div className="font-bold text-sm text-gray-900">{r.event}</div>
                      <div className="text-xs font-mono text-gray-400 mt-0.5">
                        {r.registrationCode}
                        {r.bibNumber ? ` • BIB #${r.bibNumber}` : ''}
                      </div>
                    </div>

                    <div className="lg:w-1/5 font-bold text-sm text-[#183626] lg:text-center">
                      {r.category}
                    </div>

                    <div className="lg:w-1/6 flex lg:justify-center">
                      <span className="bg-[#fde9de] text-[#b45309] text-[10px] font-bold px-3 py-1.5 rounded-full uppercase tracking-wide">
                        Paid
                      </span>
                    </div>

                    <div className="lg:w-1/4 flex items-center lg:justify-end">
                      <span
                        className={`text-xs font-bold px-4 py-2 rounded-lg transition ${
                          isActive ? 'bg-[#183626] text-white' : 'bg-black text-white'
                        }`}
                      >
                        {isActive ? 'Selected ✓' : 'Choose event →'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tahap 2: Opsi Kategori Muncul Setelah Event Diklik */}
          {selectedReg && (
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
              <div className="p-6 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-orange-500">
                    {selectedReg.event} · Current: {selectedReg.category}
                  </p>
                  <h3 className="font-bold text-lg text-gray-900 mt-0.5">Category options</h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRegId(null);
                    setTarget('');
                  }}
                  className="text-xs font-bold text-gray-500 hover:text-gray-900 self-start sm:self-auto"
                >
                  Close options ✕
                </button>
              </div>

              {loadingCategories ? (
                <div className="py-10">
                  <Spinner />
                </div>
              ) : categories.length === 0 ? (
                <div className="p-8 text-center text-sm text-gray-500">
                  No categories available for this event.
                </div>
              ) : (
                <div className="p-6 pt-2 divide-y divide-gray-100">
                  {categories.map((c) => {
                    const cid = getId(c);
                    const full = (c.slotsAvailable ?? 0) <= 0;
                    const isCurrent =
                      selectedReg?.category_id === cid ||
                      String(selectedReg?.category ?? '').toLowerCase() ===
                        String(c.name ?? '').toLowerCase();
                    const isSelected = target === cid;
                    const disabled = full || isCurrent;
                    const hasQual = Boolean(
                      c.qualification?.required ??
                        c.qualificationRequired ??
                        c.qualification_required
                    );
                    const qStat = selectedReg?.qualifications?.[cid]?.status;

                    return (
                      <div
                        key={cid}
                        className={`py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition ${
                          isSelected ? 'bg-[#e4f5e8]/40 -mx-2 px-2 rounded-xl' : ''
                        }`}
                      >
                        <div className="lg:w-1/4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-sm text-gray-900">{c.name}</span>
                            {hasQual && qStat === 'approved' && (
                              <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded uppercase">
                                Verified ✓
                              </span>
                            )}
                            {hasQual && qStat === 'pending' && (
                              <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded uppercase">
                                Pending Review
                              </span>
                            )}
                            {hasQual && qStat === 'rejected' && (
                              <span className="bg-red-100 text-red-700 text-[10px] font-bold px-2 py-0.5 rounded uppercase">
                                Rejected
                              </span>
                            )}
                            {hasQual && !qStat && (
                              <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded uppercase">
                                Qualification
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-bold text-[#183626] mt-0.5">
                            {c.distanceKm} km
                          </div>
                        </div>

                        <div className="lg:w-1/4 text-xs text-gray-600 lg:text-center">
                          <span className="font-semibold text-gray-900">
                            Local {rupiah(c.price?.local)}
                          </span>
                          <span className="block text-gray-400 mt-0.5">
                            Foreigner {rupiah(c.price?.foreigner)}
                          </span>
                        </div>

                        <div className="lg:w-1/6 flex lg:justify-center">
                          {isCurrent ? (
                            <span className="bg-[#e4f5e8] text-[#2e7d32] text-[10px] font-bold px-3 py-1.5 rounded-full uppercase tracking-wide">
                              Current
                            </span>
                          ) : full ? (
                            <span className="bg-gray-100 text-gray-500 text-[10px] font-bold px-3 py-1.5 rounded-full uppercase tracking-wide">
                              Sold out
                            </span>
                          ) : (
                            <span className="bg-[#fde9de] text-[#b45309] text-[10px] font-bold px-3 py-1.5 rounded-full uppercase tracking-wide">
                              {c.slotsAvailable} slots left
                            </span>
                          )}
                        </div>

                        <div className="lg:w-1/4 flex items-center lg:justify-end">
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => setTarget(cid)}
                            aria-pressed={isSelected}
                            className={`text-xs font-bold px-4 py-2 rounded-lg transition ${
                              isSelected
                                ? 'bg-[#183626] text-white'
                                : disabled
                                ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                                : 'bg-black hover:bg-gray-800 text-white'
                            }`}
                          >
                            {isCurrent ? 'Active' : isSelected ? 'Selected ✓' : 'Select'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Banner Info Jika Bukti Sudah Dikirim & Sedang Direview Admin */}
              {target && needsQualification && qualStatus === 'pending' && !showQualBox && (
                <div className="mx-6 mb-6 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-xs text-amber-900 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-bold">Bukti kualifikasi sedang diverifikasi admin.</p>
                    <p className="mt-0.5 text-amber-800">
                      Pembayaran selisih kategori baru dapat dilakukan setelah pengajuan kamu
                      disetujui admin.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowQualBox(true)}
                    className="shrink-0 underline font-bold text-amber-900"
                  >
                    Upload ulang
                  </button>
                </div>
              )}

              {/* Box Upload Bukti & Link untuk Verifikasi */}
              {showQualBox && !isQualApproved && (
                <div className="mx-6 mb-6 rounded-2xl border border-amber-200 bg-amber-50/60 p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                        Verifikasi Kualifikasi
                      </p>
                      <p className="text-xs text-gray-600 mt-0.5">
                        Upload bukti finish lomba sebelumnya (gambar) dan link hasil resmi untuk
                        diverifikasi admin terlebih dahulu.
                      </p>
                      {qualStatus === 'rejected' && targetQualInfo?.note && (
                        <p className="mt-1.5 text-xs font-semibold text-red-700">
                          Alasan penolakan sebelumnya: {targetQualInfo.note}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowQualBox(false)}
                      className="text-xs font-bold text-gray-500 hover:text-gray-800"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Upload Gambar */}
                    <div>
                      <label className="block text-xs font-bold text-gray-800 mb-1.5">
                        Upload Gambar Bukti *
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleFileChange}
                        className="block w-full text-xs text-gray-600 bg-white border border-gray-200 rounded-xl file:mr-3 file:py-2 file:px-3.5 file:rounded-l-xl file:border-0 file:text-xs file:font-bold file:bg-[#183626] file:text-white hover:file:opacity-90 cursor-pointer"
                      />
                      {proofPreview && (
                        <img
                          src={proofPreview}
                          alt="Preview bukti"
                          className="mt-2.5 h-28 w-auto rounded-lg border border-gray-200 object-cover bg-white"
                        />
                      )}
                    </div>

                    {/* Input Link Hasil */}
                    <div>
                      <label className="block text-xs font-bold text-gray-800 mb-1.5">
                        Link Hasil Lomba *
                      </label>
                      <input
                        type="url"
                        value={resultUrl}
                        onChange={(e) => setResultUrl(e.target.value)}
                        placeholder="https://..."
                        className="w-full h-10 px-3.5 rounded-xl border border-gray-200 bg-white text-xs text-gray-900 placeholder:text-gray-400 focus:border-[#183626] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={submitVerification}
                      className="bg-[#183626] hover:opacity-90 disabled:opacity-40 text-white text-xs font-bold px-5 py-2.5 rounded-xl transition"
                    >
                      {busy ? 'Mengirim...' : 'Verifikasi'}
                    </button>
                  </div>
                </div>
              )}

              {/* Footer */}
              <div className="px-6 py-4 bg-gray-50/70 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
                <Link
                  to="/dashboard/my-events"
                  className="text-sm font-bold text-[#183626] hover:underline"
                >
                  ← Back to My events
                </Link>

                {!showQualBox && (
                  <button
                    type="button"
                    disabled={!target || busy || (needsQualification && qualStatus === 'pending')}
                    onClick={handlePrimaryAction}
                    className="bg-black hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold px-5 py-2.5 rounded-lg transition"
                  >
                    {busy
                      ? 'Processing...'
                      : !isQualApproved
                      ? 'Verifikasi'
                      : 'Change category'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}