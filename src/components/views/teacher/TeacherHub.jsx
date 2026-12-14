import { useState, useCallback, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Plus, QrCode, Users, Image, ChevronRight, Trash2, Search, GraduationCap, ChevronDown, ChevronLeft, CheckCircle, AlertTriangle, Check, UserCheck, Pencil, Download, Upload, BarChart3 } from 'lucide-react';
import { QRScanner } from './QRScanner';
import { StudentEditForm } from './StudentEditForm';
import { computeRmProgress } from '../../../utils/rmProgress';
import { ClassDashboard } from './ClassDashboard';
import { dataHash, getLastExport, markSaved, downloadBackup, readBackupFile, mergeBackup } from '../../../utils/teacherBackup';
import { buildDemoClass } from '../../../utils/demoClass';
import { decodeSession, isValidMuscuQR } from '../../../utils/qrData';
import { findBestMatch, getRankedMatches } from '../../../utils/fuzzyMatch';
import { isEmbedded, importCarnetClass, presentMuscuIds, sendToCarnet, setCarnetContext, scheduleCarnetSync, onCarnetSync } from '../../../utils/carnetLink';

function loadTeacherData() {
  try {
    const stored = localStorage.getItem('muscu_teacher_data');
    return stored ? JSON.parse(stored) : { students: [] };
  } catch { return { students: [] }; }
}

function saveTeacherData(data) {
  localStorage.setItem('muscu_teacher_data', JSON.stringify(data));
  scheduleCarnetSync(data); // dans le carnet : les séances du jour y sont renvoyées automatiquement
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

const RESSENTIS = ['', '😩', '😕', '😐', '😊', '🤩'];

// ── StudentPicker ────────────────────────────────────────────────────────────
// Scrollable list of all students, best matches at top.
function StudentPicker({ ranked, students, selectedId, onSelect }) {
  const [search, setSearch] = useState('');
  const q = search.toLowerCase();
  const filtered = students.filter(s => !q || s.name.toLowerCase().includes(q) ||
    (s.aliases || []).some(a => a.toLowerCase().includes(q)));

  const topIds = new Set(ranked.filter(r => r.score > 0.4).map(r => r.student.id));
  const top = filtered.filter(s => topIds.has(s.id))
    .sort((a, b) => {
      const sa = ranked.find(r => r.student.id === a.id)?.score ?? 0;
      const sb = ranked.find(r => r.student.id === b.id)?.score ?? 0;
      return sb - sa;
    });
  const rest = filtered.filter(s => !topIds.has(s.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));

  const renderStudent = (student) => {
    const score = ranked.find(r => r.student.id === student.id)?.score;
    const isSelected = selectedId === student.id;
    return (
      <button
        key={student.id}
        onClick={() => onSelect(student.id)}
        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left transition-all ${
          isSelected
            ? 'bg-emerald-900/50 border border-emerald-500/50'
            : 'bg-slate-900/40 border border-slate-700/40 active:bg-slate-800'
        }`}
      >
        {student.photo
          ? <img src={student.photo} className="w-8 h-8 rounded-full object-cover shrink-0" alt="" />
          : <div className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center text-xs font-bold text-slate-300 shrink-0">
              {student.name[0]?.toUpperCase()}
            </div>
        }
        <span className="text-white text-sm flex-1 truncate">{student.name}</span>
        {score > 0.4 && (
          <span className="text-blue-400 text-xs font-bold shrink-0">{Math.round(score * 100)}%</span>
        )}
        {isSelected && <CheckCircle size={15} className="text-emerald-400 shrink-0" />}
      </button>
    );
  };

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
        <input
          className="w-full bg-slate-900/60 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-white text-sm outline-none focus:border-blue-500/60"
          placeholder="Rechercher…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          autoFocus
        />
      </div>
      <div className="max-h-52 overflow-y-auto space-y-1 pr-0.5">
        {top.length > 0 && (
          <>
            <div className="text-slate-500 text-[10px] font-semibold uppercase px-1 pb-0.5">
              Meilleures correspondances
            </div>
            {top.map(renderStudent)}
            {rest.length > 0 && <div className="border-t border-slate-700/60 my-1" />}
          </>
        )}
        {rest.map(renderStudent)}
        {filtered.length === 0 && (
          <p className="text-slate-500 text-sm text-center py-3">Aucun résultat</p>
        )}
      </div>
    </div>
  );
}

// ── RollcallSetup ─────────────────────────────────────────────────────────────
function RollcallSetup({ students, initialIds, onStart, onCancel }) {
  const [selected, setSelected] = useState(() => new Set(initialIds || students.map(s => s.id)));

  const toggle = id => setSelected(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const toggleAll = () =>
    setSelected(prev => prev.size === students.length ? new Set() : new Set(students.map(s => s.id)));

  const today = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="space-y-4 animate-fade-in pb-8">
      <div className="flex items-center gap-2">
        <button onClick={onCancel} className="text-slate-400 hover:text-white">
          <ChevronLeft size={22} />
        </button>
        <div>
          <h2 className="text-xl font-bold text-white">Appel de la séance</h2>
          <p className="text-slate-400 text-sm capitalize">{today}</p>
        </div>
      </div>

      <div className="flex items-center justify-between px-1">
        <span className="text-slate-300 text-sm">
          {selected.size} élève{selected.size !== 1 ? 's' : ''} attendu{selected.size !== 1 ? 's' : ''}
        </span>
        <button onClick={toggleAll} className="text-blue-400 hover:text-blue-300 text-sm">
          {selected.size === students.length ? 'Tout désélectionner' : 'Tout sélectionner'}
        </button>
      </div>

      <div className="space-y-1.5">
        {students.map(s => {
          const on = selected.has(s.id);
          return (
            <button
              key={s.id}
              onClick={() => toggle(s.id)}
              className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl border transition-all ${
                on ? 'bg-blue-900/25 border-blue-500/40' : 'bg-slate-800/30 border-slate-700/30 opacity-50'
              }`}
            >
              {s.photo
                ? <img src={s.photo} className="w-8 h-8 rounded-full object-cover shrink-0" alt="" />
                : <div className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center text-xs font-bold text-slate-300 shrink-0">
                    {s.name[0]?.toUpperCase()}
                  </div>
              }
              <span className="text-white text-sm flex-1 text-left truncate">{s.name}</span>
              <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${
                on ? 'bg-blue-500 border-blue-500' : 'border-slate-600'
              }`}>
                {on && <Check size={11} className="text-white" />}
              </div>
            </button>
          );
        })}
      </div>

      <button
        onClick={() => onStart([...selected])}
        disabled={selected.size === 0}
        className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold py-4 rounded-xl flex items-center justify-center gap-2"
      >
        <QrCode size={18} /> Démarrer le scan ({selected.size})
      </button>
    </div>
  );
}

// ── RollcallReview ────────────────────────────────────────────────────────────
function RollcallReview({ students, initialPresent, onSave, onCancel }) {
  const [present, setPresent] = useState(() => new Set(initialPresent));
  const toggle = id => setPresent(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });
  const scannedIds = new Set(initialPresent);
  const absentCount = students.length - students.filter(s => present.has(s.id)).length;
  const noQrCount = students.filter(s => present.has(s.id) && !scannedIds.has(s.id)).length;
  const today = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="space-y-4 animate-fade-in pb-8">
      <div className="flex items-center gap-2">
        <button onClick={onCancel} className="text-slate-400 hover:text-white"><ChevronLeft size={22} /></button>
        <div>
          <h2 className="text-xl font-bold text-white">Valider l'appel</h2>
          <p className="text-slate-400 text-sm capitalize">{today}</p>
        </div>
      </div>
      <p className="text-slate-300 text-sm px-1">
        <span className="text-emerald-400 font-bold">{students.length - absentCount} présent{students.length - absentCount !== 1 ? 's' : ''}</span>
        {noQrCount > 0 && <span className="text-amber-300"> (dont {noQrCount} sans QR)</span>}
        {' · '}
        <span className={absentCount ? 'text-red-400 font-bold' : 'text-slate-500'}>{absentCount} absent{absentCount !== 1 ? 's' : ''}</span>
        <span className="text-slate-500"> — touchez un élève présent sans QR pour le marquer présent.</span>
      </p>
      <div className="space-y-1.5">
        {students.map(s => {
          const on = present.has(s.id);
          const noQr = on && !scannedIds.has(s.id);
          return (
            <button
              key={s.id}
              onClick={() => toggle(s.id)}
              className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl border transition-all ${
                noQr ? 'bg-amber-900/20 border-amber-500/30'
                  : on ? 'bg-emerald-900/20 border-emerald-500/30' : 'bg-red-950/30 border-red-500/30'
              }`}
            >
              {s.photo
                ? <img src={s.photo} className="w-8 h-8 rounded-full object-cover shrink-0" alt="" />
                : <div className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center text-xs font-bold text-slate-300 shrink-0">{s.name[0]?.toUpperCase()}</div>}
              <span className="text-white text-sm flex-1 text-left truncate">{s.name}</span>
              <span className={`text-xs font-bold ${noQr ? 'text-amber-300' : on ? 'text-emerald-400' : 'text-red-400'}`}>
                {noQr ? 'Présent · sans QR' : on ? 'Présent · QR' : 'Absent'}
              </span>
            </button>
          );
        })}
      </div>
      <button
        onClick={() => onSave(present)}
        className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-4 rounded-xl flex items-center justify-center gap-2"
      >
        <Check size={18} /> Enregistrer l'appel
      </button>
      <button onClick={onCancel} className="w-full text-slate-400 hover:text-slate-200 text-sm py-2">Ne pas enregistrer</button>
    </div>
  );
}

