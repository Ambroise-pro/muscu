const HASH_KEY = 'muscu_teacher_export_hash';
const DATE_KEY = 'muscu_teacher_export_date';

export function dataHash(data) {
  const str = JSON.stringify({ classes: data.classes || [], students: data.students || [], rollcalls: data.rollcalls || [] });
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return String(h) + ':' + str.length;
}

export function getLastExport() {
  try {
    return { hash: localStorage.getItem(HASH_KEY), date: localStorage.getItem(DATE_KEY) };
  } catch { return { hash: null, date: null }; }
}

export function markSaved(data) {
  try {
    localStorage.setItem(HASH_KEY, dataHash(data));
    localStorage.setItem(DATE_KEY, String(Date.now()));
  } catch { /* storage unavailable */ }
}

export function downloadBackup(data) {
  const payload = {
    muscuTeacherBackup: 1,
    exportedAt: new Date().toISOString(),
    classes: data.classes || [],
    students: data.students || [],
    rollcalls: data.rollcalls || [],
  };
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `muscu-classes-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  markSaved(data);
}

export async function readBackupFile(file) {
  const parsed = JSON.parse(await file.text());
  if (parsed?.muscuTeacherBackup !== 1 || !Array.isArray(parsed.students) || !Array.isArray(parsed.classes)) {
    throw new Error('Fichier de sauvegarde invalide');
  }
  return { classes: parsed.classes, students: parsed.students, rollcalls: Array.isArray(parsed.rollcalls) ? parsed.rollcalls : [] };
}

export function mergeBackup(current, backup) {
  const classIds = new Set((current.classes || []).map(c => c.id));
  const studentIds = new Set((current.students || []).map(s => s.id));
  const rollIds = new Set((current.rollcalls || []).map(r => r.id));
  return {
    ...current,
    classes: [...(current.classes || []), ...backup.classes.filter(c => !classIds.has(c.id))],
    students: [...(current.students || []), ...backup.students.filter(s => !studentIds.has(s.id))],
    rollcalls: [...(current.rollcalls || []), ...(backup.rollcalls || []).filter(r => !rollIds.has(r.id))],
  };
}
