import { useState, useRef } from 'react';
import { ChevronLeft, Pencil, Camera, Check, X, QrCode, BarChart2, Calendar, Zap, TrendingUp, ChevronDown, ChevronUp } from 'lucide-react';
import { computeStudentStats, formatDate, getGoalLabel } from '../../../utils/teacherStats';

function loadTeacherData() {
  try {
    const stored = localStorage.getItem('muscu_teacher_data');
    return stored ? JSON.parse(stored) : { students: [] };
  } catch { return { students: [] }; }
}

function saveTeacherData(data) {
  localStorage.setItem('muscu_teacher_data', JSON.stringify(data));
}

function resizePhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = reject;
      img.onload = () => {
        const size = Math.min(img.naturalWidth, img.naturalHeight);
        const out = document.createElement('canvas');
        out.width = 160; out.height = 160;
        out.getContext('2d').drawImage(
          img, (img.naturalWidth - size) / 2, (img.naturalHeight - size) / 2, size, size, 0, 0, 160, 160
        );
        resolve(out.toDataURL('image/jpeg', 0.8));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

const RESSENTIS = ['', '😩', '😕', '😐', '😊', '🤩'];
const FATIGUE_LABELS = ['', 'Aucune', 'Légère', 'Modérée', 'Forte', 'Épuisé(e)'];

const StatCard = ({ label, value, sub, color = 'text-blue-400' }) => (
  <div className="bg-slate-800/60 border border-slate-700/50 rounded-xl2 p-3.5">
    <div className="text-slate-400 text-[11px] font-semibold uppercase tracking-wide mb-1">{label}</div>
    <div className={`text-2xl font-black ${color}`}>{value ?? '—'}</div>
    {sub && <div className="text-slate-500 text-[11px] mt-0.5">{sub}</div>}
  </div>
);

const SessionRow = ({ session }) => {
  const [open, setOpen] = useState(false);
  const seance = session.seance;
  const date = seance?.workout?.completedAt || seance?.createdAt || session.receivedAt;
  const items = seance?.workout?.items || [];
  const bilan = seance?.bilan;
  const goal = seance?.workout?.settings?.goal;

  return (
    <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-slate-800/80 transition-all"
      >
        <div>
          <div className="text-white text-sm font-semibold">
            {new Date(date).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' })}
          </div>
          <div className="text-slate-400 text-xs mt-0.5">
            {items.length} exercice{items.length !== 1 ? 's' : ''}
            {goal && ` · ${getGoalLabel(goal)}`}
            {bilan?.ressenti && ` · ${RESSENTIS[bilan.ressenti]}`}
            {bilan?.fatigue && ` · ${FATIGUE_LABELS[bilan.fatigue]}`}
          </div>
        </div>
        {open ? <ChevronUp size={16} className="text-slate-500" /> : <ChevronDown size={16} className="text-slate-500" />}
      </button>

      {open && (
        <div className="border-t border-slate-700/60 px-4 py-3 space-y-3">
          {/* Exercises */}
          <div className="space-y-2">
            {items.map((item, i) => {
              const doneCount = typeof item.done === 'number' ? item.done : (item.seriesPlan || []).filter(s => s.done).length;
              const maxWeight = item.weight;
              return (
                <div key={i} className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-white text-xs font-semibold">{item.exercise}</div>
                    <div className="text-slate-500 text-[11px]">{item.muscle}</div>
                    {item.machineSettings && (
                      <div className="text-amber-400/80 text-[10px] mt-0.5">{item.machineSettings}</div>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-slate-200 text-xs">{doneCount}/{item.sets} séries</div>
                    {maxWeight > 0 && <div className="text-slate-400 text-[11px]">{maxWeight} kg</div>}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bilan */}
          {bilan && (
            <div className="bg-slate-900/60 border border-slate-700/40 rounded-lg px-3 py-2 space-y-1 text-xs">
              <div className="text-slate-400 font-bold uppercase tracking-wide text-[10px] mb-1">Bilan</div>
              {bilan.ressenti && <div className="text-slate-300">{RESSENTIS[bilan.ressenti]} {['', 'Très difficile', 'Difficile', 'Correct', 'Bien', 'Excellent'][bilan.ressenti]}</div>}
              {bilan.fatigue && <div className="text-slate-400">Fatigue : {FATIGUE_LABELS[bilan.fatigue]}</div>}
              {bilan.positif && <div className="text-emerald-400/80">+ {bilan.positif}</div>}
              {bilan.ameliorer && <div className="text-amber-400/80">↗ {bilan.ameliorer}</div>}
              {bilan.objectif && <div className="text-blue-400/80">→ {bilan.objectif}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const ProgressChart = ({ exercise, points }) => {
  const max = Math.max(...points.map(p => p.weight));
  const min = Math.min(...points.map(p => p.weight));
  const range = max - min || 1;

  return (
    <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-3">
      <div className="text-white text-xs font-bold mb-2">{exercise}</div>
      <div className="flex items-end gap-1 h-16">
        {points.map((pt, i) => {
          const h = Math.round(((pt.weight - min) / range) * 44 + 8);
          return (
            <div key={i} className="flex-1 flex flex-col items-center gap-0.5" title={`${pt.weight} kg`}>
              <div className="text-[9px] text-slate-400">{pt.weight}</div>
              <div
                className="w-full bg-blue-500/80 rounded-t"
                style={{ height: h }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex justify-between text-[9px] text-slate-600 mt-1">
        <span>{formatDate(points[0].date)}</span>
        <span>{formatDate(points[points.length - 1].date)}</span>
      </div>
    </div>
  );
};

export const TeacherStudentDetail = ({ studentId, setView, onSelectStudentForRecovery }) => {
  const data = loadTeacherData();
  const student = data.students.find(s => s.id === studentId);
  const [tab, setTab] = useState('sessions');
  const [, setTick] = useState(0);
  const [editing, setEditing] = useState(false);
  const [nameVal, setNameVal] = useState('');
  const [photoVal, setPhotoVal] = useState(null);
  const [classVal, setClassVal] = useState('');
  const photoRef = useRef(null);

  const startEditing = () => {
    setNameVal(student.name);
    setPhotoVal(student.photo || null);
    setClassVal(student.classId || '');
    setEditing(true);
  };

  const saveEdit = () => {
    const name = nameVal.trim();
    if (!name) return;
    const fresh = loadTeacherData();
    saveTeacherData({
      ...fresh,
      students: fresh.students.map(s => s.id === studentId ? { ...s, name, photo: photoVal, classId: classVal || null } : s),
    });
    setEditing(false);
    setTick(t => t + 1);
  };

  const pickPhoto = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try { setPhotoVal(await resizePhoto(f)); } catch { /* ignore unreadable image */ }
  };

  if (!student) {
    return (
      <div className="text-center py-10">
        <p className="text-slate-400">Élève introuvable.</p>
        <button onClick={() => setView('teacher_hub')} className="mt-3 text-blue-400 text-sm">Retour</button>
      </div>
    );
  }

  const stats = computeStudentStats(student);

  return (
    <div className="space-y-5 animate-fade-in pb-8">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button onClick={() => setView('teacher_hub')} className="text-slate-400 hover:text-white">
          <ChevronLeft size={22} />
        </button>
        <div className="flex items-center gap-3 flex-1 min-w-0">
          {student.photo ? (
            <img src={student.photo} className="w-14 h-14 rounded-2xl object-cover shrink-0" alt="" />
          ) : (
            <div className="w-14 h-14 rounded-2xl flex items-center justify-center text-white font-black text-xl shrink-0" style={{ background: 'linear-gradient(135deg, #6d28d9, #8b5cf6)' }}>
              {student.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-white truncate">{student.name}</h2>
            {student.aliases?.length > 0 && (
              <div className="text-slate-500 text-xs truncate">({student.aliases.join(', ')})</div>
            )}
          </div>
        </div>
        <button
          onClick={startEditing}
          aria-label="Modifier l'élève"
          className="shrink-0 p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700/50"
        >
          <Pencil size={16} />
        </button>
        <button
          onClick={() => { onSelectStudentForRecovery(student.id); setView('teacher_recovery'); }}
          className="shrink-0 flex items-center gap-1.5 bg-blue-600/20 border border-blue-500/40 hover:bg-blue-600/30 rounded-full px-3 py-1.5 text-blue-300 text-xs font-bold"
        >
          <QrCode size={14} /> Récupération
        </button>
      </div>

      {editing && (
        <div className="bg-slate-800/70 border border-purple-500/30 rounded-xl2 p-4 space-y-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => photoRef.current?.click()}
              className="relative w-16 h-16 rounded-2xl overflow-hidden shrink-0 bg-slate-700 flex items-center justify-center"
            >
              {photoVal
                ? <img src={photoVal} className="w-full h-full object-cover" alt="" />
                : <Camera size={22} className="text-slate-400" />}
              <span className="absolute bottom-0 inset-x-0 bg-black/50 text-[9px] text-white py-0.5">Changer</span>
            </button>
            <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={pickPhoto} />
            <input
              value={nameVal}
              onChange={e => setNameVal(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && saveEdit()}
              placeholder="Nom de l'élève"
              className="flex-1 min-w-0 bg-slate-900 border border-slate-600 focus:border-purple-500/50 rounded-lg text-white px-3 py-2 outline-none"
            />
          </div>
          {(data.classes || []).length > 0 && (
            <select
              value={classVal}
              onChange={e => setClassVal(e.target.value)}
              className="w-full bg-slate-900 border border-slate-600 rounded-lg text-white text-sm px-3 py-2 outline-none"
            >
              <option value="">Sans classe</option>
              {data.classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          {photoVal && (
            <button onClick={() => setPhotoVal(null)} className="text-xs text-red-400/80 hover:text-red-400">
              Retirer la photo
            </button>
          )}
          <div className="flex gap-2">
            <button onClick={() => setEditing(false)} className="flex-1 flex items-center justify-center gap-1.5 bg-slate-700 text-slate-200 font-bold py-2.5 rounded-lg text-sm">
              <X size={14} /> Annuler
            </button>
            <button onClick={saveEdit} disabled={!nameVal.trim()} className="flex-1 flex items-center justify-center gap-1.5 bg-emerald-600 disabled:opacity-50 text-white font-bold py-2.5 rounded-lg text-sm">
              <Check size={14} /> Enregistrer
            </button>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 bg-slate-800/60 p-1 rounded-xl">
        {[
          { key: 'sessions', label: 'Séances', icon: <Calendar size={14} /> },
          { key: 'stats', label: 'Statistiques', icon: <BarChart2 size={14} /> },
          { key: 'progress', label: 'Progression', icon: <TrendingUp size={14} /> }
        ].map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold transition-all ${
              tab === t.key
                ? 'bg-slate-700 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      {/* Sessions tab */}
      {tab === 'sessions' && (
        <div className="space-y-2">
          {student.sessions.length === 0 && (
            <div className="text-center py-8 text-slate-500 text-sm">Aucune séance collectée.</div>
          )}
          {student.sessions.map(sess => (
            <SessionRow key={sess.id} session={sess} />
          ))}
        </div>
      )}

      {/* Stats tab */}
      {tab === 'stats' && (
        <div className="space-y-4">
          {!stats ? (
            <div className="text-center py-8 text-slate-500 text-sm">Pas encore de données.</div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <StatCard label="Séances" value={stats.sessionCount} color="text-purple-400" />
                <StatCard label="Fréquence" value={stats.sessionsPerWeek ? `${stats.sessionsPerWeek}/sem` : '—'} color="text-blue-400" />
                <StatCard label="Volume total" value={stats.totalVolume > 0 ? `${(stats.totalVolume / 1000).toFixed(1)} t` : '—'} sub="kg × reps cumulés" color="text-emerald-400" />
                <StatCard label="Séries réalisées" value={stats.totalSets} color="text-blue-300" />
              </div>

              {(stats.avgRessenti !== null || stats.avgFatigue !== null) && (
                <div className="grid grid-cols-2 gap-3">
                  {stats.avgRessenti !== null && (
                    <StatCard
                      label="Ressenti moyen"
                      value={RESSENTIS[Math.round(stats.avgRessenti)]}
                      sub={`${stats.avgRessenti}/5`}
                    />
                  )}
                  {stats.avgFatigue !== null && (
                    <StatCard
                      label="Fatigue moyenne"
                      value={`${stats.avgFatigue}/5`}
                      color={stats.avgFatigue >= 4 ? 'text-red-400' : stats.avgFatigue >= 3 ? 'text-amber-400' : 'text-emerald-400'}
                    />
                  )}
                </div>
              )}

              {stats.topMuscles.length > 0 && (
                <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-4">
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">
                    <Zap size={12} className="inline mr-1" />Muscles les plus travaillés
                  </div>
                  <div className="space-y-2">
                    {stats.topMuscles.map(({ muscle, count }) => {
                      const pct = Math.round((count / stats.topMuscles[0].count) * 100);
                      return (
                        <div key={muscle}>
                          <div className="flex justify-between text-xs mb-1">
                            <span className="text-white">{muscle}</span>
                            <span className="text-slate-400">{count}×</span>
                          </div>
                          <div className="bg-slate-700 rounded-full h-1.5">
                            <div
                              className="bg-blue-500 rounded-full h-1.5 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {stats.topExercises.length > 0 && (
                <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-4">
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">Exercices les plus pratiqués</div>
                  <div className="space-y-1">
                    {stats.topExercises.map(({ exercise, count }) => (
                      <div key={exercise} className="flex justify-between text-xs">
                        <span className="text-white">{exercise}</span>
                        <span className="text-slate-400">{count}×</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {stats.firstSession && (
                <div className="text-center text-slate-500 text-xs">
                  Première séance : {formatDate(stats.firstSession)} · Dernière : {formatDate(stats.lastSession)}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Progress tab */}
      {tab === 'progress' && (
        <div className="space-y-3">
          {!stats || stats.progressExercises.length === 0 ? (
            <div className="text-center py-8 text-slate-500 text-sm">
              Pas encore assez de données pour afficher une progression.<br />
              <span className="text-xs">(Il faut au moins 2 séances avec le même exercice.)</span>
            </div>
          ) : (
            stats.progressExercises.map(({ exercise, points }) => (
              <ProgressChart key={exercise} exercise={exercise} points={points} />
            ))
          )}
        </div>
      )}
    </div>
  );
};
