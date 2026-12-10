import { useState } from 'react';
import { ChevronLeft, ChevronUp, ChevronDown } from 'lucide-react';
import { computeStudentStats } from '../../../utils/teacherStats';
import { computeRmProgress, RM_TOTAL } from '../../../utils/rmProgress';
import { computeAttendance } from '../../../utils/attendance';

const RESSENTIS = ['', '😩', '😕', '😐', '😊', '🤩'];
const INACTIVE_DAYS = 14;

const Summary = ({ label, value, sub, color = 'text-blue-400' }) => (
  <div className="bg-slate-800/60 border border-slate-700/50 rounded-xl2 p-3">
    <div className="text-slate-400 text-[10px] font-semibold uppercase tracking-wide">{label}</div>
    <div className={`text-2xl font-black ${color}`}>{value}</div>
    {sub && <div className="text-slate-500 text-[10px]">{sub}</div>}
  </div>
);

export const ClassDashboard = ({ title, students, rollcalls, onBack, onSelectStudent, setView }) => {
  const [sort, setSort] = useState({ key: 'name', dir: 1 });
  const now = Date.now();

  const rows = students.map(s => {
    const st = computeStudentStats(s);
    const att = computeAttendance(s.id, rollcalls);
    const rm = computeRmProgress(s);
    const last = st?.lastSession ? new Date(st.lastSession).getTime() : null;
    const daysSince = last ? Math.floor((now - last) / 86400000) : null;
    return {
      student: s,
      name: s.name,
      sessions: st?.sessionCount || 0,
      rm: rm.done,
      daysSince,
      ressenti: st?.avgRessenti ?? null,
      fatigue: st?.avgFatigue ?? null,
      absences: att.absent,
      rate: att.rate,
      recurrent: att.recurrent,
      noQr: att.noQrDates.length,
      inactive: daysSince === null || daysSince > INACTIVE_DAYS,
    };
  });

  const sorted = [...rows].sort((a, b) => {
    const va = a[sort.key], vb = b[sort.key];
    if (sort.key === 'name') return sort.dir * va.localeCompare(vb);
    if (va === null) return 1;
    if (vb === null) return -1;
    return sort.dir * (va - vb);
  });

  const toggleSort = (key) =>
    setSort(prev => prev.key === key ? { key, dir: -prev.dir } : { key, dir: key === 'name' ? 1 : -1 });

  const totalSessions = rows.reduce((n, r) => n + r.sessions, 0);
  const rated = rows.filter(r => r.ressenti !== null);
  const avgRessenti = rated.length ? rated.reduce((n, r) => n + r.ressenti, 0) / rated.length : null;
  const totalRm = rows.reduce((n, r) => n + r.rm, 0);
  const rmComplete = rows.filter(r => r.rm === RM_TOTAL).length;
  const inactiveCount = rows.filter(r => r.inactive).length;
  const withRate = rows.filter(r => r.rate !== null);
  const avgRate = withRate.length ? Math.round(withRate.reduce((n, r) => n + r.rate, 0) / withRate.length) : null;

  const Head = ({ k, children, className = '' }) => (
    <button onClick={() => toggleSort(k)} className={`flex items-center gap-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-400 hover:text-white ${className}`}>
      {children}
      {sort.key === k && (sort.dir === 1 ? <ChevronUp size={10} /> : <ChevronDown size={10} />)}
    </button>
  );

  return (
    <div className="space-y-4 animate-fade-in pb-8">
      <div className="flex items-center gap-2">
        <button onClick={onBack} className="text-slate-400 hover:text-white"><ChevronLeft size={22} /></button>
        <div>
          <h2 className="text-xl font-bold text-white">Tableau de classe</h2>
          <p className="text-slate-400 text-sm">{title} · {students.length} élève{students.length !== 1 ? 's' : ''}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Summary label="Séances" value={totalSessions} sub={students.length ? `${(totalSessions / students.length).toFixed(1)} par élève` : ''} color="text-purple-400" />
        <Summary label="Présence" value={avgRate !== null ? `${avgRate}%` : '—'} sub={`${rollcalls.length} appel${rollcalls.length !== 1 ? 's' : ''}`} color="text-emerald-400" />
        <Summary label="Ressenti moyen" value={avgRessenti !== null ? RESSENTIS[Math.round(avgRessenti)] : '—'} sub={avgRessenti !== null ? `${avgRessenti.toFixed(1)}/5` : ''} />
        <Summary label="RM réalisées" value={`${totalRm}/${rows.length * RM_TOTAL}`} sub={rows.length ? `${Math.round((totalRm / (rows.length * RM_TOTAL)) * 100)}% · reste ${rows.length * RM_TOTAL - totalRm}` : ''} color="text-sky-400" />
        <Summary label="RM terminées" value={`${rmComplete}/${rows.length}`} sub={`élèves à ${RM_TOTAL}/${RM_TOTAL}`} color="text-emerald-400" />
        <Summary label={`Sans séance > ${INACTIVE_DAYS} j`} value={inactiveCount} sub="élèves à relancer" color={inactiveCount ? 'text-amber-400' : 'text-emerald-400'} />
      </div>

      <div className="bg-slate-800/40 border border-slate-700/50 rounded-xl2 overflow-hidden">
        <div className="grid items-center gap-2 px-3 py-2 border-b border-slate-700/60" style={{ gridTemplateColumns: 'minmax(0,1fr) 38px 44px 46px 34px 36px' }}>
          <Head k="name">Élève</Head>
          <Head k="sessions" className="justify-center">Séan.</Head>
          <Head k="rm" className="justify-center">RM</Head>
          <Head k="daysSince" className="justify-center">Dern.</Head>
          <Head k="ressenti" className="justify-center">Ress.</Head>
          <Head k="absences" className="justify-center">Abs.</Head>
        </div>
        {sorted.map(r => (
          <button
            key={r.student.id}
            onClick={() => { onSelectStudent(r.student.id); setView('teacher_student'); }}
            className="w-full grid items-center gap-2 px-3 py-2.5 border-b border-slate-800/80 last:border-0 hover:bg-slate-800/60 text-left"
            style={{ gridTemplateColumns: 'minmax(0,1fr) 38px 44px 46px 34px 36px' }}
          >
            <div className="min-w-0">
              <div className="text-white text-sm font-semibold truncate">{r.name}</div>
              <div className="flex gap-1 mt-0.5">
                {r.inactive && <span className="text-[9px] font-bold text-amber-300 bg-amber-900/30 rounded px-1">inactif</span>}
                {r.noQr > 0 && <span className="text-[9px] font-bold text-amber-300 bg-amber-900/30 rounded px-1">sans QR ×{r.noQr}</span>}
                {r.recurrent && <span className="text-[9px] font-bold text-red-300 bg-red-900/30 rounded px-1">absent récurrent</span>}
              </div>
            </div>
            <div className="text-center text-purple-300 font-bold text-sm">{r.sessions}</div>
            <div className={`text-center text-xs font-bold ${r.rm === RM_TOTAL ? 'text-emerald-400' : 'text-sky-300'}`}>{r.rm}/{RM_TOTAL}</div>
            <div className={`text-center text-xs ${r.inactive ? 'text-amber-400' : 'text-slate-300'}`}>
              {r.daysSince === null ? '—' : r.daysSince === 0 ? 'auj.' : `${r.daysSince} j`}
            </div>
            <div className="text-center text-base">{r.ressenti !== null ? RESSENTIS[Math.round(r.ressenti)] : '—'}</div>
            <div className={`text-center text-sm font-bold ${r.absences >= 2 ? 'text-red-400' : r.absences ? 'text-slate-200' : 'text-slate-600'}`}>
              {r.rate === null ? '—' : r.absences}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};
