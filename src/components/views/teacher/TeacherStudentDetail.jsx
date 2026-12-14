import { useState } from 'react';
import { ChevronLeft, Pencil, QrCode, BarChart2, Calendar, Zap, TrendingUp, ChevronDown, ChevronUp } from 'lucide-react';
import { StudentEditForm } from './StudentEditForm';
import { computeRmProgress } from '../../../utils/rmProgress';
import { computeAttendance } from '../../../utils/attendance';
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

const RESSENTIS = ['', '😩', '😕', '😐', '😊', '🤩'];
const RESSENTI_LABELS = ['', 'Très difficile', 'Difficile', 'Correct', 'Bien', 'Excellent'];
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
  const rmCalcs = seance?.rmCalcs || [];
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
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 text-xs">
            {items.length > 0 && <span className="text-slate-300">{items.length} exercice{items.length !== 1 ? 's' : ''}</span>}
            {rmCalcs.length > 0 && <span className="text-sky-300 font-semibold">{rmCalcs.length} RM</span>}
            {items.length === 0 && rmCalcs.length === 0 && <span className="text-slate-500">Aucune donnée</span>}
            {goal && <span className="text-slate-400">Objectif : <span className="text-purple-300 font-semibold">{getGoalLabel(goal)}</span></span>}
            {bilan?.ressenti && <span className="text-slate-400">Ressenti : <span className="text-slate-200 font-semibold">{RESSENTIS[bilan.ressenti]} {RESSENTI_LABELS[bilan.ressenti]}</span></span>}
            {bilan?.fatigue && <span className="text-slate-400">Fatigue : <span className="text-slate-200 font-semibold">{FATIGUE_LABELS[bilan.fatigue]}</span></span>}
          </div>
        </div>
        {open ? <ChevronUp size={16} className="text-slate-500" /> : <ChevronDown size={16} className="text-slate-500" />}
      </button>

      {open && (
        <div className="border-t border-slate-700/60 px-4 py-3 space-y-3">
          {/* RM calculations */}
          {rmCalcs.length > 0 && (
            <div>
              <div className="text-sky-300 font-bold uppercase tracking-wide text-[10px] mb-1.5">Calculs RM ({rmCalcs.length})</div>
              <div className="space-y-1.5">
                {rmCalcs.map((c, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 bg-sky-950/30 border border-sky-500/20 rounded-lg px-3 py-2">
                    <div className="min-w-0">
                      <div className="text-white text-xs font-semibold truncate">{c.exercise}</div>
                      <div className="text-slate-500 text-[11px]">
                        {c.muscle || 'Muscle non renseigné'}
                        {c.weightInput > 0 && ` · ${c.weightInput} kg × ${c.repsInput} reps`}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sky-300 font-black text-lg leading-none">{c.rmResult}<span className="text-xs font-semibold ml-0.5">kg</span></div>
                      <div className="text-slate-500 text-[10px]">RM estimée</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Exercises */}
          {items.length > 0 && <div className="text-purple-300 font-bold uppercase tracking-wide text-[10px] -mb-1">Séance de musculation ({items.length})</div>}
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
                    <div className="text-slate-200 text-xs">{doneCount}/{item.sets} séries{item.reps ? ` × ${item.reps}` : ''}</div>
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

  const saveEdit = (changes) => {
    const fresh = loadTeacherData();
    saveTeacherData({
      ...fresh,
      students: fresh.students.map(s => s.id === studentId ? { ...s, ...changes } : s),
    });
    setEditing(false);
    setTick(t => t + 1);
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
  const rm = computeRmProgress(student);
  const attendance = computeAttendance(student.id, data.rollcalls || []);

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
          onClick={() => setEditing(true)}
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
        <StudentEditForm
          student={student}
          classes={data.classes || []}
          onSave={saveEdit}
          onCancel={() => setEditing(false)}
        />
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
          <div className="bg-slate-800/60 border border-slate-700/50 rounded-xl2 p-3.5 space-y-3">
            <div className="flex items-baseline justify-between">
              <div className="text-slate-400 text-[11px] font-semibold uppercase tracking-wide">RM (1 par muscle)</div>
              <div className="text-2xl font-black text-sky-400">
                {rm.done}/{rm.total}
                <span className="text-slate-500 text-xs font-semibold ml-1.5">reste {rm.remaining}</span>
              </div>
            </div>
            {rm.zones.map(z => (
              <div key={z.label}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300 font-semibold">{z.label}</span>
                  <span className={z.done === z.total ? 'text-emerald-400 font-bold' : 'text-slate-400'}>{z.done}/{z.total}</span>
                </div>
                <div className="bg-slate-700 rounded-full h-1.5">
                  <div className={`${z.done === z.total ? 'bg-emerald-500' : 'bg-sky-500'} rounded-full h-1.5`} style={{ width: `${(z.done / z.total) * 100}%` }} />
                </div>
                {z.missing.length > 0 && (
                  <div className="text-slate-500 text-[11px] mt-1">Reste : {z.missing.join(', ')}</div>
                )}
              </div>
            ))}
          </div>

          {attendance.total > 0 && (
            <div className="bg-slate-800/60 border border-slate-700/50 rounded-xl2 p-3.5">
              <div className="flex items-baseline justify-between">
                <div className="text-slate-400 text-[11px] font-semibold uppercase tracking-wide">Présence</div>
                <div className={`text-2xl font-black ${attendance.recurrent ? 'text-red-400' : 'text-emerald-400'}`}>
                  {attendance.present}/{attendance.total}
                  <span className="text-slate-500 text-xs font-semibold ml-1.5">{attendance.rate}%</span>
                </div>
              </div>
              {attendance.noQrDates.length > 0 && (
                <div className="text-amber-300/90 text-xs mt-1.5">
                  Présent sans QR : {attendance.noQrDates.map(d => formatDate(d)).join(', ')}
                </div>
              )}
              {attendance.absent > 0 && (
                <div className="text-slate-400 text-xs mt-1.5">
                  <span className={attendance.recurrent ? 'text-red-300 font-bold' : ''}>
                    {attendance.recurrent ? 'Absent récurrent · ' : ''}Absences :
                  </span>{' '}
                  {attendance.absentDates.map(d => formatDate(d)).join(', ')}
                </div>
              )}
            </div>
          )}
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
