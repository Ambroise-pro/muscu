import { useEffect, useRef, useState, useCallback } from 'react';
import jsQR from 'jsqr';
import { Camera, CameraOff, X } from 'lucide-react';

// Cooldown (ms) before the same QR code can be scanned again
const RESCAN_COOLDOWN = 3000;

export const QRScanner = ({ onResult, onClose, hint = 'Pointez la caméra vers le QR code', overlay = null }) => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const lastScanRef = useRef(null);
  const cooldownRef = useRef(null);
  const [started, setStarted] = useState(false);
  const [error, setError] = useState(null);
  const [flash, setFlash] = useState(false); // brief green flash on detect

  const resumeScan = useCallback(() => {
    lastScanRef.current = null;
    setFlash(false);
  }, []);

  const scan = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    if (video.readyState < video.HAVE_ENOUGH_DATA || video.videoWidth === 0) {
      rafRef.current = requestAnimationFrame(scan);
      return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(video, 0, 0);

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = jsQR(imageData.data, imageData.width, imageData.height, {
      inversionAttempts: 'attemptBoth'
    });

    if (code && code.data && code.data !== lastScanRef.current) {
      lastScanRef.current = code.data;
      setFlash(true);
      onResult(code.data);
      // Auto-clear after cooldown so the next student can scan
      if (cooldownRef.current) clearTimeout(cooldownRef.current);
      cooldownRef.current = setTimeout(resumeScan, RESCAN_COOLDOWN);
    }

    rafRef.current = requestAnimationFrame(scan);
  }, [onResult, resumeScan]);

  useEffect(() => {
    let cancelled = false;

    async function startCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }
        });
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;

        const video = videoRef.current;
        if (!video) return;

        video.srcObject = stream;
        video.setAttribute('playsinline', '');
        video.setAttribute('muted', '');

        await new Promise((resolve, reject) => {
          video.onloadedmetadata = resolve;
          video.onerror = reject;
          setTimeout(reject, 8000, new Error('timeout'));
        });

        await video.play();
        if (!cancelled) setStarted(true);
      } catch (e) {
        if (!cancelled) {
          setError(
            e?.name === 'NotAllowedError'
              ? "Permission caméra refusée. Autorisez l'accès dans les réglages du navigateur."
              : "Impossible d'accéder à la caméra."
          );
        }
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (cooldownRef.current) clearTimeout(cooldownRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
    };
  }, []);

  useEffect(() => {
    if (started) {
      rafRef.current = requestAnimationFrame(scan);
    }
  }, [started, scan]);

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 bg-black/80 z-10">
        <span className="text-white font-bold text-sm flex items-center gap-2">
          <Camera size={18} /> Scanner QR
        </span>
        <button onClick={onClose} className="text-white p-1">
          <X size={22} />
        </button>
      </div>

      <div className="relative flex-1 flex items-center justify-center overflow-hidden bg-black">
        {error ? (
          <div className="text-center px-6">
            <CameraOff size={48} className="text-slate-500 mx-auto mb-3" />
            <p className="text-white text-sm mb-4">{error}</p>
            <button onClick={onClose} className="bg-slate-700 text-white px-6 py-2 rounded-full text-sm">
              Retour
            </button>
          </div>
        ) : (
          <>
            <video ref={videoRef} className="w-full h-full object-cover" autoPlay muted playsInline />

            {/* Brief green flash on detect */}
            {flash && (
              <div className="absolute inset-0 bg-emerald-500/20 pointer-events-none transition-opacity" />
            )}

            {/* Viewfinder */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="relative w-60 h-60">
                <div className="absolute inset-0 border border-white/20 rounded-lg" />
                <div className="absolute top-0 left-0 w-7 h-7 border-white rounded-tl-lg" style={{ borderTopWidth: 3, borderLeftWidth: 3 }} />
                <div className="absolute top-0 right-0 w-7 h-7 border-white rounded-tr-lg" style={{ borderTopWidth: 3, borderRightWidth: 3 }} />
                <div className="absolute bottom-0 left-0 w-7 h-7 border-white rounded-bl-lg" style={{ borderBottomWidth: 3, borderLeftWidth: 3 }} />
                <div className="absolute bottom-0 right-0 w-7 h-7 border-white rounded-br-lg" style={{ borderBottomWidth: 3, borderRightWidth: 3 }} />
                {started && !flash && (
                  <div className="absolute left-0 right-0 h-0.5 bg-blue-400/70"
                    style={{ animation: 'scanline 2s linear infinite', top: '50%' }}
                  />
                )}
              </div>
            </div>

            {!started && !error && (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="text-white/50 text-sm">Démarrage caméra…</div>
              </div>
            )}

            {/* Overlay slot: banners, assignment forms, etc. */}
            {overlay}
          </>
        )}
      </div>

      <canvas ref={canvasRef} className="hidden" />

      <div className="px-4 py-4 bg-black/80 text-center">
        <p className="text-slate-300 text-sm">{hint}</p>
      </div>

      <style>{`
        @keyframes scanline {
          0% { top: 10%; }
          50% { top: 90%; }
          100% { top: 10%; }
        }
      `}</style>
    </div>
  );
};
