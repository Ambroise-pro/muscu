import { MUSCLE_ZONES, MUSCLE_GROUPS } from '../constants/muscles';

export const RM_TOTAL = MUSCLE_GROUPS.length;

export function computeRmProgress(student) {
  const done = new Set();
  for (const sess of student.sessions || []) {
    for (const calc of sess.seance?.rmCalcs || []) {
      if (calc.muscle && MUSCLE_GROUPS.includes(calc.muscle)) done.add(calc.muscle);
    }
  }
  const zones = MUSCLE_ZONES.map(z => ({
    label: z.label,
    total: z.muscles.length,
    done: z.muscles.filter(m => done.has(m)).length,
    missing: z.muscles.filter(m => !done.has(m)),
  }));
  return { done: done.size, total: RM_TOTAL, remaining: RM_TOTAL - done.size, zones };
}
