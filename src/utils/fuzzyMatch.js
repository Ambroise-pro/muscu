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

export function similarity(a, b) {
  const na = normalize(a);
  const nb = normalize(b);
  if (na === nb) return 1.0;
  const dist = levenshtein(na, nb);
  const maxLen = Math.max(na.length, nb.length);
  if (maxLen === 0) return 1.0;
  return 1 - dist / maxLen;
}

// Also try reversed words (Prénom NOM vs NOM Prénom)
function similarityWithReverse(a, b) {
  const direct = similarity(a, b);
  const reversed = similarity(a, b.split(' ').reverse().join(' '));
  return Math.max(direct, reversed);
}

export function findBestMatch(query, students, threshold = 0.6) {
  if (!query || !students || students.length === 0) return null;

  let bestStudent = null;
  let bestScore = 0;

  for (const student of students) {
    let score = similarityWithReverse(query, student.name);

    for (const alias of student.aliases || []) {
      score = Math.max(score, similarityWithReverse(query, alias));
    }

    if (score > bestScore) {
      bestScore = score;
      bestStudent = student;
    }
  }

  if (bestScore >= threshold) {
    return { student: bestStudent, score: bestScore };
  }
  return null;
}

export function getRankedMatches(query, students, limit = 5) {
  if (!query || !students || students.length === 0) return [];

  return students
    .map(student => {
      let score = similarityWithReverse(query, student.name);
      for (const alias of student.aliases || []) {
        score = Math.max(score, similarityWithReverse(query, alias));
      }
      return { student, score };
    })
    .filter(r => r.score > 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
