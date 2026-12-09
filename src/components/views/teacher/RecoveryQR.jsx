import { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight, QrCode, Info } from 'lucide-react';
import { QRCodeDisplay } from '../../ui/QRCodeDisplay';
import { encodeHistoryChunks } from '../../../utils/qrData';

function loadTeacherData() {
  try {
    const stored = localStorage.getItem('muscu_teacher_data');
    return stored ? JSON.parse(stored) : { students: [] };
  } catch { return { students: [] }; }
}

export const RecoveryQR = ({ studentId, setView }) => {
  const data = loadTeacherData();
  const student = data.students.find(s => s.id === studentId);
  const [chunks, setChunks] = useState([]);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    if (!student || student.sessions.length === 0) return;
    // Build a fake profile for encoding
    const profile = {
      id: student.id,
      name: student.name
    };
    const sessions = student.sessions.map(s => s.seance).filter(Boolean);
    const qrChunks = encodeHistoryChunks(profile, sessions);
    setChunks(qrChunks);
    setCurrent(0);
  }, [studentId]);

  if (!student) {
    return (
      <div className="text-center py-10">
        <p className="text-slate-400">Élève introuvable.</p>
        <button onClick={() => setView('teacher_hub')} className="mt-3 text-blue-400 text-sm">Retour</button>
      </div>
    );
  }

  if (student.sessions.length === 0) {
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

  const isFirst = current === 0;
  const isLast = current === chunks.length - 1;

  return (
    <div className="space-y-5 animate-fade-in pb-8">
      <div className="flex items-center gap-2">
        <button onClick={() => setView('teacher_student')} className="text-slate-400 hover:text-white">
          <ChevronLeft size={22} />
        </button>
        <div>
          <h2 className="text-xl font-bold text-white">QR de récupération</h2>
          <p className="text-slate-400 text-sm">{student.name}</p>
        </div>
      </div>

      {/* Instructions */}
      <div className="bg-blue-900/20 border border-blue-500/40 rounded-xl px-4 py-3 flex gap-3">
        <Info size={18} className="text-blue-400 shrink-0 mt-0.5" />
        <div className="text-blue-200 text-xs leading-relaxed">
          <strong>Instructions :</strong> L'élève doit scanner les {chunks.length} QR code{chunks.length > 1 ? 's' : ''} dans l'ordre.
          Dans l'appli, l'élève va sur <em>Récupérer séances</em> et scanne chaque QR un par un.
        </div>
      </div>

      {/* Progress indicator */}
      {chunks.length > 1 && (
        <div className="flex gap-1.5 justify-center">
          {chunks.map((_, i) => (
            <div
              key={i}
              className={`rounded-full transition-all ${
                i === current ? 'bg-blue-500 w-6 h-2' : i < current ? 'bg-blue-700 w-2 h-2' : 'bg-slate-700 w-2 h-2'
              }`}
            />
          ))}
        </div>
      )}

      {/* QR Code */}
      <div className="flex justify-center">
        {chunks.length > 0 && (
          <QRCodeDisplay
            data={chunks[current]}
            size={260}
            label={chunks.length > 1 ? `QR ${current + 1} sur ${chunks.length}` : `${student.sessions.length} séance${student.sessions.length > 1 ? 's' : ''} incluse${student.sessions.length > 1 ? 's' : ''}`}
          />
        )}
      </div>

      {/* Stats */}
      <div className="text-center text-slate-500 text-xs">
        {student.sessions.length} séance{student.sessions.length > 1 ? 's' : ''} · {chunks.length} QR code{chunks.length > 1 ? 's' : ''}
      </div>

      {/* Navigation */}
      {chunks.length > 1 && (
        <div className="flex gap-3">
          <button
            onClick={() => setCurrent(c => c - 1)}
            disabled={isFirst}
            className={`flex-1 flex items-center justify-center gap-2 py-4 rounded-xl font-bold text-sm border ${
              isFirst
                ? 'border-slate-800 text-slate-700 cursor-not-allowed'
                : 'border-slate-600 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <ChevronLeft size={18} /> Précédent
          </button>
          <button
            onClick={() => setCurrent(c => c + 1)}
            disabled={isLast}
            className={`flex-1 flex items-center justify-center gap-2 py-4 rounded-xl font-bold text-sm ${
              isLast
                ? 'bg-emerald-800/40 border border-emerald-700/40 text-emerald-600 cursor-not-allowed'
                : 'bg-blue-600 hover:bg-blue-500 text-white border border-blue-500'
            }`}
          >
            {isLast ? '✓ Terminé' : (<>Suivant <ChevronRight size={18} /></>)}
          </button>
        </div>
      )}

      {chunks.length === 1 && (
        <button
          onClick={() => setView('teacher_student')}
          className="w-full bg-slate-700 hover:bg-slate-600 text-white font-bold py-4 rounded-xl text-sm"
        >
          Terminé
        </button>
      )}
    </div>
  );
};
