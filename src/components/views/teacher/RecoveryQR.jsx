import { useMemo, useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight, QrCode, LayoutGrid, Square, Link2, FileDown } from 'lucide-react';
import QRCode from 'qrcode';
import { encodeSession, encodeHistoryPayload } from '../../../utils/qrData';

function loadTeacherData() {
  try {
    const stored = localStorage.getItem('muscu_teacher_data');
    return stored ? JSON.parse(stored) : { students: [] };
  } catch { return { students: [] }; }
}

const dayKey = (ts) => new Date(ts).toLocaleDateString('sv-SE');
const dayLabel = (key) =>
  new Date(key + 'T12:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });

const LABEL_H = 18;
const GAP = 8;
const HEADER_H = 56;

function useViewport() {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight });
  const [vp, setVp] = useState(read);
  useEffect(() => {
    const on = () => setVp(read());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return vp;
}

// Pick the column count giving the largest QR so everything fits without scrolling
function bestLayout(n, w, h) {
  let best = { cols: 1, size: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const size = Math.floor(Math.min(
      (w - GAP * (cols - 1)) / cols,
      (h - GAP * (rows - 1)) / rows - LABEL_H
    ));
    if (size > best.size) best = { cols, size };
  }
  return best;
}

const QRImage = ({ data, size }) => {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    QRCode.toDataURL(data, { width: 700, margin: 2, errorCorrectionLevel: 'L' }).then(setUrl).catch(() => setUrl(null));
  }, [data]);
  return (
    <div className="bg-white rounded-lg overflow-hidden" style={{ width: size, height: size }}>
      {url && <img src={url} alt="" style={{ width: size, height: size, imageRendering: 'crisp-edges' }} />}
    </div>
  );
};

