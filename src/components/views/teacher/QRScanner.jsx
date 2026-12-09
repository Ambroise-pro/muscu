import { useEffect, useRef, useState, useCallback } from 'react';
import jsQR from 'jsqr';
import { Camera, CameraOff, X } from 'lucide-react';

export const QRScanner = ({ onResult, onClose, hint = 'Pointez la caméra vers le QR code' }) => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const [started, setStarted] = useState(false);
  const [error, setError] = useState(null);
  const [lastScan, setLastScan] = useState(null);

  const scan = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState !== video.HAVE_ENOUGH_DATA) {
      rafRef.current = requestAnimationFrame(scan);
      return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(video, 0, 0);

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = jsQR(imageData.data, imageData.width, imageData.height, {
      inversionAttempts: 'dontInvert'
    });

    if (code && code.data && code.data !== lastScan) {
      setLastScan(code.data);
      onResult(code.data);
    } else {
      rafRef.current = requestAnimationFrame(scan);
    }
  }, [lastScan, onResult]);

  useEffect(() => {
    async function startCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.setAttribute('playsinline', true);
          await videoRef.current.play();
        }
        setStarted(true);
      } catch (e) {
        setError("Impossible d'accéder à la caméra. Vérifiez les permissions.");
      }
    }
    startCamera();
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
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

      <div className="relative flex-1 flex items-center justify-center overflow-hidden">
        {error ? (
          <div className="text-center px-6">
            <CameraOff size={48} className="text-slate-500 mx-auto mb-3" />
            <p className="text-white text-sm">{error}</p>
            <button
              onClick={onClose}
              className="mt-4 bg-slate-700 text-white px-6 py-2 rounded-full text-sm"
            >
              Retour
            </button>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              className="w-full h-full object-cover"
              muted
              playsInline
            />
            {/* Viewfinder overlay */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="relative w-56 h-56">
                <div className="absolute inset-0 border-2 border-white/30 rounded-lg" />
                {/* Corners */}
                <div className="absolute top-0 left-0 w-6 h-6 border-t-3 border-l-3 border-white rounded-tl-lg" style={{ borderWidth: 3 }} />
                <div className="absolute top-0 right-0 w-6 h-6 border-t-3 border-r-3 border-white rounded-tr-lg" style={{ borderWidth: 3 }} />
                <div className="absolute bottom-0 left-0 w-6 h-6 border-b-3 border-l-3 border-white rounded-bl-lg" style={{ borderWidth: 3 }} />
                <div className="absolute bottom-0 right-0 w-6 h-6 border-b-3 border-r-3 border-white rounded-br-lg" style={{ borderWidth: 3 }} />
              </div>
            </div>
          </>
        )}
      </div>

      <canvas ref={canvasRef} className="hidden" />

      <div className="px-4 py-4 bg-black/80 text-center">
        <p className="text-slate-300 text-sm">{hint}</p>
        {lastScan && (
          <p className="text-emerald-400 text-xs mt-1">QR détecté ✓</p>
        )}
      </div>
    </div>
  );
};
