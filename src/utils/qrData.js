import { deflate, inflate } from 'pako';

const QR_MAX_BYTES = 2800; // safe max for QR version 40 L
const CHUNK_MAX_CHARS = 2400; // base64 chars per chunk

function uint8ToBase64(bytes) {
  let binary = '';
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToUint8(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function minifySeance(seance) {
  const items = (seance.workout?.items || []).map(item => {
    const doneCount = (item.seriesPlan || []).filter(s => s.done).length;
    return {
      muscle: item.muscle,
      exercise: item.exercise,
      sets: (item.seriesPlan || []).length || item.sets,
      reps: item.reps,
      weight: item.weight,
      done: doneCount
    };
  });

  const rmCalcs = (seance.rmCalcs || []).map(c => ({
    exercise: c.exercise,
    muscle: c.muscle,
    rmResult: c.rmResult,
    weightInput: c.weightInput,
    repsInput: c.repsInput,
    date: c.date
  }));

  return {
    id: seance.id,
    createdAt: seance.createdAt,
    rmCalcs: rmCalcs.length > 0 ? rmCalcs : undefined,
    workout: seance.workout ? {
      settings: seance.workout.settings,
      items,
      completedAt: seance.workout.completedAt
    } : undefined,
    bilan: seance.bilan || undefined
  };
}

export function encodeSession(profile, seance, rec) {
  const payload = JSON.stringify({
    v: 1,
    profile: { id: profile.id, name: profile.name },
    seance: minifySeance(seance),
    rec
  });
  const compressed = deflate(payload);
  const b64 = uint8ToBase64(compressed);
  const qrData = `MUSCU:1:s:${b64}`;
  if (qrData.length > QR_MAX_BYTES) {
    const stripped = { ...minifySeance(seance) };
    stripped.bilan = undefined;
    stripped.workout = { ...stripped.workout, items: stripped.workout.items.map(i => ({ ...i, machineSettings: undefined })) };
    const compressed2 = deflate(JSON.stringify({ v: 1, profile: { id: profile.id, name: profile.name }, seance: stripped, rec }));
    return `MUSCU:1:s:${uint8ToBase64(compressed2)}`;
  }
  return qrData;
}

export function decodeSession(qrData) {
  try {
    if (!qrData.startsWith('MUSCU:1:s:')) return null;
    const b64 = qrData.slice('MUSCU:1:s:'.length);
    const bytes = base64ToUint8(b64);
    const json = new TextDecoder().decode(inflate(bytes));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function encodeHistoryChunks(profile, sessions) {
  const payload = JSON.stringify({
    v: 1,
    profile: { id: profile.id, name: profile.name },
    sessions: sessions.map(minifySeance)
  });
  const compressed = deflate(payload);
  const b64 = uint8ToBase64(compressed);
  const transferId = Date.now().toString(36);

  const chunks = [];
  for (let i = 0; i < b64.length; i += CHUNK_MAX_CHARS) {
    chunks.push(b64.slice(i, i + CHUNK_MAX_CHARS));
  }

  return chunks.map((chunk, i) =>
    `MUSCU:1:c:${transferId}:${i}:${chunks.length}:${chunk}`
  );
}

function parseChunk(qrData) {
  if (!qrData.startsWith('MUSCU:1:c:')) return null;
  const rest = qrData.slice('MUSCU:1:c:'.length);
  const colonIdx = [0, 0, 0].map((_, n) => {
    let pos = rest.indexOf(':', n === 0 ? 0 : rest.indexOf(':', rest.indexOf(':', 0) + 1) + 1);
    return pos;
  });
  const parts = rest.split(':');
  if (parts.length < 4) return null;
  const [transferId, indexStr, totalStr, ...dataParts] = parts;
  return {
    transferId,
    index: parseInt(indexStr, 10),
    total: parseInt(totalStr, 10),
    data: dataParts.join(':')
  };
}

export function tryAssembleChunks(receivedRaw) {
  if (!receivedRaw || receivedRaw.length === 0) return null;
  const parsed = receivedRaw.map(parseChunk).filter(Boolean);
  if (parsed.length === 0) return null;

  const transferId = parsed[0].transferId;
  const total = parsed[0].total;
  const matching = parsed.filter(c => c.transferId === transferId);

  if (matching.length < total) return null;

  const sorted = [...matching].sort((a, b) => a.index - b.index);
  const b64 = sorted.map(c => c.data).join('');
  try {
    const bytes = base64ToUint8(b64);
    const json = new TextDecoder().decode(inflate(bytes));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function getChunkProgress(receivedRaw) {
  if (!receivedRaw || receivedRaw.length === 0) return { received: 0, total: 0, transferId: null };
  const parsed = receivedRaw.map(parseChunk).filter(Boolean);
  if (parsed.length === 0) return { received: 0, total: 0, transferId: null };
  const transferId = parsed[0].transferId;
  const total = parsed[0].total;
  const count = parsed.filter(c => c.transferId === transferId).length;
  return { received: count, total, transferId };
}

export function isValidMuscuQR(qrData) {
  return typeof qrData === 'string' && (
    qrData.startsWith('MUSCU:1:s:') || qrData.startsWith('MUSCU:1:c:')
  );
}

export function encodeHistoryPayload(profile, sessions) {
  const compressed = deflate(JSON.stringify({
    v: 1,
    profile: { id: profile.id, name: profile.name },
    sessions: sessions.map(minifySeance)
  }));
  return uint8ToBase64(compressed).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeHistoryPayload(b64url) {
  try {
    const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const json = new TextDecoder().decode(inflate(base64ToUint8(padded)));
    const parsed = JSON.parse(json);
    return Array.isArray(parsed.sessions) ? parsed : null;
  } catch {
    return null;
  }
}
