import { useState, useCallback } from 'react';
import { Plus, QrCode, Users, Image, ChevronRight, Trash2, UserPlus, Search, GraduationCap, CheckCircle, AlertTriangle } from 'lucide-react';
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

// Banner shown as overlay inside the scanner (auto-dismissed)
const ScanBanner = ({ banner }) => {
  if (!banner) return null;
  const isError = banner.type === 'error';
  return (
    <div className={`absolute left-4 right-4 bottom-4 rounded-2xl px-4 py-3 shadow-xl flex items-start gap-3 ${
      isError ? 'bg-red-950/95 border border-red-500/60' : 'bg-emerald-950/95 border border-emerald-500/60'
    }`}>
      {isError
        ? <AlertTriangle size={18} className="text-red-400 shrink-0 mt-0.5" />
        : <CheckCircle size={18} className="text-emerald-400 shrink-0 mt-0.5" />}
      <p className={`text-sm font-semibold ${isError ? 'text-red-200' : 'text-emerald-200'}`}>
        {banner.text}
      </p>
    </div>
  );
};

// Full-screen overlay for assigning an ambiguous scan to a student
const AssignmentOverlay = ({ assignment, students, onAssign, onCreateNew, onDismiss }) => {
  const [newName, setNewName] = useState(assignment.profileName);
  const { profileName, ranked } = assignment;

  return (
    <div className="absolute inset-0 bg-black/85 flex flex-col justify-end">
      <div className="bg-slate-900 rounded-t-2xl p-5 space-y-4 max-h-[80vh] overflow-y-auto">
        <div>
          <div className="text-white font-bold text-base">Séance reçue</div>
          <div className="text-slate-400 text-sm mt-0.5">
            Profil : <span className="text-white font-semibold">{profileName}</span>
          </div>
        </div>

        {ranked.length > 0 && (
          <div className="space-y-2">
            <div className="text-slate-400 text-xs font-semibold uppercase tracking-wide">Correspondances</div>
            {ranked.map(({ student, score }) => (
              <button
                key={student.id}
                onClick={() => onAssign(student.id)}
                className="w-full flex items-center justify-between bg-slate-800 border border-slate-700 hover:border-blue-500/60 active:bg-slate-700 rounded-xl px-4 py-3 text-left"
              >
                <div className="flex items-center gap-3">
                  {student.photo
                    ? <img src={student.photo} className="w-9 h-9 rounded-full object-cover shrink-0" alt="" />
                    : <div className="w-9 h-9 rounded-full bg-slate-700 flex items-center justify-center text-slate-300 font-bold shrink-0">
                        {student.name[0].toUpperCase()}
                      </div>
                  }
                  <span className="text-white text-sm font-semibold">{student.name}</span>
                </div>
                <span className="text-blue-400 text-xs font-bold">{Math.round(score * 100)}%</span>
              </button>
            ))}
          </div>
        )}

        <div className="space-y-2">
          <div className="text-slate-400 text-xs font-semibold uppercase tracking-wide">Créer un nouvel élève</div>
          <input
            className="w-full bg-slate-800 border border-slate-700 focus:border-blue-500/60 rounded-xl px-3 py-2.5 text-white text-sm outline-none"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && newName.trim() && onCreateNew(newName.trim())}
            placeholder="Nom complet"
          />
          <button
            onClick={() => newName.trim() && onCreateNew(newName.trim())}
            disabled={!newName.trim()}
            className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold py-3 rounded-xl text-sm flex items-center justify-center gap-2"
          >
            <UserPlus size={16} /> Créer et attribuer
          </button>
        </div>

        <button
          onClick={onDismiss}
          className="w-full text-slate-500 hover:text-slate-300 text-sm py-2"
        >
          Ignorer ce QR
        </button>
      </div>
    </div>
  );
};