export const RecoveryQR = ({ studentId, setView }) => {
  const data = loadTeacherData();
  const student = data.students.find(s => s.id === studentId);
  const vp = useViewport();
  const [single, setSingle] = useState(() => {
    try { return localStorage.getItem('muscu_recovery_single') === '1'; } catch { return false; }
  });
  const [current, setCurrent] = useState(0);
  const toggleMode = () => {
    setSingle(v => {
      try { localStorage.setItem('muscu_recovery_single', v ? '0' : '1'); } catch { /* ignore */ }
      return !v;
    });
  };

  const items = useMemo(() => {
    if (!student) return [];
    const entries = (student.sessions || [])
      .filter(s => s.seance)
      .map(s => ({ seance: s.seance, day: dayKey(s.seance.workout?.completedAt || s.seance.createdAt || s.receivedAt) }))
      .sort((a, b) => a.day.localeCompare(b.day));
    const days = entries.map(e => e.day);
    const profile = { id: student.id, name: student.name };
    return entries.map((e, i) => ({ day: e.day, qr: encodeSession(profile, e.seance, { i, d: days }) }));
  }, [studentId]);

  const back = () => setView('teacher_student');
  const [feedback, setFeedback] = useState(null);
  const flash = (msg) => { setFeedback(msg); setTimeout(() => setFeedback(null), 2500); };

  const sessionsForShare = () => (student.sessions || []).map(s => s.seance).filter(Boolean);

  const copyLink = async () => {
    const payload = encodeHistoryPayload({ id: student.id, name: student.name }, sessionsForShare());
    const url = `${window.location.origin}${window.location.pathname}#recup=${payload}`;
    try {
      await navigator.clipboard.writeText(url);
      flash('Lien copié');
    } catch {
      window.prompt('Copiez ce lien :', url);
    }
  };

  const sendFile = async () => {
    const payload = {
      muscuRecovery: 1,
      profile: { id: student.id, name: student.name },
      sessions: JSON.parse(JSON.stringify(sessionsForShare())),
    };
    const fileName = `seances-${student.name.replace(/[^a-zA-Z0-9]+/g, '')}.json`;
    const file = new File([JSON.stringify(payload)], fileName, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Mes séances MuscuTracker' }); return; } catch { /* cancelled */ }
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url; a.download = fileName;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    flash('Fichier téléchargé');
  };

  if (!student) {
    return (
      <div className="text-center py-10">
        <p className="text-slate-400">Élève introuvable.</p>
        <button onClick={() => setView('teacher_hub')} className="mt-3 text-blue-400 text-sm">Retour</button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="space-y-4 animate-fade-in">
        <button onClick={back} className="text-slate-400 text-sm flex items-center gap-1">
          <ChevronLeft size={16} /> Retour
        </button>
        <div className="text-center py-10">
          <QrCode size={40} className="text-slate-700 mx-auto mb-3" />
          <p className="text-slate-400 text-sm">Aucune séance collectée pour {student.name}.</p>
        </div>
      </div>
    );
  }

  const pad = 12;
  const NAV_H = 64;
  const grid = bestLayout(items.length, vp.w - pad * 2, vp.h - HEADER_H - pad * 2);
  const oneSize = Math.floor(Math.min(vp.w - pad * 2, vp.h - HEADER_H - NAV_H - pad * 2 - LABEL_H));
  const cur = Math.min(current, items.length - 1);

  return (
    <div className="fixed inset-0 z-40 bg-slate-950 flex flex-col overflow-hidden">
      <div className="flex items-center gap-2 px-3 shrink-0" style={{ height: HEADER_H }}>
        <button onClick={back} className="text-slate-300 hover:text-white p-1" aria-label="Retour">
          <ChevronLeft size={24} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-white font-bold text-sm truncate">{student.name}</div>
          <div className="text-slate-400 text-xs">{items.length} QR · à scanner dans « Récupérer séances »</div>
        </div>
        <button onClick={copyLink} aria-label="Copier le lien de récupération" title="Copier le lien"
          className="shrink-0 p-2 rounded-full bg-slate-800 border border-slate-700 text-slate-200 hover:border-slate-500">
          <Link2 size={15} />
        </button>
        <button onClick={sendFile} aria-label="Envoyer un fichier de récupération" title="Envoyer / télécharger un fichier"
          className="shrink-0 p-2 rounded-full bg-slate-800 border border-slate-700 text-slate-200 hover:border-slate-500">
          <FileDown size={15} />
        </button>
        {items.length > 1 && (
          <button
            onClick={toggleMode}
            className="shrink-0 flex items-center gap-1.5 bg-slate-800 border border-slate-700 hover:border-slate-500 text-slate-200 text-xs font-semibold rounded-full px-3 py-1.5"
          >
            {single ? <><LayoutGrid size={13} /> <span className="hidden min-[400px]:inline">Tous</span></> : <><Square size={13} /> <span className="hidden min-[400px]:inline">Un par un</span></>}
          </button>
        )}
      </div>

      {feedback && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 bg-emerald-600 text-white text-xs font-bold px-3 py-1.5 rounded-full z-10">{feedback}</div>
      )}

      {single && items.length > 1 ? (
        <>
          <div className="flex-1 flex flex-col items-center justify-center" style={{ padding: pad }}>
            <QRImage data={items[cur].qr} size={oneSize} />
            <div className="text-slate-200 text-sm font-semibold mt-1" style={{ height: LABEL_H + 4 }}>
              {cur + 1}/{items.length} · Séance du {dayLabel(items[cur].day)}
            </div>
          </div>
          <div className="flex gap-3 shrink-0" style={{ height: NAV_H, padding: `0 ${pad}px ${pad}px` }}>
            <button
              onClick={() => setCurrent(Math.max(0, cur - 1))}
              disabled={cur === 0}
              className="flex-1 flex items-center justify-center gap-1 rounded-xl font-bold text-sm border border-slate-600 text-slate-200 disabled:opacity-30"
            >
              <ChevronLeft size={18} /> Précédent
            </button>
            <button
              onClick={() => setCurrent(Math.min(items.length - 1, cur + 1))}
              disabled={cur === items.length - 1}
              className="flex-1 flex items-center justify-center gap-1 rounded-xl font-bold text-sm bg-blue-600 text-white disabled:opacity-30"
            >
              Suivant <ChevronRight size={18} />
            </button>
          </div>
        </>
      ) : (
        <div className="flex-1 flex items-center justify-center" style={{ padding: pad }}>
          <div className="grid justify-center" style={{ gridTemplateColumns: `repeat(${grid.cols}, ${grid.size}px)`, gap: GAP }}>
            {items.map((it, i) => (
              <div key={i} className="flex flex-col items-center">
                <QRImage data={it.qr} size={grid.size} />
                <div className="text-slate-300 text-[11px] font-semibold" style={{ height: LABEL_H, lineHeight: `${LABEL_H}px` }}>
                  {i + 1}. Séance du {dayLabel(it.day)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
