export function computeAttendance(studentId, rollcalls = []) {
  const mine = rollcalls
    .filter(r => r.present?.includes(studentId) || r.absent?.includes(studentId))
    .sort((a, b) => b.date - a.date);
  const absences = mine.filter(r => r.absent?.includes(studentId));
  const recent = mine.slice(0, 4).filter(r => r.absent?.includes(studentId)).length;
  return {
    total: mine.length,
    present: mine.length - absences.length,
    absent: absences.length,
    absentDates: absences.map(r => r.date),
    noQrDates: mine.filter(r => r.noQr?.includes(studentId)).map(r => r.date),
    rate: mine.length ? Math.round(((mine.length - absences.length) / mine.length) * 100) : null,
    recurrent: recent >= 2,
  };
}