export const TeacherHub = ({ setView, onBack, onSelectStudent }) => {
  const [data, setData] = useState(loadTeacherData);
  const [scanning, setScanning] = useState(false);
  const [scanBanner, setScanBanner] = useState(null);   // { type: 'error'|'success', text }
  const [pendingAssignment, setPendingAssignment] = useState(null); // ambiguous scan waiting for assignment
  const [search, setSearch] = useState('');

  const persist = (next) => {
    setData(next);
    saveTeacherData(next);
  };

  const showBanner = useCallback((type, text, duration = 3000) => {
    setScanBanner({ type, text });
    setTimeout(() => setScanBanner(null), duration);
  }, []);

  const doAssign = useCallback((studentId, decoded, profileName, currentData) => {
    const d = currentData || loadTeacherData();
    const next = {
      ...d,
      students: d.students.map(s => {
        if (s.id !== studentId) return s;
        const alreadyHas = s.sessions.some(sess => sess.seance?.id === decoded.seance?.id);
        if (alreadyHas) return s;
        const aliases = s.aliases || [];
        if (profileName !== s.name && !aliases.includes(profileName)) aliases.push(profileName);
        return {
          ...s,
          aliases,
          sessions: [{
            id: generateId(),
            receivedAt: Date.now(),
            profileName,
            profileId: decoded.profile?.id,
            seance: decoded.seance
          }, ...(s.sessions || [])]
        };
      })
    };
    saveTeacherData(next);
    setData(next);
    return next;
  }, []);

  const handleQRResult = useCallback((qrData) => {
    // Scanner stays open — handle result inline

    if (!isValidMuscuQR(qrData)) {
      showBanner('error', "QR non reconnu. L'élève doit afficher le QR de fin de séance.");
      return;
    }
    if (!qrData.startsWith('MUSCU:1:s:')) {
      showBanner('error', "Fragment de récupération — pas une séance individuelle.");
      return;
    }
    const decoded = decodeSession(qrData);
    if (!decoded) {
      showBanner('error', "Échec de décodage. Réessayez en rapprochant les écrans.");
      return;
    }

    const profileName = decoded.profile?.name || 'Inconnu';
    const currentData = loadTeacherData();
    const best = findBestMatch(profileName, currentData.students);
    const ranked = getRankedMatches(profileName, currentData.students);

    if (best && best.score >= 0.85) {
      // Auto-assign directly
      doAssign(best.student.id, decoded, profileName, currentData);
      showBanner('success', `✓ ${best.student.name} — séance enregistrée`, 2500);
    } else {
      // Need teacher input — show overlay (pauses next scan via RESCAN_COOLDOWN)
      setPendingAssignment({ decoded, profileName, ranked });
    }
  }, [showBanner, doAssign]);

  const handleAssign = (studentId) => {
    if (!pendingAssignment) return;
    doAssign(studentId, pendingAssignment.decoded, pendingAssignment.profileName);
    const student = data.students.find(s => s.id === studentId);
    setPendingAssignment(null);
    showBanner('success', `✓ ${student?.name || 'Élève'} — séance enregistrée`, 2500);
  };

  const handleCreateNew = (name) => {
    if (!pendingAssignment) return;
    const newStudent = {
      id: generateId(),
      name,
      photo: null,
      aliases: [],
      sessions: [{
        id: generateId(),
        receivedAt: Date.now(),
        profileName: pendingAssignment.profileName,
        profileId: pendingAssignment.decoded.profile?.id,
        seance: pendingAssignment.decoded.seance
      }]
    };
    const d = loadTeacherData();
    const next = { ...d, students: [newStudent, ...d.students] };
    saveTeacherData(next);
    setData(next);
    setPendingAssignment(null);
    showBanner('success', `✓ ${name} créé — séance enregistrée`, 2500);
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
    const overlay = (
      <>
        <ScanBanner banner={scanBanner} />
        {pendingAssignment && (
          <AssignmentOverlay
            assignment={pendingAssignment}
            students={data.students}
            onAssign={handleAssign}
            onCreateNew={handleCreateNew}
            onDismiss={() => setPendingAssignment(null)}
          />
        )}
      </>
    );

    return (
      <QRScanner
        onResult={handleQRResult}
        onClose={() => { setScanning(false); setScanBanner(null); setPendingAssignment(null); }}
        hint="Pointez vers le QR de fin de séance de l'élève"
        overlay={overlay}
      />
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

      {/* Main actions */}
      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={() => setScanning(true)}
          className="flex flex-col items-center justify-center gap-2 bg-blue-600/20 border-2 border-blue-500/60 hover:bg-blue-600/30 rounded-xl py-5 transition-all"
        >
          <QrCode size={28} className="text-blue-400" />
          <span className="text-blue-200 font-bold text-sm">Scanner séances</span>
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
