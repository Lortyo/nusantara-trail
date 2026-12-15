import { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Question,
  Flashlight,
  MagnifyingGlass,
  ArrowRight,
  CheckCircle,
  Warning,
  XCircle,
  Scan,
  CloudCheck,
  ClockCounterClockwise,
} from '@phosphor-icons/react';
import { getErrorMessage } from '../../api/client';
import { organizerAPI } from '../../api/organizer';
import Spinner from '../../components/ui/Spinner';
import { useEventChoice } from '../../hooks/useEventChoice';
import { getId } from '../../lib/event';
import { formatDateTime } from '../../lib/format';

export default function Checkin() {
  const { events, eventId, setEventId, loading } = useEventChoice();

  const [tab, setTab] = useState('scanner'); // 'scanner' | 'history'
  const [mode, setMode] = useState('kit'); // 'kit' | 'checkin'
  const [manual, setManual] = useState('');
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [kitsCount, setKitsCount] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);

  const [camState, setCamState] = useState('idle'); // 'idle' | 'running' | 'insecure' | 'denied'
  const [torchOk, setTorchOk] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const scannerRef = useRef(null);
  const busyRef = useRef(false);
  const lastCodeRef = useRef('');
  const latestRef = useRef({ eventId, mode });

  useEffect(() => {
    latestRef.current = { eventId, mode };
  }, [eventId, mode]);

  useEffect(() => {
    if (!eventId) return;
    organizerAPI
      .summary({ event_id: eventId })
      .then((res) => {
        if (typeof res.data?.kitCollected === 'number') {
          setKitsCount(res.data.kitCollected);
        }
      })
      .catch(() => {});
  }, [eventId]);

  const submit = useCallback(async (raw, source) => {
    const code = String(raw).trim();
    const { eventId: eid, mode: currentMode } = latestRef.current;
    if (!code || !eid || busyRef.current) return;

    busyRef.current = true;
    try {
      if (scannerRef.current?.isScanning) {
        await scannerRef.current.pause(true);
      }
    } catch {
      // abaikan jika belum scanning
    }

    const isQr = source === 'camera' || code.length > 10 || code.includes(':');
    const payload = isQr
      ? { qrToken: code, event_id: eid, mode: currentMode }
      : { bibNumber: code, event_id: eid, mode: currentMode };

    try {
      const res = await organizerAPI.scan(payload);
      const d = res.data || {};
      const recordedAt = d.recordedAt || new Date().toISOString();

      setResult({
        state: 'success',
        title: res.message || (currentMode === 'kit' ? 'Race kit verified' : 'Runner checked in'),
        name: d.name || '-',
        line: `BIB ${d.bibNumber || code}${d.category ? ` · ${d.category}` : ''}`,
        detail: currentMode === 'kit' ? 'Ready to hand over race kit' : 'Cleared for start line',
        detail2: [
          d.jerseySize ? `Jersey ${d.jerseySize}` : null,
          `Recorded ${formatDateTime(recordedAt)}`,
        ]
          .filter(Boolean)
          .join(' · '),
      });

      if (typeof d.kitsCollected === 'number') {
        setKitsCount(d.kitsCollected);
      } else if (currentMode === 'kit') {
        setKitsCount((c) => c + 1);
      }

      setHistory((prev) =>
        [
          {
            id: `${Date.now()}-${Math.random()}`,
            name: d.name || '-',
            bib: d.bibNumber || code,
            category: d.category || '-',
            time: new Date(recordedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
            type: currentMode === 'kit' ? 'Kit' : 'Start',
            by: d.recordedBy || '',
          },
          ...prev,
        ].slice(0, 30)
      );

      if (navigator.vibrate) navigator.vibrate(80);
    } catch (err) {
      const d = err.response?.data?.data;
      const msg = getErrorMessage(err, 'Invalid code.');
      const isAlready = Boolean(d?.recordedAt) || /already|sudah/i.test(msg);

      setResult({
        state: isAlready ? 'already' : 'invalid',
        title: msg,
        name: d?.name || '',
        line: d ? `BIB ${d.bibNumber || code}${d.category ? ` · ${d.category}` : ''}` : `Code: ${code}`,
        detail: d?.recordedAt
          ? `Recorded ${formatDateTime(d.recordedAt)}${d.recordedBy ? ` by ${d.recordedBy}` : ''}`
          : 'Check the BIB number or ask the runner to refresh their QR.',
        detail2: '',
      });

      if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
    } finally {
      busyRef.current = false;
    }
  }, []);

  const startCamera = useCallback(async () => {
    if (typeof window === 'undefined') return;
    if (!window.isSecureContext) {
      setCamState('insecure');
      return;
    }

    setCamState('idle');
    try {
      const html5Qr = scannerRef.current || new Html5Qrcode('qr-reader');
      scannerRef.current = html5Qr;

      if (!html5Qr.isScanning) {
        await html5Qr.start(
          { facingMode: 'environment' },
          { fps: 10 },
          (decodedText) => {
            if (busyRef.current || decodedText === lastCodeRef.current) return;
            lastCodeRef.current = decodedText;
            submit(decodedText, 'camera');
          },
          () => {}
        );
      }

      setCamState('running');
      try {
        const caps = html5Qr.getRunningTrackCapabilities();
        setTorchOk(Boolean(caps && caps.torch));
      } catch {
        setTorchOk(false);
      }
    } catch {
      setCamState('denied');
    }
  }, [submit]);

  useEffect(() => {
    if (loading || !eventId || tab !== 'scanner') return undefined;
    startCamera();

    return () => {
      const qr = scannerRef.current;
      if (qr?.isScanning) {
        qr.stop()
          .then(() => qr.clear())
          .catch(() => {});
      }
      setTorchOk(false);
      setTorchOn(false);
    };
  }, [loading, eventId, tab, startCamera]);

  const handleNext = () => {
    setResult(null);
    lastCodeRef.current = '';
    try {
      if (scannerRef.current) scannerRef.current.resume();
    } catch {
      // abaikan
    }
  };

  const handleModeChange = (nextMode) => {
    setMode(nextMode);
    handleNext();
  };

  const toggleTorch = async () => {
    if (!scannerRef.current) return;
    try {
      const next = !torchOn;
      await scannerRef.current.applyVideoConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      // torch tidak didukung
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    const code = manual.trim();
    if (!code) return;
    setManual('');
    lastCodeRef.current = '';
    submit(code, 'input');
  };

  if (loading) return <Spinner />;

  return (
    <div className="mx-auto max-w-[480px] overflow-hidden rounded-3xl border border-[#e2e0d8] bg-[#f4f3ee] text-[#0c2016] shadow-sm">
      <style>{`
        #qr-reader { position: absolute; inset: 0; }
        #qr-reader video { width: 100% !important; height: 100% !important; object-fit: cover; }
        @keyframes scanlineMove { 0%, 100% { top: 10%; } 50% { top: 86%; } }
        .animate-scanline { animation: scanlineMove 2.4s ease-in-out infinite; }
      `}</style>

      {/* Header */}
      <header className="flex items-start justify-between bg-[#12392b] px-5 pb-5 pt-6 text-white">
        <div>
          <h1 className="text-[22px] font-semibold leading-tight">
            {mode === 'kit' ? 'Race kit check-in' : 'Race start check-in'}
          </h1>
          <select
            value={eventId}
            onChange={(e) => {
              setEventId(e.target.value);
              handleNext();
              setHistory([]);
            }}
            aria-label="Select event"
            className="mt-1 max-w-[280px] cursor-pointer bg-transparent text-xs text-white/75 focus:outline-none"
          >
            {events.map((ev) => (
              <option key={getId(ev)} value={getId(ev)} className="text-stone-900">
                {ev.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          aria-label="Help"
          className="text-white/75 transition hover:text-white"
        >
          <Question className="h-6 w-6" />
        </button>
      </header>

      {/* Body */}
      <div className="p-5">
        {tab === 'scanner' ? (
          <div>
            {/* Mode Toggle */}
            <div className="flex rounded-xl border border-[#e2e0d8] bg-white p-1 text-sm font-semibold">
              <button
                type="button"
                onClick={() => handleModeChange('kit')}
                className={`h-9 flex-1 rounded-lg transition-colors ${
                  mode === 'kit' ? 'bg-[#1f5c42] text-white' : 'text-stone-500 hover:text-stone-900'
                }`}
              >
                Race kit
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('checkin')}
                className={`h-9 flex-1 rounded-lg transition-colors ${
                  mode === 'checkin'
                    ? 'bg-[#1f5c42] text-white'
                    : 'text-stone-500 hover:text-stone-900'
                }`}
              >
                Race start
              </button>
            </div>

            {/* Camera Viewfinder */}
            <div className="relative mt-4 h-[260px] overflow-hidden rounded-3xl bg-[#17261f]">
              <div id="qr-reader" />

              <div className="pointer-events-none absolute inset-0">
                <span className="absolute left-4 top-4 text-[10px] tracking-wide text-white/70">
                  CAMERA · REAR
                </span>
                <div className="absolute left-1/2 top-1/2 h-[150px] w-[150px] -translate-x-1/2 -translate-y-[56%]">
                  <span className="absolute left-0 top-0 h-9 w-9 rounded-tl-lg border-l-4 border-t-4 border-[#d6f26b]" />
                  <span className="absolute right-0 top-0 h-9 w-9 rounded-tr-lg border-r-4 border-t-4 border-[#d6f26b]" />
                  <span className="absolute bottom-0 left-0 h-9 w-9 rounded-bl-lg border-b-4 border-l-4 border-[#d6f26b]" />
                  <span className="absolute bottom-0 right-0 h-9 w-9 rounded-br-lg border-b-4 border-r-4 border-[#d6f26b]" />
                  {!result && camState === 'running' && (
                    <span className="animate-scanline absolute left-2 right-2 h-px bg-white/70" />
                  )}
                </div>
                <p className="absolute inset-x-0 bottom-4 text-center text-xs text-white/70">
                  Align the runner&apos;s QR code inside the frame
                </p>
              </div>

              {torchOk && camState === 'running' && (
                <button
                  type="button"
                  onClick={toggleTorch}
                  className="absolute right-4 top-3 text-white/80 hover:text-white"
                >
                  <Flashlight
                    weight={torchOn ? 'fill' : 'regular'}
                    className={`h-5 w-5 ${torchOn ? 'text-[#d6f26b]' : ''}`}
                  />
                </button>
              )}

              {camState !== 'running' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#17261f] px-8 text-center text-sm text-white/80">
                  {camState === 'idle' && <p>Starting camera…</p>}
                  {camState === 'insecure' && (
                    <p>
                      The camera needs a secure (HTTPS) connection. Open this page through an
                      https:// link, or enter the BIB number below.
                    </p>
                  )}
                  {camState === 'denied' && (
                    <>
                      <p>
                        Camera access was blocked or no camera was detected. Allow camera access or
                        enter the BIB number below.
                      </p>
                      <button
                        type="button"
                        onClick={startCamera}
                        className="mt-3 rounded-lg bg-white/10 px-4 py-2 text-xs font-medium text-white hover:bg-white/20"
                      >
                        Try again
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Manual Input */}
            <form onSubmit={handleManualSubmit} className="relative mt-4">
              <MagnifyingGlass className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-400" />
              <input
                value={manual}
                onChange={(e) => setManual(e.target.value)}
                placeholder="Enter BIB number manually"
                className="h-12 w-full rounded-xl border border-[#e2e0d8] bg-white pl-12 pr-12 text-[15px] text-stone-900 placeholder:text-stone-400 focus:border-[#1f5c42] focus:outline-none"
              />
              <button
                type="submit"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#1f5c42] hover:text-[#12392b]"
              >
                <ArrowRight className="h-6 w-6" />
              </button>
            </form>

            {/* Result Card */}
            {result && (
              <div
                className={`mt-4 rounded-2xl border p-5 ${
                  result.state === 'success'
                    ? 'border-[#cfe3d6] bg-[#e8f1ea]'
                    : result.state === 'already'
                      ? 'border-[#f1dfb8] bg-[#fff6e0]'
                      : 'border-[#f2c9c5] bg-[#fdeceb]'
                }`}
              >
                <div className="flex items-center gap-3">
                  {result.state === 'success' && (
                    <CheckCircle weight="fill" className="h-8 w-8 shrink-0 text-[#1f5c42]" />
                  )}
                  {result.state === 'already' && (
                    <Warning weight="fill" className="h-8 w-8 shrink-0 text-[#a8670f]" />
                  )}
                  {result.state === 'invalid' && (
                    <XCircle weight="fill" className="h-8 w-8 shrink-0 text-[#b42318]" />
                  )}
                  <p
                    className={`text-[22px] font-semibold leading-tight ${
                      result.state === 'success'
                        ? 'text-[#1f5c42]'
                        : result.state === 'already'
                          ? 'text-[#a8670f]'
                          : 'text-[#b42318]'
                    }`}
                  >
                    {result.title}
                  </p>
                </div>

                {result.name && <p className="mt-4 text-xl font-semibold">{result.name}</p>}
                {result.line && <p className="mt-1 text-sm text-stone-500">{result.line}</p>}

                {result.detail && (
                  <div className="mt-4 border-t border-black/10 pt-4">
                    <p
                      className={`text-sm font-semibold ${
                        result.state === 'success' ? 'text-[#1f5c42]' : 'text-stone-700'
                      }`}
                    >
                      {result.detail}
                    </p>
                    {result.detail2 && (
                      <p className="mt-1 text-sm text-stone-600">{result.detail2}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {result && (
              <button
                type="button"
                onClick={handleNext}
                className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#1f5c42] font-semibold text-white hover:bg-[#184c36]"
              >
                <Scan className="h-5 w-5" />
                Scan next runner
              </button>
            )}

            <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-xs text-stone-500">
              <CloudCheck className="h-4 w-4" />
              Synced just now · {kitsCount} kits collected
            </p>
          </div>
        ) : (
          <div>
            <h2 className="text-lg font-semibold">Recent check-ins</h2>
            <div className="mt-3 divide-y divide-[#e2e0d8] rounded-2xl border border-[#e2e0d8] bg-white">
              {history.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-stone-500">No check-ins yet.</p>
              ) : (
                history.map((h) => (
                  <div key={h.id} className="flex items-center justify-between px-4 py-3">
                    <div>
                      <p className="text-sm font-semibold">{h.name}</p>
                      <p className="text-xs text-stone-500">
                        BIB {h.bib} · {h.category}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold">{h.time}</p>
                      <p className="text-[11px] text-stone-500">
                        {h.type === 'Kit' ? 'Race kit' : 'Race start'}
                        {h.by ? ` · ${h.by}` : ''}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Tabs (menyatu di dalam card, tidak fixed ke layar) */}
      <nav className="flex border-t border-[#e2e0d8] bg-white">
        <button
          type="button"
          onClick={() => setTab('scanner')}
          className={`flex flex-1 flex-col items-center gap-1 py-3 text-[11px] ${
            tab === 'scanner' ? 'font-semibold text-[#1f5c42]' : 'text-stone-400'
          }`}
        >
          <Scan className="h-6 w-6" />
          Scanner
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`flex flex-1 flex-col items-center gap-1 py-3 text-[11px] ${
            tab === 'history' ? 'font-semibold text-[#1f5c42]' : 'text-stone-400'
          }`}
        >
          <ClockCounterClockwise className="h-6 w-6" />
          History ({history.length})
        </button>
      </nav>

      {/* Help Modal */}
      {helpOpen && (
        <div
          onClick={() => setHelpOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[440px] space-y-3 rounded-3xl bg-white p-6 text-sm text-stone-700 shadow-xl"
          >
            <h2 className="text-lg font-semibold text-stone-900">How to check in a runner</h2>
            <p>1. Choose <b>Race kit</b> (kit collection day) or <b>Race start</b> (race morning).</p>
            <p>2. Point the camera at the runner&apos;s QR code from the participant portal.</p>
            <p>3. A green card means valid. Amber means already used. Red means invalid.</p>
            <p>4. If the QR cannot be read, type the BIB number in the field below the camera.</p>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="mt-2 h-11 w-full rounded-xl bg-[#1f5c42] font-semibold text-white hover:bg-[#184c36]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}