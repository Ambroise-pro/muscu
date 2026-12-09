import { useState } from 'react';
import { Plus, QrCode, Users, Image, ChevronRight, Trash2, UserPlus, Search, GraduationCap } from 'lucide-react';
import { QRScanner } from './QRScanner';
import { decodeSession, isValidMuscuQR } from '../../../utils/qrData';
import { findBestMatch, getRankedMatches } from '../../../utils/fuzzyMatch';

function loadTeacherData() {
  try {
    const stored = localStorage.getItem('muscu_teacher_data');
    return stored ? JSON.parse(stored) : { students: [] };
  } catch { return { students: [] }; }
}

function saveTeacherData(data) {
  localStorage.setItem('muscu_teacher_data', JSON.stringify(data));
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

const RESSENTIS = ['', '😩', '😕', '😐', '😊', '🤩'];

export const TeacherHub = ({ setView, onBack, onSelectStudent }) => {
  const [data, setData] = useState(loadTeacherData);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState(null);
  const [pendingSession, setPendingSession] = useState(null);
  const [matchResult, setMatchResult] = useState(null);
  const [newStudentName, setNewStudentName] = useState('');
  const [search, setSearch] = useState('');

  const persist = (next) => {
    setData(next);
    saveTeacherData(next);
  };

  const handleQRResult = (qrData) => {
    setScanning(false);
    setScanError(null);

    if (!isValidMuscuQR(qrData)) {
      setScanError("Ce QR code ne provient pas de MuscuTracker. Assurez-vous que l'élève affiche bien le QR de fin de séance.");
      return;
    }
    if (!qrData.startsWith('MUSCU:1:s:')) {
      setScanError("Ce QR code est un fragment de récupération, pas une séance individuelle. L'élève doit afficher le QR depuis le bilan de séance.");
      return;
    }
    const decoded = decodeSession(qrData);
    if (!decoded) {
      setScanError("Échec de lecture du QR. Essayez à nouveau en tenant les deux écrans face à face, bien éclairés et sans reflets.");
      return;
    }

    const profileName = decoded.profile?.name || 'Inconnu';
    const best = findBestMatch(profileName, data.students);
    const ranked = getRankedMatches(profileName, data.students);

    setPendingSession({ decoded, profileName });
    setMatchResult({ best, ranked });
    setNewStudentName(profileName);
  };

  const assignToStudent = (studentId) => {
    if (!pendingSession) return;
    const next = { ...data, students: data.students.map(s => {
      if (s.id !== studentId) return s;
      const alreadyHas = s.sessions.some(
        sess => sess.seance?.id === pendingSession.decoded.seance?.id
      );
      if (alreadyHas) return s;
      const newSession = {
        id: generateId(),
        receivedAt: Date.now(),
        profileName: pendingSession.profileName,
        profileId: pendingSession.decoded.profile?.id,
        seance: pendingSession.decoded.seance
      };
      // Add alias if name differs
      const aliases = s.aliases || [];
      if (pendingSession.profileName !== s.name && !aliases.includes(pendingSession.profileName)) {
        aliases.push(pendingSession.profileName);
      }
      return { ...s, aliases, sessions: [newSession, ...(s.sessions || [])] };
    })};
    persist(next);
    setPendingSession(null);
    setMatchResult(null);
  };

  const createAndAssign = () => {
    if (!newStudentName.trim() || !pendingSession) return;
    const newStudent = {
      id: generateId(),
      name: newStudentName.trim(),
      photo: null,
      aliases: [],
      sessions: [{
        id: generateId(),
        receivedAt: Date.now(),
        profileName: pendingSession.profileName,
        profileId: pendingSession.decoded.profile?.id,
        seance: pendingSession.decoded.seance
      }]
    };
    persist({ ...data, students: [newStudent, ...data.students] });
    setPendingSession(null);
    setMatchResult(null);
    setNewStudentName('');
  };

  const addStudent = () => {
    const name = prompt("Nom de l'élève :");
    if (!name?.trim()) return;
    const newStudent = { id: generateId(), name: name.trim(), photo: null, aliases: [], sessions: [] };
    persist({ ...data, students: [newStudent, ...data.students] });
  };

  const deleteStudent = (id) => {
    if (!confirm("Supprimer cet élève et toutes ses séances collectées ?")) return;
    persist({ ...data, students: data.students.filter(s => s.id !== id) });
  };

  const filtered = data.students.filter(s =>
    s.name.toLowerCase().includes(search.toLowerCase())
  );

  if (scanning) {
    return (
      <QRScanner
        onResult={handleQRResult}
        onClose={() => setScanning(false)}
        hint="Pointez vers le QR de fin de séance de l'élève"
      />
    );
  }

  if (pendingSession && matchResult) {
    const { best, ranked } = matchResult;
    return (
      <div className="space-y-5 animate-fade-in">
        <div>
          <button onClick={() => { setPendingSession(null); setMatchResult(null); }} className="text-slate-400 text-xs mb-2">← Retour</button>
          <h2 className="text-xl font-bold text-white">Séance reçue</h2>
          <p className="text-slate-400 text-sm mt-1">Profil élève : <span className="text-white font-semibold">{pendingSession.profileName}</span></p>
          <p className="text-slate-500 text-xs mt-0.5">
            {new Date(pendingSession.decoded.seance?.workout?.completedAt || pendingSession.decoded.seance?.createdAt).toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long' })}
          </p>
        </div>

        {best && best.score >= 0.85 ? (
          <div className="bg-emerald-900/30 border border-emerald-500/50 rounded-xl p-4 space-y-3">
            <div className="text-emerald-300 text-sm font-bold">Élève identifié</div>
            <div className="flex items-center gap-3">
              {best.student.photo ? (
                <img src={best.student.photo} className="w-12 h-12 rounded-full object-cover" alt="" />
              ) : (
                <div className="w-12 h-12 rounded-full bg-slate-700 flex items-center justify-center text-slate-400 text-lg font-bold">
                  {best.student.name[0].toUpperCase()}
                </div>
              )}
              <div>
                <div className="text-white font-bold">{best.student.name}</div>
                <div className="text-emerald-400 text-xs">Correspondance : {Math.round(best.score * 100)}%</div>
              </div>
            </div>
            <button
              onClick={() => assignToStudent(best.student.id)}
              className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 rounded-xl"
            >
              Attribuer à {best.student.name}
            </button>
          </div>
        ) : (
          ranked.length > 0 && (
            <div className="bg-amber-900/20 border border-amber-600/40 rounded-xl p-4 space-y-3">
              <div className="text-amber-300 text-sm font-bold">Correspondances possibles</div>
              {ranked.map(({ student, score }) => (
                <button
                  key={student.id}
                  onClick={() => assignToStudent(student.id)}
                  className="w-full flex items-center justify-between bg-slate-900 border border-slate-700 hover:border-amber-500/60 rounded-lg px-4 py-3 text-left"
                >
                  <span className="text-white text-sm">{student.name}</span>
                  <span className="text-amber-400 text-xs">{Math.round(score * 100)}%</span>
                </button>
              ))}
            </div>
          )
        )}

        <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-4 space-y-3">
          <div className="text-slate-300 text-sm font-semibold">Créer un nouvel élève</div>
          <input
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm outline-none focus:border-blue-500/60"
            value={newStudentName}
            onChange={e => setNewStudentName(e.target.value)}
            placeholder="Nom complet de l'élève"
          />
          <button
            onClick={createAndAssign}
            disabled={!newStudentName.trim()}
            className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold py-3 rounded-xl text-sm"
          >
            <UserPlus size={16} className="inline mr-2" />
            Créer et attribuer
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-fade-in pb-8">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <GraduationCap size={22} className="text-blue-400" />
            <h2 className="text-2xl font-bold text-white">Mode Enseignant</h2>
          </div>
          <p className="text-slate-400 text-sm mt-1">{data.students.length} élève{data.students.length !== 1 ? 's' : ''}</p>
        </div>
        <button
          onClick={() => (onBack ? onBack() : setView('menu'))}
          className="text-slate-400 hover:text-white text-sm border border-slate-700 rounded-full px-3 py-1"
        >
          Retour
        </button>
      </div>

      {/* Scan error */}
      {scanError && (
        <div className="bg-red-900/30 border border-red-500/50 rounded-xl px-4 py-3 flex gap-3">
          <span className="text-red-400 text-lg shrink-0">⚠</span>
          <div className="flex-1">
            <p className="text-red-200 text-sm">{scanError}</p>
            <button
              onClick={() => { setScanError(null); setScanning(true); }}
              className="mt-2 text-red-300 text-xs underline"
            >
              Réessayer le scan
            </button>
          </div>
          <button onClick={() => setScanError(null)} className="text-red-500 shrink-0">✕</button>
        </div>
      )}

      {/* Main actions */}
      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={() => setScanning(true)}
          className="flex flex-col items-center justify-center gap-2 bg-blue-600/20 border-2 border-blue-500/60 hover:bg-blue-600/30 rounded-xl py-5 transition-all"
        >
          <QrCode size={28} className="text-blue-400" />
          <span className="text-blue-200 font-bold text-sm">Scanner séance</span>
          <span className="text-blue-400/70 text-xs text-center">QR de fin de séance</span>
        </button>
        <button
          onClick={() => setView('teacher_trombi')}
          className="flex flex-col items-center justify-center gap-2 bg-purple-600/20 border-2 border-purple-500/60 hover:bg-purple-600/30 rounded-xl py-5 transition-all"
        >
          <Image size={28} className="text-purple-400" />
          <span className="text-purple-200 font-bold text-sm">Trombinoscope</span>
          <span className="text-purple-400/70 text-xs text-center">Importer Pronote</span>
        </button>
      </div>

      {/* Search */}
      {data.students.length > 4 && (
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-white text-sm outline-none focus:border-slate-500"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Chercher un élève…"
          />
        </div>
      )}

      {/* Student list */}
      {filtered.length === 0 && (
        <div className="text-center py-10">
          <Users size={40} className="text-slate-700 mx-auto mb-3" />
          <p className="text-slate-500 text-sm">Aucun élève pour l'instant.</p>
          <p className="text-slate-600 text-xs mt-1">Scannez une séance ou importez un trombinoscope.</p>
        </div>
      )}

      <div className="space-y-2">
        {filtered.map(student => {
          const sessCount = student.sessions?.length || 0;
          const lastSess = student.sessions?.[0];
          const lastBilan = lastSess?.seance?.bilan;
          return (
            <button
              key={student.id}
              onClick={() => { onSelectStudent(student.id); setView('teacher_student'); }}
              className="w-full flex items-center gap-3 bg-slate-800/80 border border-slate-700/70 hover:border-slate-600 rounded-xl px-4 py-3 text-left transition-all"
            >
              {student.photo ? (
                <img src={student.photo} className="w-11 h-11 rounded-full object-cover shrink-0" alt="" />
              ) : (
                <div className="w-11 h-11 rounded-full bg-slate-700 flex items-center justify-center text-slate-300 font-bold text-base shrink-0">
                  {student.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="text-white font-semibold text-sm truncate">{student.name}</div>
                <div className="text-slate-400 text-xs mt-0.5">
                  {sessCount} séance{sessCount !== 1 ? 's' : ''}
                  {lastSess && ` · ${new Date(lastSess.seance?.workout?.completedAt || lastSess.receivedAt).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}`}
                  {lastBilan?.ressenti && ` · ${RESSENTIS[lastBilan.ressenti]}`}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={e => { e.stopPropagation(); onSelectStudent(student.id); setView('teacher_recovery'); }}
                  className="text-slate-500 hover:text-blue-400 p-1"
                  title="Générer QR de récupération"
                >
                  <QrCode size={16} />
                </button>
                <button
                  onClick={e => { e.stopPropagation(); deleteStudent(student.id); }}
                  className="text-slate-500 hover:text-red-400 p-1"
                  title="Supprimer"
                >
                  <Trash2 size={15} />
                </button>
                <ChevronRight size={16} className="text-slate-600" />
              </div>
            </button>
          );
        })}
      </div>

      <button
        onClick={addStudent}
        className="w-full flex items-center justify-center gap-2 border border-dashed border-slate-600 hover:border-slate-500 rounded-xl py-3 text-slate-400 hover:text-slate-200 text-sm transition-all"
      >
        <Plus size={16} /> Ajouter un élève manuellement
      </button>
    </div>
  );
};
