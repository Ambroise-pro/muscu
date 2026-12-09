import { useState, useCallback } from 'react';
import { QrCode, CheckCircle, X } from 'lucide-react';
import { QRScanner } from './teacher/QRScanner';
import { isValidMuscuQR, getChunkProgress, tryAssembleChunks } from '../../utils/qrData';

export const StudentRecoveryScan = ({ onRecoveryComplete, onCancel }) => {
  const [scanning, setScanning] = useState(false);
  const [scannedChunks, setScannedChunks] = useState([]);
  const [progress, setProgress] = useState({ received: 0, total: 0, transferId: null });
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);
  const [recoveredData, setRecoveredData] = useState(null);

  const handleQRResult = useCallback((qrData) => {
    setScanning(false);
    setError(null);

    if (!isValidMuscuQR(qrData)) {
      setError("Ce QR code ne provient pas de MuscuTracker.");
      return;
    }

    if (!qrData.startsWith('MUSCU:1:c:')) {
      setError("Ce QR code n'est pas un code de récupération. Demandez à votre professeur.");
      return;
    }

    setScannedChunks(prev => {
      const updated = [...prev, qrData];
      // Remove duplicates by exact QR content
      const unique = [...new Set(updated)];
      const prog = getChunkProgress(unique);
      setProgress(prog);

      const assembled = tryAssembleChunks(unique);
      if (assembled) {
        setDone(true);
        setRecoveredData(assembled);
      }
      return unique;
    });
  }, []);

  const confirmImport = () => {
    if (!recoveredData) return;
    onRecoveryComplete(recoveredData);
  };

  const reset = () => {
    setScannedChunks([]);
    setProgress({ received: 0, total: 0, transferId: null });
    setDone(false);
    setRecoveredData(null);
    setError(null);
  };

  if (scanning) {
    return (
      <QRScanner
        onResult={handleQRResult}
        onClose={() => setScanning(false)}
        hint={progress.total > 0
          ? `QR ${progress.received + 1} sur ${progress.total} — pointez vers le QR suivant`
          : "Pointez vers le premier QR code de récupération"
        }
      />
    );
  }

  if (done && recoveredData) {
    const sessCount = recoveredData.sessions?.length || 0;
    return (
      <div className="space-y-5 animate-fade-in pb-8">
        <div className="text-center py-6">
          <CheckCircle size={56} className="text-emerald-400 mx-auto mb-3" />
          <h2 className="text-xl font-bold text-white">Récupération réussie !</h2>
          <p className="text-slate-400 text-sm mt-1">
            {sessCount} séance{sessCount !== 1 ? 's' : ''} prête{sessCount !== 1 ? 's' : ''} à importer
            {recoveredData.profile?.name && ` pour ${recoveredData.profile.name}`}.
          </p>
        </div>

        <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl px-4 py-3 space-y-1 max-h-48 overflow-y-auto">
          {(recoveredData.sessions || []).map((s, i) => (
            <div key={i} className="flex items-center justify-between text-sm py-1 border-b border-slate-700/40 last:border-0">
              <span className="text-white text-xs">
                {new Date(s.workout?.completedAt || s.createdAt).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' })}
              </span>
              <span className="text-slate-400 text-xs">{s.workout?.items?.length || 0} exercices</span>
            </div>
          ))}
        </div>

        <button
          onClick={confirmImport}
          className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-4 rounded-xl flex items-center justify-center gap-2"
        >
          <CheckCircle size={18} /> Importer dans mon profil
        </button>
        <button onClick={reset} className="w-full text-slate-400 hover:text-slate-200 text-sm py-2">
          Recommencer
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-fade-in pb-8">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Récupérer mes séances</h2>
          <p className="text-slate-400 text-sm mt-1">Scannez les QR codes générés par votre professeur.</p>
        </div>
        <button onClick={onCancel} className="text-slate-400 hover:text-white p-1">
          <X size={22} />
        </button>
      </div>

      {/* Progress */}
      {progress.total > 0 && (
        <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl px-4 py-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-white text-sm font-bold">Progression</span>
            <span className="text-slate-400 text-sm">{progress.received}/{progress.total}</span>
          </div>
          <div className="bg-slate-700 rounded-full h-2">
            <div
              className="bg-blue-500 rounded-full h-2 transition-all duration-500"
              style={{ width: `${(progress.received / progress.total) * 100}%` }}
            />
          </div>
          <div className="flex gap-1 mt-3">
            {Array.from({ length: progress.total }).map((_, i) => (
              <div
                key={i}
                className={`flex-1 h-6 rounded flex items-center justify-center text-[10px] font-bold ${
                  i < progress.received
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-700 text-slate-500'
                }`}
              >
                {i + 1}
              </div>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="bg-red-900/20 border border-red-500/40 rounded-xl px-4 py-3 text-red-300 text-sm">
          {error}
        </div>
      )}

      {/* Instructions */}
      {progress.total === 0 && (
        <div className="bg-slate-800/40 border border-slate-700/40 rounded-xl px-4 py-4 text-sm text-slate-400 space-y-2">
          <p>Votre professeur va afficher une série de QR codes sur son téléphone ou tablette.</p>
          <p>Scannez-les un par un dans l'ordre. L'application assemblera automatiquement vos séances.</p>
        </div>
      )}

      <button
        onClick={() => setScanning(true)}
        className="w-full flex flex-col items-center justify-center gap-2 bg-blue-600/20 border-2 border-blue-500/60 hover:bg-blue-600/30 rounded-xl py-8 transition-all"
      >
        <QrCode size={36} className="text-blue-400" />
        <span className="text-blue-200 font-bold">
          {progress.total === 0
            ? 'Scanner le 1er QR code'
            : `Scanner le QR n°${progress.received + 1}`
          }
        </span>
        {progress.total > 0 && (
          <span className="text-blue-400/70 text-xs">{progress.total - progress.received} restant{progress.total - progress.received > 1 ? 's' : ''}</span>
        )}
      </button>

      {progress.received > 0 && (
        <button onClick={reset} className="w-full text-slate-500 hover:text-slate-300 text-xs py-2">
          Réinitialiser et recommencer
        </button>
      )}
    </div>
  );
};
