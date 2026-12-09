import { useState, useCallback, useEffect, useRef } from 'react';
import { QrCode, CheckCircle, X, Circle, FileUp } from 'lucide-react';
import { QRScanner } from './teacher/QRScanner';
import { isValidMuscuQR, decodeSession } from '../../utils/qrData';

const dayKey = (ts) => new Date(ts).toLocaleDateString('sv-SE');
const dayLabel = (key) =>
  new Date(key + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' });
const seanceDay = (seance) => dayKey(seance.workout?.completedAt || seance.createdAt);

export const StudentRecoveryScan = ({ onRecoveryComplete, onCancel, initialPayload = null, onPayloadConsumed }) => {
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState([]); // [{ seance, profile }]
  const [expectedDays, setExpectedDays] = useState([]);
  const [error, setError] = useState(null);
  const fileRef = useRef(null);

  const addPayload = useCallback((payload) => {
    const sessions = (payload.sessions || []).filter(x => x && (x.workout || x.createdAt));
    if (sessions.length === 0) { setError('Aucune séance dans ce fichier.'); return; }
    setError(null);
    setExpectedDays(sessions.map(x => dayKey(x.workout?.completedAt || x.createdAt)));
    setScanned(prev => {
      const known = new Set(prev.map(p => p.seance.id));
      const added = sessions.filter(x => !known.has(x.id)).map(x => ({ seance: x, profile: payload.profile }));
      return [...prev, ...added];
    });
  }, []);

  useEffect(() => {
    if (initialPayload) {
      addPayload(initialPayload);
      onPayloadConsumed?.();
    }
  }, [initialPayload]);

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text());
      if (parsed?.muscuRecovery !== 1) throw new Error('bad');
      addPayload(parsed);
    } catch {
      setError("Ce fichier n'est pas un fichier de récupération MuscuTracker.");
    }
  };

  const handleQRResult = useCallback((qrData) => {
    if (!isValidMuscuQR(qrData) || !qrData.startsWith('MUSCU:1:s:')) {
      setError("Ce QR code n'est pas un QR de récupération MuscuTracker.");
      return;
    }
    const decoded = decodeSession(qrData);
    if (!decoded?.seance) {
      setError('QR code illisible, réessayez.');
      return;
    }
    setError(null);
    if (decoded.rec?.d?.length) setExpectedDays(decoded.rec.d);
    setScanned(prev => prev.some(s => s.seance.id === decoded.seance.id)
      ? prev
      : [...prev, { seance: decoded.seance, profile: decoded.profile }]);
  }, []);

  const scannedDays = scanned.map(s => seanceDay(s.seance));
  const pool = [...scannedDays];
  const missingDays = expectedDays.filter(d => {
    const idx = pool.indexOf(d);
    if (idx === -1) return true;
    pool.splice(idx, 1);
    return false;
  });
  const total = expectedDays.length || scanned.length;
  const allDone = expectedDays.length > 0 && missingDays.length === 0;

  const confirmImport = () => {
    const sorted = [...scanned].sort((a, b) => seanceDay(b.seance).localeCompare(seanceDay(a.seance)));
    onRecoveryComplete({ profile: scanned[0].profile, sessions: sorted.map(s => s.seance) });
  };

  const sessionList = (
    <div className="space-y-1.5">
      {[...scanned]
        .sort((a, b) => seanceDay(a.seance).localeCompare(seanceDay(b.seance)))
        .map(s => (
          <div key={s.seance.id} className="flex items-center gap-2 text-sm">
            <CheckCircle size={15} className="text-emerald-400 shrink-0" />
            <span className="text-white">Séance du {dayLabel(seanceDay(s.seance))}</span>
            <span className="text-slate-400 text-xs ml-auto">{s.seance.workout?.items?.length || 0} exercices</span>
          </div>
        ))}
      {missingDays.map((d, i) => (
        <div key={d + i} className="flex items-center gap-2 text-sm">
          <Circle size={15} className="text-amber-400 shrink-0" />
          <span className="text-amber-300">Manque : séance du {dayLabel(d)}</span>
        </div>
      ))}
    </div>
  );

  if (scanning) {
    return (
      <QRScanner
        onResult={handleQRResult}
        onClose={() => setScanning(false)}
        hint={allDone ? 'Toutes les séances sont scannées' : 'Scannez les QR codes à la suite, sans fermer la caméra'}
        overlay={
          <>
            <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none">
              <div className={`backdrop-blur-sm rounded-2xl px-4 py-2 text-sm font-bold ${allDone ? 'bg-emerald-800/80 text-emerald-200' : 'bg-black/70 text-white'}`}>
                {allDone ? '✓ Tout est scanné' : <>{scanned.length}{total > scanned.length || expectedDays.length ? ` / ${total}` : ''} scannée{scanned.length > 1 ? 's' : ''}</>}
              </div>
              <button
                onClick={() => setScanning(false)}
                className="bg-blue-600 hover:bg-blue-500 text-white font-bold px-5 py-2 rounded-2xl text-sm pointer-events-auto"
              >
                Terminer
              </button>
            </div>
            {error && (
              <div className="absolute top-16 left-3 right-3 bg-red-900/80 text-red-200 text-xs rounded-xl px-3 py-2">{error}</div>
            )}
            {scanned.length > 0 && (
              <div className="absolute bottom-3 left-3 right-3 bg-black/75 backdrop-blur-sm rounded-2xl p-3 max-h-40 overflow-y-auto">
                {sessionList}
              </div>
            )}
          </>
        }
      />
    );
  }

  return (
    <div className="space-y-5 animate-fade-in pb-8">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Récupérer mes séances</h2>
          <p className="text-slate-400 text-sm mt-1">Scannez les QR codes affichés par votre professeur.</p>
        </div>
        <button onClick={onCancel} className="text-slate-400 hover:text-white p-1">
          <X size={22} />
        </button>
      </div>

      {scanned.length === 0 ? (
        <div className="bg-slate-800/40 border border-slate-700/40 rounded-xl px-4 py-4 text-sm text-slate-400 space-y-2">
          <p>Votre professeur affiche un QR code par séance.</p>
          <p>La caméra reste ouverte : scannez-les tous à la suite, la liste vous montre ceux qui manquent.</p>
        </div>
      ) : (
        <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl px-4 py-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-white text-sm font-bold">Séances scannées</span>
            <span className="text-slate-400 text-sm">{scanned.length}{expectedDays.length ? `/${expectedDays.length}` : ''}</span>
          </div>
          {sessionList}
        </div>
      )}

      {error && (
        <div className="bg-red-900/20 border border-red-500/40 rounded-xl px-4 py-3 text-red-300 text-sm">{error}</div>
      )}

      <button
        onClick={() => setScanning(true)}
        className="w-full flex flex-col items-center justify-center gap-2 bg-blue-600/20 border-2 border-blue-500/60 hover:bg-blue-600/30 rounded-xl py-8 transition-all"
      >
        <QrCode size={36} className="text-blue-400" />
        <span className="text-blue-200 font-bold">
          {scanned.length === 0 ? 'Scanner les QR codes' : missingDays.length > 0 ? `Continuer (${missingDays.length} manquante${missingDays.length > 1 ? 's' : ''})` : 'Scanner encore'}
        </span>
      </button>

      <button
        onClick={() => fileRef.current?.click()}
        className="w-full flex items-center justify-center gap-2 bg-slate-800/60 border border-slate-700/60 hover:border-slate-500 rounded-xl py-3 text-slate-200 text-sm font-semibold"
      >
        <FileUp size={16} /> Importer un fichier reçu de mon professeur
      </button>
      <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={onFile} />

      {scanned.length > 0 && (
        <>
          <button
            onClick={confirmImport}
            className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-4 rounded-xl flex items-center justify-center gap-2"
          >
            <CheckCircle size={18} /> Importer {scanned.length} séance{scanned.length > 1 ? 's' : ''} dans mon profil
          </button>
          <button onClick={() => { setScanned([]); setExpectedDays([]); setError(null); }} className="w-full text-slate-500 hover:text-slate-300 text-xs py-2">
            Réinitialiser
          </button>
        </>
      )}
    </div>
  );
};
