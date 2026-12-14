// Liaison avec le « Carnet de bord » : quand Muscu est ouvert dans le carnet (iframe),
// la classe et les élèves présents viennent du carnet, et les séances scannées y retournent.
// Hors du carnet, rien ne change : isEmbedded() est faux et aucune de ces fonctions n'est appelée.
import { findBestMatch } from './fuzzyMatch';

export const isEmbedded = () => typeof window !== 'undefined' && Boolean(window.Carnet?.embedded);

const generateId = () => Date.now().toString(36) + Math.random().toString(36).slice(2);

export const carnetClassId = (ctx) => `carnet-${ctx.class.id}`;

// Fusionne la classe du carnet dans les données enseignant de Muscu.
// Les élèves déjà connus sont reliés par leur identifiant carnet, sinon par leur nom (ressemblance forte) ;
// les autres sont créés. Les élèves de Muscu absents du carnet ne sont pas touchés.
export function importCarnetClass(data, ctx) {
  const norm = (n) => String(n || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const existing = data.classes || [];
  // 1) classe déjà liée à ce carnet, 2) classe de Muscu du même nom (évite le doublon), 3) création.
  const found = existing.find(c => c.carnetClassId === ctx.class.id || c.id === carnetClassId(ctx))
    || existing.find(c => !c.carnetClassId && !String(c.id).startsWith('carnet-') && norm(c.name) === norm(ctx.class.name));
  const classId = found ? found.id : carnetClassId(ctx);
  const classes = found
    ? existing.map(c => (c.id === classId ? { ...c, carnetClassId: ctx.class.id } : c))
    : [...existing, { id: classId, name: ctx.class.name, carnetClassId: ctx.class.id }];

  let students = [...(data.students || [])];
  const taken = new Set(students.map(s => s.carnetId).filter(Boolean));
  for (const incoming of ctx.students) {
    let found = students.find(s => s.carnetId === incoming.id);
    if (!found) {
      const unlinked = students.filter(s => !s.carnetId && !taken.has(s.id));
      const match = findBestMatch(incoming.name, unlinked, 0.85);
      found = match?.student;
    }
    if (found) {
      taken.add(incoming.id);
      students = students.map(s => (s.id === found.id ? { ...s, carnetId: incoming.id, classId } : s));
    } else {
      taken.add(incoming.id);
      students.unshift({ id: generateId(), name: incoming.name, photo: null, aliases: [], sessions: [], carnetId: incoming.id, classId });
    }
  }
  return { ...data, classes, students, activeClassId: classId };
}

// Élèves de Muscu (ids Muscu) présents à l'appel du carnet, pour pré-cocher l'appel.
export function presentMuscuIds(data, ctx) {
  const present = new Set(ctx.students.filter(s => s.present).map(s => s.id));
  return (data.students || []).filter(s => present.has(s.carnetId)).map(s => s.id);
}

const localDay = (ms) => {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// Séances d'un élève datées du jour de l'appel (date de la séance ou de sa réception par le prof).
const sessionsOfDay = (student, date) => (student.sessions || []).filter(sess => {
  const created = sess.seance?.createdAt ? localDay(new Date(sess.seance.createdAt).getTime()) : null;
  return created === date || (sess.receivedAt && localDay(sess.receivedAt) === date);
});

const RESSENTIS = ['', '😩 Très difficile', '😕 Difficile', '😐 Correct', '😊 Bien', '🤩 Excellent'];
const FATIGUES = ['', 'Aucune', 'Légère', 'Modérée', 'Forte', 'Épuisé(e)'];
const GOALS = { tonification: 'Tonification', volume: 'Volume (hypertrophie)', force: 'Force', endurance: 'Endurance' };
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;

// Détail d'une séance : programme exercice par exercice, 1RM, bilan de l'élève.
function sessionDetails(sess, label) {
  const seance = sess.seance || {};
  const prefix = label ? `${label} · ` : '';
  const details = [];
  const goal = seance.workout?.settings?.goal;
  if (goal) details.push({ group: `${prefix}Séance`, label: 'Objectif', value: GOALS[goal] || goal });
  if (seance.workout?.settings?.restTime) details.push({ group: `${prefix}Séance`, label: 'Repos prévu', value: `${seance.workout.settings.restTime} s` });
  for (const item of seance.workout?.items || []) {
    const planned = Number(item.sets) || 0;
    details.push({
      group: `${prefix}Programme`,
      label: `${item.exercise}${item.muscle ? ` (${item.muscle})` : ''}`,
      value: `${item.done || 0}/${planned} séries · ${item.reps} reps${item.weight ? ` · ${item.weight} kg` : ''}`,
    });
  }
  for (const rm of seance.rmCalcs || []) {
    details.push({ group: `${prefix}Calculs 1RM`, label: rm.exercise, value: `${rm.rmResult} kg (${rm.weightInput} kg × ${rm.repsInput})` });
  }
  const bilan = seance.bilan;
  if (bilan) {
    const group = `${prefix}Bilan de l'élève`;
    if (bilan.ressenti) details.push({ group, label: 'Ressenti', value: RESSENTIS[bilan.ressenti] });
    if (bilan.fatigue) details.push({ group, label: 'Fatigue', value: FATIGUES[bilan.fatigue] });
    if (bilan.positif) details.push({ group, label: 'Point positif', value: bilan.positif });
    if (bilan.ameliorer) details.push({ group, label: 'À améliorer', value: bilan.ameliorer });
    if (bilan.objectif) details.push({ group, label: 'Objectif', value: bilan.objectif });
  }
  return details;
}

// Construit la séance à envoyer au carnet : un compte rendu complet par élève relié au carnet.
export function buildCarnetSession(data, ctx) {
  const entries = [];
  for (const student of data.students || []) {
    if (!student.carnetId) continue;
    const sessions = sessionsOfDay(student, ctx.date);
    if (!sessions.length) continue;
    const rms = sessions.flatMap(sess => sess.seance?.rmCalcs || []);
    const items = sessions.flatMap(sess => sess.seance?.workout?.items || []);
    const series = items.reduce((sum, item) => sum + (Number(item.done) || 0), 0);
    const bestRm = rms.reduce((max, rm) => Math.max(max, Number(rm.rmResult) || 0), 0);
    const ressenti = sessions.map(sess => sess.seance?.bilan?.ressenti).filter(Boolean).at(-1);

    const summary = [
      items.length ? `${plural(items.length, 'exercice')} · ${plural(series, 'série')}` : '',
      rms.length ? `${plural(rms.length, 'calcul')} de 1RM` : '',
    ].filter(Boolean).join(' · ') || 'Séance collectée';
    const badges = [];
    if (bestRm) badges.push(`1RM max ${bestRm} kg`);
    if (items.length) badges.push(`${series} séries`);
    if (ressenti) badges.push(RESSENTIS[ressenti].split(' ')[0]);
    const details = sessions.flatMap((sess, i) => sessionDetails(sess, sessions.length > 1 ? `Séance ${i + 1}` : '')).slice(0, 40);
    entries.push({ studentId: student.carnetId, summary, badges, details });
  }
  return { id: `muscu-${ctx.date}`, title: 'Musculation', activity: 'Musculation', entries };
}

export async function sendToCarnet(data, ctx) {
  const session = buildCarnetSession(data, ctx);
  if (!session.entries.length) throw new Error('Aucune séance scannée aujourd\'hui à envoyer.');
  await window.Carnet.saveSession(session);
  return session.entries.length;
}

// ── Envoi automatique ────────────────────────────────────────────────────────
// Dès que les données enseignant changent (séance scannée, mise à jour…), les séances du jour
// partent dans le carnet ; la même séance (id muscu-<date>) remplace la précédente.
let syncContext = null;
let syncTimer = null;
const syncListeners = new Set();

export const setCarnetContext = (ctx) => { syncContext = ctx; };
export const onCarnetSync = (fn) => { syncListeners.add(fn); return () => syncListeners.delete(fn); };
const notify = (status) => syncListeners.forEach(fn => fn(status));

export function scheduleCarnetSync(data) {
  if (!isEmbedded() || !syncContext) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    const session = buildCarnetSession(data, syncContext);
    if (!session.entries.length) return;
    try {
      await window.Carnet.saveSession(session);
      notify({ count: session.entries.length, at: Date.now() });
    } catch (error) {
      notify({ error: error.message });
    }
  }, 600);
}
