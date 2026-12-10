import { MUSCLE_GROUPS } from '../constants/muscles';
import { EXERCISES_DATABASE } from '../constants/exercises';

const STUDENTS = [
  { name: 'MARTIN Léa', level: 1.0 },
  { name: 'DUPONT Hugo', level: 1.25 },
  { name: 'BERNARD Inès', level: 0.9 },
  { name: 'PETIT Lucas', level: 1.15 },
  { name: 'ROBERT Camille', level: 1.05 },
  { name: 'RICHARD Noah', level: 0.95 },
];

const PROGRAMS = [
  [
    { muscle: 'Pectoraux', exercise: 'Développé couché', weight: 30, reps: 10 },
    { muscle: 'Dos', exercise: 'Tirage vertical', weight: 35, reps: 10 },
    { muscle: 'Épaules', exercise: 'Développé épaules', weight: 15, reps: 12 },
  ],
  [
    { muscle: 'Jambes', exercise: 'Presse à cuisses', weight: 70, reps: 12 },
    { muscle: 'Ischio-jambiers', exercise: 'Leg curl', weight: 25, reps: 12 },
    { muscle: 'Abdominaux', exercise: 'Crunch machine', weight: 20, reps: 15 },
  ],
  [
    { muscle: 'Pectoraux', exercise: 'Développé couché', weight: 32, reps: 10 },
    { muscle: 'Dos', exercise: 'Rowing assis', weight: 35, reps: 10 },
    { muscle: 'Biceps', exercise: 'Curl haltères', weight: 8, reps: 12 },
  ],
  [
    { muscle: 'Jambes', exercise: 'Presse à cuisses', weight: 75, reps: 12 },
    { muscle: 'Triceps', exercise: 'Extension poulie', weight: 15, reps: 12 },
    { muscle: 'Épaules', exercise: 'Élévations latérales', weight: 5, reps: 15 },
  ],
  [
    { muscle: 'Pectoraux', exercise: 'Développé couché', weight: 35, reps: 10 },
    { muscle: 'Dos', exercise: 'Tirage vertical', weight: 40, reps: 10 },
    { muscle: 'Jambes', exercise: 'Presse à cuisses', weight: 80, reps: 12 },
  ],
];

const POSITIF = ['Bonne technique', 'Charges bien maîtrisées', 'Motivé(e) et régulier(e)', 'Respiration contrôlée'];
const AMELIORER = ['Ralentir la descente', 'Augmenter les charges', 'Mieux gainer le dos', 'Gérer les temps de repos'];
const OBJECTIF = ['Gagner en force', 'Prise de volume', 'Tonification', 'Progresser sur les jambes'];
const GOALS = ['volume', 'tonification', 'puissance'];

const RM_COUNTS = [4, 9, 6, 12, 15, 2];
const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const round = (n) => Math.round(n * 2) / 2;

export function buildDemoClass() {
  const classId = uid('c');
  const now = Date.now();
  const week = 7 * 24 * 3600 * 1000;

  const students = STUDENTS.map((st, si) => {
    const sessions = PROGRAMS.map((program, pi) => {
      const when = now - (PROGRAMS.length - pi) * week + si * 3600 * 1000;
      const iso = new Date(when).toISOString();
      const items = program.map(it => {
        const weight = round(it.weight * st.level);
        const sets = 3;
        return {
          muscle: it.muscle,
          exercise: it.exercise,
          sets,
          reps: it.reps,
          weight,
          done: sets,
          seriesPlan: Array.from({ length: sets }, () => ({ weight, reps: it.reps, done: true })),
        };
      });
      const rmCalcs = MUSCLE_GROUPS.slice(0, RM_COUNTS[si])
        .filter((_, mi) => mi % PROGRAMS.length === pi)
        .map((muscle, k) => {
          const w = round((30 + k * 5) * st.level);
          return {
            id: uid('m'), date: iso, muscle,
            exercise: EXERCISES_DATABASE[muscle]?.[0] || muscle,
            rmResult: Math.round(w * 1.3), weightInput: w, repsInput: 8,
          };
        });
      return {
        id: uid('s'),
        receivedAt: when,
        profileName: st.name,
        seance: {
          id: uid('q'),
          createdAt: iso,
          rmCalcs,
          workout: {
            settings: { goal: GOALS[(si + pi) % GOALS.length] },
            items,
            completedAt: iso,
          },
          bilan: {
            ressenti: 3 + ((si + pi) % 3),
            fatigue: 1 + ((si * 2 + pi) % 4),
            positif: POSITIF[(si + pi) % POSITIF.length],
            ameliorer: AMELIORER[(si + pi * 2) % AMELIORER.length],
            objectif: OBJECTIF[(si + pi) % OBJECTIF.length],
          },
        },
      };
    }).reverse();
    return { id: uid('e'), name: st.name, photo: null, aliases: [], sessions, classId };
  });

  const absences = { 1: [2], 2: [2, 5], 4: [2, 3] };
  const rollcalls = PROGRAMS.map((_, pi) => {
    const absentIdx = absences[pi] || [];
    return {
      id: uid('r'),
      date: now - (PROGRAMS.length - pi) * week,
      classId,
      present: students.filter((_, si) => !absentIdx.includes(si)).map(s => s.id),
      absent: students.filter((_, si) => absentIdx.includes(si)).map(s => s.id),
      noQr: pi === 3 ? [students[0].id] : [],
    };
  });

  return { cls: { id: classId, name: 'Classe exemple' }, students, rollcalls };
}