// ── AssignmentView ────────────────────────────────────────────────────────────
// Post-scan: attribute each scanned session to a student.
function AssignmentView({ queue, students, onDone, onRescan, rollcallStudentIds = [] }) {
  // selections[i] = studentId | null
  const [selections, setSelections] = useState(() =>
    queue.map(q => (q.best?.score >= 0.85 ? q.best.student.id : null))
  );
  const [openIdx, setOpenIdx] = useState(() => {
    // Auto-open first item that has no auto-match
    const idx = queue.findIndex((q, i) => !queue[i].best || queue[i].best.score < 0.85);
    return idx >= 0 ? idx : null;
  });

  const confirmed = selections.filter(Boolean).length;

  // Students in rollcall who didn't appear in queue at all → likely absent
  const likelyPresentIds = new Set(
    queue.filter(q => q.best?.score >= 0.6).map(q => q.best.student.id)
  );
  const absents = rollcallStudentIds.length > 0
    ? students.filter(s => rollcallStudentIds.includes(s.id) && !likelyPresentIds.has(s.id))
    : [];

  const select = (idx, studentId) => {
    setSelections(prev => prev.map((s, i) => i === idx ? studentId : s));
    // Auto-advance to next unassigned
    const nextIdx = queue.findIndex((_, i) => i > idx && !selections[i] && selections[i] !== false);
    setOpenIdx(nextIdx >= 0 ? nextIdx : null);
  };

  const doImport = () => {
    let d = loadTeacherData();
    queue.forEach((q, i) => {
      const studentId = selections[i];
      if (!studentId) return;
      d = {
        ...d,
        students: d.students.map(s => {
          if (s.id !== studentId) return s;
          const existing = (s.sessions || []).find(sess => sess.seance?.id === q.decoded.seance?.id);
          if (existing) {
            // Même séance déjà reçue : on met à jour si la nouvelle version est plus complète
            const size = (x) => (x?.rmCalcs?.length || 0) + (x?.workout?.items?.length || 0) + (x?.bilan ? 1 : 0);
            if (size(q.decoded.seance) <= size(existing.seance)) return s;
            return {
              ...s,
              sessions: s.sessions.map(sess => sess === existing
                ? { ...sess, receivedAt: Date.now(), seance: q.decoded.seance }
                : sess)
            };
          }
          const aliases = [...(s.aliases || [])];
          if (q.profileName !== s.name && !aliases.includes(q.profileName)) aliases.push(q.profileName);
          return {
            ...s, aliases,
            sessions: [{
              id: generateId(),
              receivedAt: Date.now(),
              profileName: q.profileName,
              profileId: q.decoded.profile?.id,
              seance: q.decoded.seance
            }, ...(s.sessions || [])]
          };
        })
      };
    });
    saveTeacherData(d);
    onDone(confirmed, selections.filter(Boolean));
  };

  return (
    <div className="space-y-4 animate-fade-in pb-8">
      <div className="flex items-center gap-2">
        <button onClick={() => onDone(0)} className="text-slate-400 hover:text-white">
          <ChevronLeft size={22} />
        </button>
        <div>
          <h2 className="text-xl font-bold text-white">Attribuer les séances</h2>
          <p className="text-slate-400 text-sm">{queue.length} séance{queue.length !== 1 ? 's' : ''} scannée{queue.length !== 1 ? 's' : ''}</p>
        </div>
      </div>

      {absents.length > 0 && (
        <div className="bg-red-950/40 border border-red-500/30 rounded-2xl px-4 py-3">
          <div className="flex items-center gap-2 mb-2">
            <AlertTriangle size={14} className="text-red-400 shrink-0" />
            <span className="text-red-300 font-bold text-sm">
              {absents.length} élève{absents.length !== 1 ? 's' : ''} absent{absents.length !== 1 ? 's' : ''}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {absents.map(s => (
              <div key={s.id} className="flex items-center gap-1.5 bg-red-900/30 rounded-full pl-1 pr-2.5 py-0.5">
                {s.photo
                  ? <img src={s.photo} className="w-5 h-5 rounded-full object-cover" alt="" />
                  : <div className="w-5 h-5 rounded-full bg-red-800/60 flex items-center justify-center text-[9px] font-bold text-red-300">
                      {s.name[0]?.toUpperCase()}
                    </div>
                }
                <span className="text-red-200 text-xs font-medium">{s.name}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {queue.map((q, i) => {
        const selectedStudent = selections[i] ? students.find(s => s.id === selections[i]) : null;
        const isOpen = openIdx === i;
        const autoMatch = q.best?.score >= 0.85;

        return (
          <div key={i} className="bg-slate-800/60 border border-slate-700/60 rounded-2xl overflow-hidden">
            {/* Header row */}
            <div className="px-4 py-3 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="text-slate-400 text-xs">Profil élève</div>
                <div className="text-white font-semibold truncate">{q.profileName}</div>
              </div>
              <button
                onClick={() => setOpenIdx(isOpen ? null : i)}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 shrink-0 border transition-all ${
                  selectedStudent
                    ? 'bg-emerald-900/40 border-emerald-500/40'
                    : 'bg-slate-700/50 border-slate-600'
                }`}
              >
                {selectedStudent ? (
                  <>
                    {selectedStudent.photo
                      ? <img src={selectedStudent.photo} className="w-5 h-5 rounded-full object-cover" alt="" />
                      : <div className="w-5 h-5 rounded-full bg-slate-600 flex items-center justify-center text-[10px] font-bold text-slate-300">
                          {selectedStudent.name[0]}
                        </div>
                    }
                    <span className="text-emerald-300 text-sm font-semibold max-w-[120px] truncate">{selectedStudent.name}</span>
                    {autoMatch && !isOpen && <span className="text-emerald-500 text-[10px]">auto</span>}
                  </>
                ) : (
                  <span className="text-slate-300 text-sm">Choisir…</span>
                )}
                <ChevronDown size={13} className={`text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>
            </div>

            {/* Picker (expanded) */}
            {isOpen && (
              <div className="border-t border-slate-700/60 px-4 py-3 space-y-3">
                <StudentPicker
                  ranked={q.ranked}
                  students={students}
                  selectedId={selections[i]}
                  onSelect={(studentId) => select(i, studentId)}
                />
                {selections[i] && (
                  <button
                    onClick={() => { setSelections(prev => prev.map((s, idx) => idx === i ? null : s)); setOpenIdx(null); }}
                    className="w-full text-slate-500 hover:text-slate-300 text-xs py-1"
                  >
                    Ignorer cette séance
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}

      <div className="flex gap-3">
        <button
          onClick={onRescan}
          className="flex-1 border border-slate-600 hover:border-slate-500 text-slate-300 font-semibold py-3 rounded-xl text-sm"
        >
          Scanner d'autres
        </button>
        <button
          onClick={doImport}
          disabled={confirmed === 0}
          className="flex-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold py-3 px-5 rounded-xl"
        >
          Importer {confirmed} séance{confirmed !== 1 ? 's' : ''}
        </button>
      </div>
    </div>
  );
}

// ── WorkloadAlerts ────────────────────────────────────────────────────────────
// Flags students significantly below class average on key workload metrics.
function WorkloadAlerts({ students, onSelectStudent, setView }) {
  const [collapsed, setCollapsed] = useState(false);
  if (students.length < 3) return null;

  const stats = students.map(s => {
    const sessions = s.sessions || [];
    const sessionCount = sessions.length;
    const rmCount = sessions.reduce((sum, sess) => sum + (sess.seance?.rmCalcs?.length || 0), 0);
    const seriesDone = sessions.reduce((sum, sess) =>
      sum + (sess.seance?.workout?.items || []).reduce((s2, item) => s2 + (item.done || 0), 0), 0);
    return { student: s, sessionCount, rmCount, seriesDone };
  });

  const active = stats.filter(s => s.sessionCount > 0);
  if (active.length < 2) return null;

  const avg = arr => arr.reduce((a, v) => a + v, 0) / arr.length;
  const avgSessions = avg(active.map(s => s.sessionCount));
  const avgRM = avg(active.map(s => s.rmCount));
  const avgSeries = avg(active.map(s => s.seriesDone));

  const THRESHOLD = 0.6;

  const flagged = active
    .map(x => {
      const reasons = [];
      if (avgSessions >= 1.5 && x.sessionCount < avgSessions * THRESHOLD)
        reasons.push({ label: `${x.sessionCount} séance${x.sessionCount !== 1 ? 's' : ''}`, avg: `moy. ${avgSessions.toFixed(1)}` });
      if (avgRM >= 1.5 && x.rmCount < avgRM * THRESHOLD)
        reasons.push({ label: `${x.rmCount} calcul${x.rmCount !== 1 ? 's' : ''} 1RM`, avg: `moy. ${avgRM.toFixed(1)}` });
      if (avgSeries >= 3 && x.seriesDone < avgSeries * THRESHOLD)
        reasons.push({ label: `${x.seriesDone} série${x.seriesDone !== 1 ? 's' : ''}`, avg: `moy. ${avgSeries.toFixed(1)}` });
      return { ...x, reasons };
    })
    .filter(x => x.reasons.length > 0);

  if (!flagged.length) return null;

  return (
    <div className="bg-amber-950/40 border border-amber-500/40 rounded-2xl overflow-hidden">
      <button
        onClick={() => setCollapsed(c => !c)}
        className="w-full flex items-center gap-2 px-4 py-3 text-left"
      >
        <AlertTriangle size={15} className="text-amber-400 shrink-0" />
        <span className="text-amber-300 font-bold text-sm flex-1">
          {flagged.length} élève{flagged.length !== 1 ? 's' : ''} en retard de charge
        </span>
        <span className="text-amber-500/60 text-xs">
          {active.length} élèves actifs
        </span>
        <ChevronDown size={13} className={`text-amber-500 transition-transform ${collapsed ? '-rotate-90' : ''}`} />
      </button>

      {!collapsed && (
        <div className="border-t border-amber-500/20 px-4 pb-3 pt-2 space-y-2">
          {flagged.map(({ student, reasons }) => (
            <button
              key={student.id}
              onClick={() => { onSelectStudent(student.id); setView('teacher_student'); }}
              className="w-full flex items-center gap-2.5 py-1 text-left"
            >
              {student.photo
                ? <img src={student.photo} className="w-8 h-8 rounded-full object-cover shrink-0" alt="" />
                : <div className="w-8 h-8 rounded-full bg-amber-800/50 flex items-center justify-center text-xs font-bold text-amber-300 shrink-0">
                    {student.name[0]?.toUpperCase()}
                  </div>
              }
              <div className="flex-1 min-w-0">
                <div className="text-white text-sm font-semibold truncate">{student.name}</div>
                <div className="flex flex-wrap gap-x-2 gap-y-0">
                  {reasons.map((r, i) => (
                    <span key={i} className="text-amber-400 text-xs">
                      {r.label} <span className="text-amber-600">({r.avg})</span>
                    </span>
                  ))}
                </div>
              </div>
              <ChevronRight size={14} className="text-amber-600 shrink-0" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── TeacherHub ────────────────────────────────────────────────────────────────
export const TeacherHub = ({ setView, onBack, onSelectStudent }) => {
  const [data, setData] = useState(loadTeacherData);
  const [mode, setMode] = useState('hub'); // 'hub' | 'rollcall_setup' | 'scan' | 'assign'
  const [queue, setQueue] = useState([]);
  const [rollcallStudentIds, setRollcallStudentIds] = useState([]); // IDs for appel mode
  const [search, setSearch] = useState('');
  const classes = data.classes || [];
  const hasUnassigned = data.students.some(s => !s.classId || !classes.some(c => c.id === s.classId));
  const storedClass = data.activeClassId || 'all';
  const activeClass = storedClass === 'all' || storedClass === 'none' || classes.some(c => c.id === storedClass)
    ? storedClass : 'all';
  const inClass = (s) => {
    if (activeClass === 'all') return true;
    if (activeClass === 'none') return !s.classId || !classes.some(c => c.id === s.classId);
    return s.classId === activeClass;
  };
  const visibleStudents = data.students.filter(inClass);
  const activeClassObj = classes.find(c => c.id === activeClass);

  // Ouvert dans le Carnet de bord : classe et présents viennent du carnet.
  const [carnet, setCarnet] = useState(null); // {ctx, presentIds} | {error}
  const [carnetMessage, setCarnetMessage] = useState('');
  useEffect(() => {
    if (!isEmbedded()) return;
    const stop = onCarnetSync(status => setCarnetMessage(status.error
      ? `Envoi automatique impossible : ${status.error}`
      : `✓ Carnet à jour automatiquement · ${status.count} élève${status.count > 1 ? 's' : ''} · ${new Date(status.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`));
    window.Carnet.context().then(ctx => {
      setCarnetContext(ctx);
      const next = importCarnetClass(loadTeacherData(), ctx);
      saveTeacherData(next);
      setData(next);
      setCarnet({ ctx, presentIds: presentMuscuIds(next, ctx) });
    }).catch(error => setCarnet({ error: error.message }));
    return stop;
  }, []);
  const sendCarnet = async () => {
    try {
      const count = await sendToCarnet(loadTeacherData(), carnet.ctx);
      setCarnetMessage(`Séances de ${count} élève${count > 1 ? 's' : ''} enregistrées dans le carnet.`);
    } catch (error) { setCarnetMessage(error.message); }
  };

  const [editingStudent, setEditingStudent] = useState(null);
  const [reviewPresent, setReviewPresent] = useState([]);
  const [pendingBackup, setPendingBackup] = useState(null);
  const [importError, setImportError] = useState(null);
  const [lastExport, setLastExport] = useState(getLastExport);
  const importRef = useRef(null);
  const dirty = data.students.length > 0 && dataHash(data) !== lastExport.hash;

  const exportAll = () => {
    downloadBackup(data);
    setLastExport(getLastExport());
  };
  const onBackupFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      setImportError(null);
      setPendingBackup(await readBackupFile(f));
    } catch {
      setImportError("Ce fichier n'est pas une sauvegarde MuscuTracker valide.");
    }
  };
  const applyBackup = (mode) => {
    if (mode === 'replace') {
      const next = { ...data, classes: pendingBackup.classes, students: pendingBackup.students, rollcalls: pendingBackup.rollcalls || [], activeClassId: 'all' };
      persist(next);
      markSaved(next);
      setLastExport(getLastExport());
    } else {
      persist({ ...mergeBackup(data, pendingBackup), activeClassId: 'all' });
    }
    setPendingBackup(null);
  };
  const persist = (next) => { setData(next); saveTeacherData(next); };
  const selectClass = (id) => persist({ ...data, activeClassId: id });
  const createClass = () => {
    const name = prompt('Nom de la classe (ex. 6e B) :');
    if (!name?.trim()) return;
    const cls = { id: generateId(), name: name.trim() };
    persist({ ...data, classes: [...classes, cls], activeClassId: cls.id });
  };
  const addDemoClass = () => {
    const { cls, students, rollcalls } = buildDemoClass();
    persist({ ...data, classes: [...classes, cls], students: [...students, ...data.students], rollcalls: [...(data.rollcalls || []), ...rollcalls], activeClassId: cls.id });
  };
  const renameClass = () => {
    const name = prompt('Nouveau nom de la classe :', activeClassObj.name);
    if (!name?.trim()) return;
    persist({ ...data, classes: classes.map(c => c.id === activeClass ? { ...c, name: name.trim() } : c) });
  };
  const deleteClass = () => {
    if (!confirm(`Supprimer la classe « ${activeClassObj.name} » ? Ses élèves sont conservés (sans classe).`)) return;
    persist({
      ...data,
      classes: classes.filter(c => c.id !== activeClass),
      students: data.students.map(s => s.classId === activeClass ? { ...s, classId: null } : s),
      activeClassId: 'all',
    });
  };

  const handleQRResult = useCallback((qrData) => {
    if (!isValidMuscuQR(qrData) || !qrData.startsWith('MUSCU:1:s:')) return;
    const decoded = decodeSession(qrData);
    if (!decoded) return;
    const profileName = decoded.profile?.name || 'Inconnu';
    setQueue(prev => {
      if (prev.some(q => q.decoded?.seance?.id === decoded.seance?.id)) return prev;
      const students = loadTeacherData().students;
      const best = findBestMatch(profileName, students);
      const ranked = getRankedMatches(profileName, students);
      return [...prev, { decoded, profileName, best, ranked }];
    });
  }, []);

  const closeScan = () => {
    if (queue.length > 0) setMode('assign');
    else if (rollcallStudentIds.length > 0) { setReviewPresent([]); setMode('rollcall_review'); }
    else setMode('hub');
  };

  const handleAssignDone = (count, presentIds) => {
    setData(loadTeacherData());
    setQueue([]);
    if (rollcallStudentIds.length > 0 && presentIds) {
      setReviewPresent(presentIds);
      setMode('rollcall_review');
      return;
    }
    setRollcallStudentIds([]);
    setMode('hub');
  };

  const saveRollcall = (presentSet) => {
    const fresh = loadTeacherData();
    const present = rollcallStudentIds.filter(id => presentSet.has(id));
    const absent = rollcallStudentIds.filter(id => !presentSet.has(id));
    const noQr = present.filter(id => !reviewPresent.includes(id));
    const next = {
      ...fresh,
      rollcalls: [
        ...(fresh.rollcalls || []),
        { id: generateId(), date: Date.now(), classId: classes.some(c => c.id === activeClass) ? activeClass : null, present, absent, noQr },
      ],
    };
    saveTeacherData(next);
    setData(next);
    setRollcallStudentIds([]);
    setReviewPresent([]);
    setMode('hub');
  };

  const addStudent = () => {
    const name = prompt("Nom de l'élève :");
    if (!name?.trim()) return;
    const newStudent = {
      id: generateId(), name: name.trim(), photo: null, aliases: [], sessions: [],
      classId: classes.some(c => c.id === activeClass) ? activeClass : null,
    };
    const next = { ...data, students: [newStudent, ...data.students] };
    setData(next);
    saveTeacherData(next);
  };

  const deleteStudent = (id) => {
    if (!confirm("Supprimer cet élève et toutes ses séances collectées ?")) return;
    const next = { ...data, students: data.students.filter(s => s.id !== id) };
    setData(next);
    saveTeacherData(next);
  };

  // ── Rollcall setup mode ────────────────────────────────────────────────────
  if (mode === 'rollcall_setup') {
    return (
      <RollcallSetup
        students={visibleStudents}
        initialIds={carnet?.presentIds}
        onStart={ids => { setRollcallStudentIds(ids); setQueue([]); setMode('scan'); }}
        onCancel={() => setMode('hub')}
      />
    );
  }

  // ── Scan mode ──────────────────────────────────────────────────────────────
  if (mode === 'scan') {
    let overlay;

    if (rollcallStudentIds.length > 0) {
      // Appel mode: show present/missing in real time
      const likelyPresentIds = new Set(
        queue.filter(q => q.best?.score >= 0.6).map(q => q.best.student.id)
      );
      const rollcallList = data.students.filter(s => rollcallStudentIds.includes(s.id));
      const present = rollcallList.filter(s => likelyPresentIds.has(s.id));
      const missing = rollcallList.filter(s => !likelyPresentIds.has(s.id));
      const allDone = missing.length === 0 && rollcallList.length > 0;

      overlay = (
        <>
          <div className="absolute top-4 left-4 right-4 flex items-center justify-between">
            <div className={`backdrop-blur-sm rounded-2xl px-4 py-2 ${
              allDone ? 'bg-emerald-800/80' : 'bg-black/70'
            }`}>
              {allDone
                ? <span className="text-emerald-300 font-bold text-sm">✓ Tous présents !</span>
                : <span className="text-white font-bold text-sm">
                    <span className="text-emerald-400">{present.length}</span>
                    <span className="text-slate-400"> / {rollcallList.length} scannés</span>
                  </span>
              }
            </div>
            <button
              onClick={closeScan}
              className="bg-blue-600 hover:bg-blue-500 text-white font-bold px-5 py-2 rounded-2xl text-sm pointer-events-auto"
            >
              Terminer
            </button>
          </div>

          {missing.length > 0 && (
            <div className="absolute bottom-4 left-4 right-4 bg-black/75 backdrop-blur-sm rounded-2xl p-3">
              <div className="text-slate-400 text-[10px] font-semibold uppercase mb-2">
                Manquants — {missing.length}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {missing.map(s => (
                  <div key={s.id} className="flex items-center gap-1 bg-slate-700/70 rounded-full px-2 py-0.5">
                    {s.photo
                      ? <img src={s.photo} className="w-4 h-4 rounded-full object-cover" alt="" />
                      : <div className="w-4 h-4 rounded-full bg-slate-600 flex items-center justify-center text-[8px] font-bold text-slate-300">
                          {s.name[0]}
                        </div>
                    }
                    <span className="text-white text-xs">{s.name.split(' ')[0]}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      );
    } else {
      // Normal scan mode overlay
      overlay = (
        <div className="absolute top-4 left-4 right-4 flex items-center justify-between pointer-events-none">
          <div className="bg-black/70 backdrop-blur-sm rounded-2xl px-4 py-2 pointer-events-none">
            {queue.length === 0
              ? <span className="text-slate-300 text-sm">En attente de QR…</span>
              : <span className="text-emerald-300 font-bold text-sm">
                  {queue.length} séance{queue.length !== 1 ? 's' : ''} scannée{queue.length !== 1 ? 's' : ''}
                </span>
            }
          </div>
          <button
            onClick={closeScan}
            className="bg-blue-600 hover:bg-blue-500 text-white font-bold px-5 py-2 rounded-2xl text-sm pointer-events-auto"
          >
            Terminer
          </button>
        </div>
      );
    }

    return (
      <QRScanner
        onResult={handleQRResult}
        onClose={closeScan}
        hint={rollcallStudentIds.length > 0 ? 'Chaque élève présente son QR de fin de séance' : 'QR de fin de séance élève'}
        overlay={overlay}
      />
    );
  }

  // ── Rollcall review ────────────────────────────────────────────────────────
  if (mode === 'rollcall_review') {
    return (
      <RollcallReview
        students={data.students.filter(s => rollcallStudentIds.includes(s.id))}
        initialPresent={reviewPresent}
        onSave={saveRollcall}
        onCancel={() => { setRollcallStudentIds([]); setReviewPresent([]); setMode('hub'); }}
      />
    );
  }

  if (mode === 'dashboard') {
    return (
      <ClassDashboard
        title={activeClassObj ? activeClassObj.name : activeClass === 'none' ? 'Sans classe' : 'Toutes les classes'}
        students={visibleStudents}
        rollcalls={(data.rollcalls || []).filter(r => activeClass === 'all' || (activeClass === 'none' ? !r.classId : r.classId === activeClass))}
        onBack={() => setMode('hub')}
        onSelectStudent={onSelectStudent}
        setView={setView}
      />
    );
  }

  // ── Assign mode ────────────────────────────────────────────────────────────
  if (mode === 'assign') {
    return (
      <AssignmentView
        queue={queue}
        students={data.students}
        onDone={handleAssignDone}
        onRescan={() => setMode('scan')}
        rollcallStudentIds={rollcallStudentIds}
      />
    );
  }

  // ── Hub mode ───────────────────────────────────────────────────────────────
  const filtered = visibleStudents.filter(s =>
    s.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-4 animate-fade-in pb-8">

      {/* Header card */}
      <div className="relative overflow-hidden rounded-xl2 p-4" style={{ background: 'linear-gradient(135deg, rgba(109,40,217,0.22) 0%, rgba(30,27,75,0.35) 100%)', border: '1px solid rgba(139,92,246,0.2)' }}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 mb-1.5">
              <GraduationCap size={14} className="text-purple-400" />
              <span className="text-purple-300/70 text-[11px] font-bold uppercase tracking-wider">Espace enseignant</span>
            </div>
            <h2 className="text-2xl font-black text-white">Vue d'ensemble</h2>
          </div>
          <button
            onClick={() => (onBack ? onBack() : setView('menu'))}
            className="text-slate-400 hover:text-white bg-slate-800/60 border border-slate-700/50 hover:border-slate-600 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors shrink-0"
          >
            Quitter
          </button>
        </div>
        {data.students.length > 0 && (
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-white">{visibleStudents.length}</span>
            <span className="text-slate-400 text-sm">élève{visibleStudents.length !== 1 ? 's' : ''}
              {activeClassObj ? ` en ${activeClassObj.name}` : ' enregistré' + (visibleStudents.length !== 1 ? 's' : '')}</span>
          </div>
        )}
      </div>

      {dirty && (
        <div className="flex items-center gap-3 rounded-xl2 px-4 py-3 bg-amber-900/20 border border-amber-500/30">
          <Download size={18} className="text-amber-400 shrink-0" />
          <div className="flex-1 text-xs text-amber-100/90">
            {lastExport.hash
              ? 'Des modifications n\'ont pas été sauvegardées.'
              : 'Vos classes n\'ont jamais été sauvegardées.'}
          </div>
          <button onClick={exportAll} className="shrink-0 bg-amber-500 hover:bg-amber-400 text-slate-900 font-bold text-xs px-3 py-1.5 rounded-full">
            Exporter
          </button>
        </div>
      )}

      {/* Classes */}
      <div className="space-y-2">
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          {[
            { id: 'all', name: 'Toutes' },
            ...classes,
            ...(classes.length > 0 && hasUnassigned ? [{ id: 'none', name: 'Sans classe' }] : []),
          ].map(c => (
            <button
              key={c.id}
              onClick={() => selectClass(c.id)}
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                activeClass === c.id
                  ? 'bg-purple-600 border-purple-500 text-white'
                  : 'bg-slate-800/60 border-slate-700/60 text-slate-300 hover:border-slate-500'
              }`}
            >
              {c.name}
            </button>
          ))}
          <button
            onClick={createClass}
            className="shrink-0 flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-bold border border-dashed border-slate-600 text-slate-400 hover:text-white hover:border-slate-400"
          >
            <Plus size={12} /> Classe
          </button>
        </div>
        {!classes.some(c => c.name === 'Classe exemple') && (
          <button onClick={addDemoClass} className="text-xs text-purple-300/80 hover:text-purple-200 underline underline-offset-2">
            Ajouter une classe d'exemple (6 élèves, 5 séances chacun)
          </button>
        )}
        {activeClassObj && (
          <div className="flex gap-3 text-xs">
            <button onClick={renameClass} className="flex items-center gap-1 text-slate-400 hover:text-white">
              <Pencil size={11} /> Renommer la classe
            </button>
            <button onClick={deleteClass} className="flex items-center gap-1 text-red-400/70 hover:text-red-400">
              <Trash2 size={11} /> Supprimer la classe
            </button>
          </div>
        )}
      </div>

      {carnet && (
        <div className="rounded-xl2 p-3 text-sm space-y-2" style={{ background: 'rgba(30,64,175,0.2)', border: '1px solid rgba(96,165,250,0.35)' }}>
          {carnet.error ? <div className="text-red-300">Carnet : {carnet.error}</div> : (<>
            <div className="text-blue-100">
              Carnet de bord · <strong>{carnet.ctx.class.name}</strong> · {new Date(carnet.ctx.date + 'T12:00:00').toLocaleDateString('fr-FR')} ·{' '}
              {carnet.ctx.students.filter(s => s.present).length} présent{carnet.ctx.students.filter(s => s.present).length > 1 ? 's' : ''}
            </div>
            <button onClick={sendCarnet} className="px-3 py-2 rounded-lg bg-blue-600 text-white font-bold text-sm">Renvoyer maintenant</button>
            <div className="text-blue-200/80 text-xs">Les séances scannées partent dans le carnet automatiquement.</div>
            {carnetMessage && <div role="status" className="text-blue-200">{carnetMessage}</div>}
          </>)}
        </div>
      )}

      {/* Actions */}
      {visibleStudents.length > 0 && (
        <button
          onClick={() => setMode('rollcall_setup')}
          className="w-full flex items-center gap-3 rounded-xl2 px-4 py-4 text-left transition-all active:scale-[0.99]"
          style={{ background: 'linear-gradient(135deg, rgba(5,150,105,0.28) 0%, rgba(16,185,129,0.1) 100%)', border: '1px solid rgba(52,211,153,0.3)' }}
        >
          <div className="w-12 h-12 rounded-xl bg-emerald-500/20 flex items-center justify-center shrink-0">
            <UserCheck size={22} className="text-emerald-400" />
          </div>
          <div className="flex-1">
            <div className="text-emerald-100 font-bold">Faire l'appel &amp; scanner les séances</div>
            <div className="text-emerald-400/70 text-xs">Scan des QR de fin de séance · présents / absents</div>
          </div>
          <ChevronRight size={16} className="text-emerald-700 shrink-0" />
        </button>
      )}

      <button
        onClick={() => setView('teacher_trombi')}
        className="w-full flex items-center gap-3 rounded-xl2 px-4 py-3.5 text-left transition-all active:scale-[0.99]"
        style={{ background: 'linear-gradient(145deg, rgba(109,40,217,0.25) 0%, rgba(124,58,237,0.1) 100%)', border: '1px solid rgba(139,92,246,0.25)' }}
      >
        <div className="w-10 h-10 rounded-xl bg-purple-500/20 flex items-center justify-center shrink-0">
          <Image size={19} className="text-purple-400" />
        </div>
        <div className="flex-1">
          <div className="text-purple-100 font-bold text-sm">Trombinoscope</div>
          <div className="text-purple-400/60 text-xs">Importer un PDF ou une image Pronote</div>
        </div>
        <ChevronRight size={16} className="text-purple-700 shrink-0" />
      </button>

      {visibleStudents.length > 0 && (
        <button
          onClick={() => setMode('dashboard')}
          className="w-full flex items-center gap-3 rounded-xl2 px-4 py-3.5 text-left transition-all active:scale-[0.99]"
          style={{ background: 'linear-gradient(135deg, rgba(109,40,217,0.2) 0%, rgba(139,92,246,0.08) 100%)', border: '1px solid rgba(139,92,246,0.25)' }}
        >
          <div className="w-10 h-10 rounded-xl bg-purple-500/20 flex items-center justify-center shrink-0">
            <BarChart3 size={19} className="text-purple-300" />
          </div>
          <div className="flex-1">
            <div className="text-purple-100 font-bold text-sm">Tableau de classe</div>
            <div className="text-purple-400/60 text-xs">Séances, présence, ressenti · élèves à relancer</div>
          </div>
          <ChevronRight size={16} className="text-purple-700 shrink-0" />
        </button>
      )}

      <WorkloadAlerts students={visibleStudents} onSelectStudent={onSelectStudent} setView={setView} />

      {visibleStudents.length > 4 && (
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            className="w-full bg-slate-800/60 border border-slate-700/60 rounded-xl2 pl-9 pr-3 py-2.5 text-white text-sm outline-none focus:border-purple-500/40 transition-colors"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Chercher un élève…"
          />
        </div>
      )}

      {visibleStudents.length === 0 && (
        <div className="text-center py-12">
          <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4" style={{ background: 'linear-gradient(135deg, #1e1b4b, #2e1065)' }}>
            <Users size={26} className="text-purple-500" />
          </div>
          <p className="text-slate-400 font-semibold text-sm">
            {activeClassObj ? `Aucun élève en ${activeClassObj.name}` : "Aucun élève pour l'instant"}
          </p>
          <p className="text-slate-600 text-xs mt-1">Importez un trombinoscope ou ajoutez un élève.</p>
        </div>
      )}

      {filtered.length === 0 && visibleStudents.length > 0 && (
        <p className="text-center text-slate-500 text-sm py-4">Aucun résultat pour cette recherche.</p>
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
              className="w-full flex items-center gap-3 bg-slate-800/60 border border-slate-700/50 hover:border-slate-600 hover:bg-slate-800/80 rounded-xl2 px-4 py-3 text-left transition-all active:scale-[0.99]"
            >
              {student.photo
                ? <img src={student.photo} className="w-11 h-11 rounded-full object-cover shrink-0" alt="" />
                : <div className="w-11 h-11 rounded-full flex items-center justify-center text-white font-black text-sm shrink-0" style={{ background: 'linear-gradient(135deg, #6d28d9, #8b5cf6)' }}>
                    {student.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
                  </div>
              }
              <div className="flex-1 min-w-0">
                <div className="text-white font-semibold text-sm truncate">{student.name}</div>
                <div className="text-slate-400 text-xs mt-0.5">
                  {sessCount} séance{sessCount !== 1 ? 's' : ''}
                  {(() => { const rm = computeRmProgress(student); return ` · RM ${rm.done}/${rm.total}`; })()}
                  {lastSess && ` · ${new Date(lastSess.seance?.workout?.completedAt || lastSess.receivedAt).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}`}
                  {lastBilan?.ressenti && ` · ${RESSENTIS[lastBilan.ressenti]}`}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={e => { e.stopPropagation(); setEditingStudent(student); }}
                  className="text-slate-500 hover:text-purple-300 p-1.5 rounded-lg hover:bg-purple-900/20 transition-colors"
                  title="Modifier l'élève"
                  aria-label="Modifier l'élève"
                >
                  <Pencil size={15} />
                </button>
                <button
                  onClick={e => { e.stopPropagation(); onSelectStudent(student.id); setView('teacher_recovery'); }}
                  className="text-slate-500 hover:text-blue-400 p-1.5 rounded-lg hover:bg-blue-900/20 transition-colors"
                  title="Générer QR de récupération"
                >
                  <QrCode size={15} />
                </button>
                <button
                  onClick={e => { e.stopPropagation(); deleteStudent(student.id); }}
                  className="text-slate-500 hover:text-red-400 p-1.5 rounded-lg hover:bg-red-900/20 transition-colors"
                >
                  <Trash2 size={15} />
                </button>
                <ChevronRight size={15} className="text-slate-600 ml-0.5" />
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex gap-2">
        <button
          onClick={exportAll}
          disabled={data.students.length === 0}
          className="flex-1 flex items-center justify-center gap-2 bg-slate-800/60 border border-slate-700/60 hover:border-slate-500 disabled:opacity-40 rounded-xl2 py-3 text-slate-200 text-sm font-semibold"
        >
          <Download size={15} /> Exporter mes classes
        </button>
        <button
          onClick={() => importRef.current?.click()}
          className="flex-1 flex items-center justify-center gap-2 bg-slate-800/60 border border-slate-700/60 hover:border-slate-500 rounded-xl2 py-3 text-slate-200 text-sm font-semibold"
        >
          <Upload size={15} /> Importer
        </button>
        <input ref={importRef} type="file" accept=".json,application/json" className="hidden" onChange={onBackupFile} />
      </div>
      {lastExport.date && (
        <p className="text-center text-slate-600 text-[11px]">
          Dernière sauvegarde : {new Date(Number(lastExport.date)).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
        </p>
      )}
      {importError && <p className="text-red-400 text-xs text-center">{importError}</p>}

      {pendingBackup && createPortal(
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setPendingBackup(null)}>
          <div className="w-full max-w-md bg-slate-800 border border-slate-700 rounded-xl2 p-5 space-y-3" onClick={e => e.stopPropagation()}>
            <h3 className="text-white font-bold">Importer une sauvegarde</h3>
            <p className="text-slate-300 text-sm">
              {pendingBackup.classes.length} classe{pendingBackup.classes.length !== 1 ? 's' : ''} et {pendingBackup.students.length} élève{pendingBackup.students.length !== 1 ? 's' : ''} dans ce fichier.
            </p>
            <button onClick={() => applyBackup('merge')} className="w-full bg-purple-600 hover:bg-purple-500 text-white font-bold py-3 rounded-lg text-sm">
              Fusionner avec mes données actuelles
            </button>
            <button onClick={() => applyBackup('replace')} className="w-full bg-red-600/80 hover:bg-red-500 text-white font-bold py-3 rounded-lg text-sm">
              Tout remplacer par la sauvegarde
            </button>
            <button onClick={() => setPendingBackup(null)} className="w-full text-slate-400 hover:text-slate-200 text-sm py-2">
              Annuler
            </button>
          </div>
        </div>,
        document.body
      )}

      {editingStudent && createPortal(
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setEditingStudent(null)}
        >
          <div className="w-full max-w-md" onClick={e => e.stopPropagation()}>
            <StudentEditForm
              student={editingStudent}
              classes={classes}
              onCancel={() => setEditingStudent(null)}
              onSave={changes => {
                persist({
                  ...data,
                  students: data.students.map(s => s.id === editingStudent.id ? { ...s, ...changes } : s),
                });
                setEditingStudent(null);
              }}
            />
          </div>
        </div>,
        document.body
      )}

      <button
        onClick={addStudent}
        className="w-full flex items-center justify-center gap-2 border border-dashed border-slate-700 hover:border-slate-500 hover:bg-slate-800/30 rounded-xl2 py-3 text-slate-500 hover:text-slate-300 text-sm transition-all"
      >
        <Plus size={16} /> Ajouter un élève manuellement
      </button>
    </div>
  );
};
