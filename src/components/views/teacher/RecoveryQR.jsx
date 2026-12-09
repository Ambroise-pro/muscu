import { useMemo } from 'react';
import { ChevronLeft, QrCode, Info } from 'lucide-react';
import { QRCodeDisplay } from '../../ui/QRCodeDisplay';
import { encodeSession } from '../../../utils/qrData';

function loadTeacherData() {
  try {
    const stored = localStorage.getItem('muscu_teacher_data');
    return stored ? JSON.parse(stored) : { students: [] };
  } catch { return { students: [] }; }
}

const dayKey = (ts) => new Date(ts).toLocaleDateString('sv-SE');
const dayLabel = (key) =>
  new Date(key + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' });

export const RecoveryQR = ({ studentId, setView }) => {
  const data = loadTeacherData();
  const student = data.students.find(s => s.id === studentId);

  const items = useMemo(() => {
    if (!student) return [];
    const entries = (student.sessions || [])
      .filter(s => s.seance)
      .map(s => ({ seance: s.seance, day: dayKey(s.seance.workout?.completedAt || s.seance.createdAt || s.receivedAt) }))
      .sort((a, b) => a.day.localeCompare(b.day));
    const days = entries.map(e => e.day);
    const profile = { id: student.id, name: student.name };
    return entries.map((e, i) => ({
      day: e.day,
      qr: encodeSession(profile, e.seance, { i, d: days }),
    }));
  }, [studentId]);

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
        <button onClick={() => setView('teacher_student')} className="text-slate-400 text-sm flex items-center gap-1">
          <ChevronLeft size={16} /> Retour
        </button>
        <div className="text-center py-10">
          <QrCode size={40} className="text-slate-700 mx-auto mb-3" />
          <p className="text-slate-400 text-sm">Aucune séance collectée pour {student.name}.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-fade-in pb-8">
      <div className="flex items-center gap-2">
        <button onClick={() => setView('teacher_student')} className="text-slate-400 hover:text-white">
          <ChevronLeft size={22} />
        </button>
        <div>
          <h2 className="text-xl font-bold text-white">QR de récupération</h2>
          <p className="text-slate-400 text-sm">{student.name} · {items.length} séance{items.length > 1 ? 's' : ''}</p>
        </div>
      </div>

      <div className="bg-blue-900/20 border border-blue-500/40 rounded-xl px-4 py-3 flex gap-3">
        <Info size={18} className="text-blue-400 shrink-0 mt-0.5" />
        <div className="text-blue-200 text-xs leading-relaxed">
          Un QR code par séance. L'élève ouvre <em>Récupérer séances</em> et scanne les {items.length} QR codes à la suite :
          la liste des séances manquantes s'affiche dans son appli.
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {items.map((it, i) => (
          <div key={i} className="flex justify-center">
            <QRCodeDisplay data={it.qr} size={340} label={`Séance du ${dayLabel(it.day)} (${i + 1}/${items.length})`} />
          </div>
        ))}
      </div>

      <button
        onClick={() => setView('teacher_student')}
        className="w-full bg-slate-700 hover:bg-slate-600 text-white font-bold py-4 rounded-xl text-sm"
      >
        Terminé
      </button>
    </div>
  );
};
