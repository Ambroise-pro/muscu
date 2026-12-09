function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const prev = Array.from({ length: n + 1 }, (_, j) => j);
  const curr = new Array(n + 1);
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      curr[j] = a[i - 1] === b[j - 1]
        ? prev[j - 1]
        : 1 + Math.min(prev[j], curr[j - 1], prev[j - 1]);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

function normalize(str) {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function strSim(a, b) {
  if (a === b) return 1.0;
  const len = Math.max(a.length, b.length);
  return len === 0 ? 1.0 : 1 - levenshtein(a, b) / len;
}

// Best-word match: for each word in `query`, find the closest word in `name`.
// If the query is a single first name and the name is "NOM Prénom", this gives 1.0.
function tokenScore(query, name) {
  const qw = query.split(' ').filter(w => w.length >= 2);
  const nw = name.split(' ').filter(w => w.length >= 2);
  if (!qw.length || !nw.length) return 0;

  const scores = qw.map(q => Math.max(...nw.map(n => strSim(q, n))));
  const avg = scores.reduce((s, v) => s + v, 0) / scores.length;
  const max = Math.max(...scores);
  // If any single word matches very well, let that dominate
  return max >= 0.8 ? max : avg;
}

export function similarity(a, b) {
  const na = normalize(a);
  const nb = normalize(b);
  if (na === nb) return 1.0;

  const full = strSim(na, nb);
  const fullRev = strSim(na, nb.split(' ').reverse().join(' '));
  const token = tokenScore(na, nb);
  const tokenRev = tokenScore(na, nb.split(' ').reverse().join(' '));

  return Math.max(full, fullRev, token, tokenRev);
}

export function findBestMatch(query, students, threshold = 0.6) {
  if (!query || !students?.length) return null;
  let best = null, bestScore = 0;
  for (const student of students) {
    let score = similarity(query, student.name);
    for (const alias of student.aliases || []) {
      score = Math.max(score, similarity(query, alias));
    }
    if (score > bestScore) { bestScore = score; best = student; }
  }
  return bestScore >= threshold ? { student: best, score: bestScore } : null;
}

export function getRankedMatches(query, students, limit = 5) {
  if (!query || !students?.length) return [];
  return students
    .map(student => {
      let score = similarity(query, student.name);
      for (const alias of student.aliases || []) {
        score = Math.max(score, similarity(query, alias));
      }
      return { student, score };
    })
    .filter(r => r.score > 0.4)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
