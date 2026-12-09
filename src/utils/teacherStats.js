export function computeStudentStats(student) {
  const sessions = student.sessions || [];
  if (sessions.length === 0) return null;

  const sessionDates = sessions
    .map(s => s.seance?.workout?.completedAt || s.seance?.createdAt || s.receivedAt)
    .filter(Boolean)
    .sort();

  const muscleCount = {};
  const exerciseCount = {};
  const weightProgress = {};
  let totalVolume = 0;
  let totalSets = 0;

  for (const { seance } of sessions) {
    const items = seance?.workout?.items || [];
    for (const item of items) {
      const muscle = item.muscle || 'Autre';
      muscleCount[muscle] = (muscleCount[muscle] || 0) + 1;
      exerciseCount[item.exercise] = (exerciseCount[item.exercise] || 0) + 1;

      const doneSets = (item.seriesPlan || []).filter(s => s.done);
      totalSets += doneSets.length;

      for (const set of doneSets) {
        if (set.weight > 0 && set.reps > 0) {
          totalVolume += set.weight * set.reps;
          if (!weightProgress[item.exercise]) weightProgress[item.exercise] = [];
          weightProgress[item.exercise].push({
            date: seance.workout?.completedAt || seance.createdAt,
            weight: set.weight,
            reps: set.reps
          });
        }
      }
    }
  }

  // Keep only exercises with at least 2 data points for progress charts
  const progressExercises = Object.entries(weightProgress)
    .filter(([, pts]) => pts.length >= 2)
    .map(([exercise, pts]) => ({
      exercise,
      points: pts.sort((a, b) => new Date(a.date) - new Date(b.date))
    }));

  const topMuscles = Object.entries(muscleCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([muscle, count]) => ({ muscle, count }));

  const topExercises = Object.entries(exerciseCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([exercise, count]) => ({ exercise, count }));

  const bilans = sessions.map(s => s.seance?.bilan).filter(Boolean);
  const fatigueValues = bilans.map(b => b.fatigue).filter(v => v != null);
  const ressentiValues = bilans.map(b => b.ressenti).filter(v => v != null);

  const avgFatigue = fatigueValues.length > 0
    ? fatigueValues.reduce((a, b) => a + b, 0) / fatigueValues.length
    : null;
  const avgRessenti = ressentiValues.length > 0
    ? ressentiValues.reduce((a, b) => a + b, 0) / ressentiValues.length
    : null;

  // Session frequency: sessions per week
  let sessionsPerWeek = null;
  if (sessionDates.length >= 2) {
    const first = new Date(sessionDates[0]);
    const last = new Date(sessionDates[sessionDates.length - 1]);
    const weeks = Math.max(1, (last - first) / (7 * 24 * 60 * 60 * 1000));
    sessionsPerWeek = Math.round((sessions.length / weeks) * 10) / 10;
  }

  return {
    sessionCount: sessions.length,
    firstSession: sessionDates[0] || null,
    lastSession: sessionDates[sessionDates.length - 1] || null,
    sessionsPerWeek,
    totalVolume: Math.round(totalVolume),
    totalSets,
    topMuscles,
    topExercises,
    progressExercises,
    avgFatigue: avgFatigue ? Math.round(avgFatigue * 10) / 10 : null,
    avgRessenti: avgRessenti ? Math.round(avgRessenti * 10) / 10 : null,
    bilanCount: bilans.length
  };
}

export function formatDate(isoOrMs) {
  if (!isoOrMs) return '';
  const d = new Date(typeof isoOrMs === 'number' ? isoOrMs : isoOrMs);
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: '2-digit' });
}

export function getGoalLabel(goal) {
  const labels = { volume: 'Volume', tonification: 'Tonification', puissance: 'Puissance' };
  return labels[goal] || goal || '';
}
