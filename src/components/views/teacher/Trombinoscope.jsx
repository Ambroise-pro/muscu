import { useState, useRef } from 'react';
import { ChevronLeft, Image, Loader2, Check, X, Edit3, Save, FileText } from 'lucide-react';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

function loadTeacherData() {
  try {
    const stored = localStorage.getItem('muscu_teacher_data');
    return stored ? JSON.parse(stored) : { students: [] };
  } catch { return { students: [] }; }
}

function saveTeacherData(data) {
  localStorage.setItem('muscu_teacher_data', JSON.stringify(data));
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// Default avatar placeholders are almost uniform light grey: no real photo to keep
function cropPhoto(canvas, x, y, w, h) {
  const sx = Math.max(0, Math.round(x)), sy = Math.max(0, Math.round(y));
  const sw = Math.max(1, Math.min(canvas.width - sx, Math.round(w)));
  const sh = Math.max(1, Math.min(canvas.height - sy, Math.round(h)));
  const t = document.createElement('canvas');
  t.width = 32; t.height = 32;
  const tctx = t.getContext('2d', { willReadFrequently: true });
  tctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, 32, 32);
  const d = tctx.getImageData(0, 0, 32, 32).data;
  let sum = 0, sum2 = 0;
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    sum += l; sum2 += l * l;
  }
  const n = d.length / 4, mean = sum / n;
  if (Math.sqrt(Math.max(0, sum2 / n - mean * mean)) < 28) return null;
  return cropCanvas(canvas, x, y, w, h);
}

function cropCanvas(canvas, x, y, w, h) {
  const targetW = Math.min(w, 100);
  const targetH = Math.round(targetW * h / w);
  const out = document.createElement('canvas');
  out.width = targetW; out.height = targetH;
  out.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, targetW, targetH);
  return out.toDataURL('image/jpeg', 0.72);
}

// Find contiguous bands where values[i] >= threshold, at least `minimum` long
function denseBands(values, threshold, minimum, gap = 2) {
  const bands = [];
  let start = -1, last = -1;
  for (let i = 0; i <= values.length + gap; i++) {
    if (values[i] >= threshold) {
      if (start === -1) start = i;
      last = i;
    } else if (start !== -1 && i - last > gap) {
      if (last + 1 - start >= minimum) bands.push([start, last + 1]);
      start = -1;
    }
  }
  return bands;
}

// Group items into clusters based on a coordinate, using adaptive threshold
function clusterByCoord(items, getVal, threshold) {
  if (!items.length) return [];
  const sorted = [...items].sort((a, b) => getVal(a) - getVal(b));
  const clusters = [[sorted[0]]];
  for (let i = 1; i < sorted.length; i++) {
    const last = clusters[clusters.length - 1];
    const center = last.reduce((s, x) => s + getVal(x), 0) / last.length;
    if (Math.abs(getVal(sorted[i]) - center) <= threshold) {
      last.push(sorted[i]);
    } else {
      clusters.push([sorted[i]]);
    }
  }
  return clusters;
}

function clusterCenter(cluster, getVal) {
  return cluster.reduce((s, x) => s + getVal(x), 0) / cluster.length;
}

// Pixels differing from the background colour are "content" (works on white or dark pages)
function dominantColor(pixels, W, H) {
  const hist = new Map();
  for (let y = 0; y < H; y += 5) {
    for (let x = 0; x < W; x += 5) {
      const o = (y * W + x) * 4;
      const key = ((pixels[o] >> 4) << 8) | ((pixels[o + 1] >> 4) << 4) | (pixels[o + 2] >> 4);
      hist.set(key, (hist.get(key) || 0) + 1);
    }
  }
  let best = 0, bestN = -1;
  for (const [k, n] of hist) if (n > bestN) { best = k; bestN = n; }
  return [((best >> 8) << 4) + 8, (((best >> 4) & 15) << 4) + 8, ((best & 15) << 4) + 8];
}

// Portrait detection via pixel density: rows of photos, then columns inside each row
function detectPortraitGrid(pixels, W, H, bg) {
  const dark = new Uint8Array(W * H);
  const rowDark = new Float32Array(H);
  for (let y = 0; y < H; y++) {
    let count = 0;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const off = p * 4;
      const diff = Math.max(
        Math.abs(pixels[off] - bg[0]), Math.abs(pixels[off + 1] - bg[1]), Math.abs(pixels[off + 2] - bg[2])
      );
      if (diff > 55) { dark[p] = 1; count++; }
    }
    // Nearly-full-width rows are borders/dividers — ignore them
    rowDark[y] = count > 0.98 * W ? 0 : count;
  }

  const bands = denseBands(rowDark, W * 0.03, Math.max(28, H * 0.04));
  const rows = bands.map(([top, bottom]) => {
    const rowH = bottom - top;
    const colDark = new Float32Array(W);
    for (let y = top; y < bottom; y++) {
      for (let x = 0; x < W; x++) colDark[x] += dark[y * W + x];
    }
    const portraits = denseBands(colDark, rowH * 0.1, Math.max(10, rowH * 0.28))
      .filter(([l, r]) => {
        const ratio = (r - l) / rowH;
        return ratio >= 0.34 && ratio <= 1.37;
      });
    return { top, bottom, portraits };
  }).filter(row => row.portraits.length > 0);

  if (!rows.length) return rows;

  // Regularise onto the shared column grid so a student without a photo
  // (very light placeholder, missed by the density test) is not lost.
  const median = arr => [...arr].sort((a, b) => a - b)[Math.floor(arr.length / 2)];
  const photoW = median(rows.flatMap(r => r.portraits.map(([l, rr]) => rr - l)));
  const lefts = rows.flatMap(r => r.portraits.map(([l]) => l)).sort((a, b) => a - b);
  const groups = [[lefts[0]]];
  for (let i = 1; i < lefts.length; i++) {
    const g = groups[groups.length - 1];
    if (lefts[i] - g[g.length - 1] < photoW * 0.4) g.push(lefts[i]); else groups.push([lefts[i]]);
  }
  const colPos = groups.map(g => median(g));
  const pitch = colPos.length > 1 ? median(colPos.slice(1).map((c, i) => c - colPos[i])) : photoW * 1.4;

  return rows.map((row, ri) => {
    const rowH = row.bottom - row.top;
    const nameBottom = Math.min(rows[ri + 1] ? rows[ri + 1].top - 2 : H, Math.round(row.bottom + rowH * 0.6));
    const portraits = [];
    for (const pos of colPos) {
      const hit = row.portraits.some(([l, r]) => Math.abs(l - pos) < photoW * 0.5 || (l < pos && r > pos + photoW * 0.5));
      let keep = hit;
      if (!hit) {
        // No photo detected here: keep the cell only if a name is written below
        const x0 = Math.max(0, Math.round(pos)), x1 = Math.min(W, Math.round(pos + pitch - 2));
        let text = 0;
        for (let y = row.bottom + 2; y < nameBottom; y++) {
          for (let x = x0; x < x1; x++) text += dark[y * W + x];
        }
        keep = text > 0.004 * (x1 - x0) * Math.max(1, nameBottom - row.bottom);
      }
      if (keep) portraits.push([Math.round(pos), Math.min(W, Math.round(pos + photoW))]);
    }
    return { top: row.top, bottom: row.bottom, portraits };
  });
}

async function parsePDF(file, _cols, _rows, onProgress) {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 2.0 });
  const W = Math.round(viewport.width), H = Math.round(viewport.height);

  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  try {
    await page.render({ canvasContext: ctx, viewport }).promise;
  } catch (_renderErr) {
    // PDF scripting errors don't prevent pixel data from being valid
  }
  onProgress(30);

  let textContent;
  try {
    textContent = await page.getTextContent();
  } catch (_) {
    textContent = { items: [] };
  }
  onProgress(50);

  const isNameLike = s => s.length >= 2 && /^[A-Za-zÀ-ÿ’’\-\s]+$/.test(s.trim());
  const textItems = textContent.items
    .filter(item => item.str && item.str.trim().length >= 2)
    .map(item => {
      const [cx, cy] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
      return { str: item.str.trim(), cx, cy };
    });

  const pixels = ctx.getImageData(0, 0, W, H).data;
  const grid = detectPortraitGrid(pixels, W, H, [255, 255, 255]);
  onProgress(70);

  if (!grid.length) {
    throw new Error('Aucune photo détectée. Vérifiez que le PDF contient bien les photos des élèves.');
  }

  // Build cells: photo from pixel bounds, name from text items below each portrait
  const cells = [];
  for (let ri = 0; ri < grid.length; ri++) {
    const row = grid[ri];
    const nextTop = grid[ri + 1]?.top ?? H;

    for (const [left, right] of row.portraits) {
      const colW = right - left;

      const nameItems = textItems
        .filter(item =>
          item.cx >= left - colW * 0.3 &&
          item.cx <= right + colW * 0.3 &&
          item.cy >= row.bottom - 5 &&
          item.cy <= nextTop &&
          isNameLike(item.str)
        )
        .sort((a, b) => a.cy - b.cy);

      const name = nameItems.map(i => i.str).join(' ').trim();
      cells.push({
        name,
        photo: cropPhoto(canvas, left, row.top, colW, row.bottom - row.top),
        skip: !name,
      });
    }
  }

  onProgress(100);
  return cells;
}

function cropForOcr(canvas, x, y, w, h, invert) {
  const sx = Math.max(0, Math.round(x)), sy = Math.max(0, Math.round(y));
  const sw = Math.max(1, Math.min(canvas.width - sx, Math.round(w)));
  const sh = Math.max(1, Math.min(canvas.height - sy, Math.round(h)));
  const scale = sh < 120 ? 2.5 : 1.5;
  const c = document.createElement('canvas');
  c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = invert ? '#000' : '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, c.width, c.height);
  if (invert) {
    const d = ctx.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4) {
      d.data[i] = 255 - d.data[i]; d.data[i + 1] = 255 - d.data[i + 1]; d.data[i + 2] = 255 - d.data[i + 2];
    }
    ctx.putImageData(d, 0, 0);
  }
  return c;
}

async function recognizeNames(regions, onProgress) {
  const names = regions.map(() => '');
  let worker;
  try {
    const { createWorker } = await import('tesseract.js');
    worker = await createWorker();
    await worker.loadLanguage('fra');
    await worker.initialize('fra');
    await worker.setParameters({
      tessedit_char_whitelist:
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzÀÂÄÇÈÉÊËÎÏÔÙÛÜàâäçèéêëîïôùûüÿœæŒÆ- '"
    });
    for (let i = 0; i < regions.length; i++) {
      onProgress(Math.round((i / regions.length) * 100));
      const { data: { text } } = await worker.recognize(regions[i]);
      names[i] = text.trim().replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
    }
    return { names, ocrFailed: false };
  } catch (err) {
    console.error('ocr error', err);
    return { names: regions.map(() => ''), ocrFailed: true };
  } finally {
    if (worker) await Promise.resolve(worker.terminate()).catch(() => {});
  }
}

const MAX_IMAGE_SIDE = 2400;

async function parseImage(imgEl, cols, rows, onProgress, manual) {
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(imgEl.naturalWidth, imgEl.naturalHeight));
  const W = Math.round(imgEl.naturalWidth * scale), H = Math.round(imgEl.naturalHeight * scale);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(imgEl, 0, 0, W, H);

  const boxes = []; // { photo: [x,y,w,h], name: [x,y,w,h] }
  let bgLum = 255;

  if (manual) {
    const cellW = Math.floor(W / cols), cellH = Math.floor(H / rows);
    const photoH = Math.round(cellH * 0.72);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cellW, y = r * cellH;
        boxes.push({ photo: [x, y, cellW, photoH], name: [x, y + photoH, cellW, cellH - photoH] });
      }
    }
  } else {
    const pixels = ctx.getImageData(0, 0, W, H).data;
    const bg = dominantColor(pixels, W, H);
    bgLum = (bg[0] + bg[1] + bg[2]) / 3;
    const grid = detectPortraitGrid(pixels, W, H, bg);
    onProgress(10);
    if (!grid.length) {
      const err = new Error('NO_GRID');
      err.code = 'NO_GRID';
      throw err;
    }
    grid.forEach((row, ri) => {
      const rowH = row.bottom - row.top;
      const nameBottom = Math.min(grid[ri + 1] ? grid[ri + 1].top - 2 : H, row.bottom + rowH * 0.6);
      row.portraits.forEach(([l, r], ci) => {
        const photoW = r - l;
        // Names sit under the photo, left-aligned, and may run up to the next photo
        const nextL = row.portraits[ci + 1]?.[0];
        const prevL = row.portraits[ci - 1]?.[0];
        const pitch = nextL !== undefined ? nextL - l : prevL !== undefined ? l - prevL : photoW * 1.4;
        const x0 = Math.max(0, l - photoW * 0.04);
        const x1 = Math.min(W, l + pitch - 2);
        boxes.push({
          photo: [l, row.top, photoW, rowH],
          name: [x0, row.bottom + 2, x1 - x0, Math.max(10, nameBottom - row.bottom - 2)],
        });
      });
    });
  }

  const invert = bgLum < 110;
  const regions = boxes.map(b => cropForOcr(canvas, ...b.name, invert));
  const { names, ocrFailed } = await recognizeNames(regions, p => onProgress(10 + Math.round(p * 0.9)));

  const cells = boxes.map((b, i) => ({
    name: names[i],
    photo: cropPhoto(canvas, ...b.photo),
    skip: ocrFailed ? false : !names[i],
  }));
  return { cells, ocrFailed };
}

export const Trombinoscope = ({ setView }) => {
  const fileRef = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [imgEl, setImgEl] = useState(null);
  const [isPDF, setIsPDF] = useState(false);
  const [rows, setRows] = useState(5);
  const [cols, setCols] = useState(5);
  const [cells, setCells] = useState([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState(0);
  const [analyzed, setAnalyzed] = useState(false);
  const [editingIdx, setEditingIdx] = useState(null);
  const [editVal, setEditVal] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [manualGrid, setManualGrid] = useState(false);
  const [classes] = useState(() => loadTeacherData().classes || []);
  const [targetClass, setTargetClass] = useState(() => {
    const d = loadTeacherData();
    const cls = d.classes || [];
    if (cls.some(c => c.id === d.activeClassId)) return d.activeClassId;
    return cls.length ? cls[0].id : '__new';
  });
  const [newClassName, setNewClassName] = useState('');

  const handleFileChange = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setManualGrid(false);
    setCells([]);
    setAnalyzed(false);
    setError(null);
    const pdf = f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
    setIsPDF(pdf);
    if (pdf) {
      setPreview(null);
      setImgEl(null);
      setCols(5);
      setRows(5);
    } else {
      const reader = new FileReader();
      reader.onload = (ev) => {
        setPreview(ev.target.result);
        const img = new window.Image();
        img.onload = () => setImgEl(img);
        img.src = ev.target.result;
      };
      reader.readAsDataURL(f);
    }
  };

  const analyze = async () => {
    if (!file) return;
    setAnalyzing(true);
    setAnalyzeProgress(0);
    setCells([]);
    setAnalyzed(false);
    setError(null);
    setNotice(null);

    try {
      if (isPDF) {
        setCells(await parsePDF(file, cols, rows, setAnalyzeProgress));
      } else {
        const { cells: imgCells, ocrFailed } = await parseImage(imgEl, cols, rows, setAnalyzeProgress, manualGrid);
        setCells(imgCells);
        if (ocrFailed) setNotice('La lecture automatique des noms a échoué : saisissez les noms avec le crayon sous chaque photo.');
      }
      setAnalyzed(true);
    } catch (err) {
      console.error('parse error', err);
      if (err.code === 'NO_GRID') {
        setManualGrid(true);
        setError('Les photos n\'ont pas pu être détectées automatiquement. Réglez le nombre de lignes et de colonnes ci-dessous, puis relancez.');
      } else {
        setError('Erreur lors de l\'analyse. Vérifiez le fichier et réessayez.');
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const saveToRoster = () => {
    const data = loadTeacherData();
    let allClasses = data.classes || [];
    let classId = null;
    if (targetClass === '__new') {
      const name = newClassName.trim();
      if (name) {
        classId = generateId();
        allClasses = [...allClasses, { id: classId, name }];
      }
    } else if (targetClass) {
      classId = targetClass;
    }

    const toAdd = cells.filter(c => !c.skip && c.name.trim());
    const newStudents = toAdd
      .map(cell => {
        const existing = data.students.find(
          s => (s.classId || null) === classId && s.name.toLowerCase() === cell.name.trim().toLowerCase()
        );
        if (existing) {
          if (!existing.photo && cell.photo) {
            Object.assign(existing, { photo: cell.photo });
          }
          return null;
        }
        return { id: generateId(), name: cell.name.trim(), photo: cell.photo, aliases: [], sessions: [], classId };
      })
      .filter(Boolean);
    saveTeacherData({
      ...data,
      classes: allClasses,
      activeClassId: classId || data.activeClassId || 'all',
      students: [...newStudents, ...data.students],
    });
    setView('teacher_hub');
  };

  const toggleSkip = (i) => setCells(prev => prev.map((c, idx) => idx === i ? { ...c, skip: !c.skip } : c));
  const startEdit = (i) => { setEditingIdx(i); setEditVal(cells[i].name); };
  const confirmEdit = () => {
    if (editingIdx === null) return;
    setCells(prev => prev.map((c, i) => i === editingIdx ? { ...c, name: editVal, skip: !editVal.trim() } : c));
    setEditingIdx(null);
  };

  const validCount = cells.filter(c => !c.skip && c.name.trim()).length;
  const hasFile = file !== null;

  return (
    <div className="space-y-5 animate-fade-in pb-8">
      <div className="flex items-center gap-2">
        <button onClick={() => setView('teacher_hub')} className="text-slate-400 hover:text-white">
          <ChevronLeft size={22} />
        </button>
        <div>
          <h2 className="text-xl font-bold text-white">Trombinoscope Pronote</h2>
          <p className="text-slate-400 text-sm mt-0.5">Importez le PDF Pronote ou une capture d'écran du trombinoscope.</p>
        </div>
      </div>

      <div
        onClick={() => fileRef.current?.click()}
        className="border-2 border-dashed border-slate-600 hover:border-slate-500 rounded-xl p-6 text-center cursor-pointer transition-all"
      >
        {preview ? (
          <img src={preview} alt="Trombinoscope" className="max-h-48 mx-auto rounded-lg object-contain" />
        ) : isPDF && file ? (
          <div className="flex flex-col items-center gap-2">
            <FileText size={40} className="text-blue-400" />
            <p className="text-slate-200 text-sm font-medium">{file.name}</p>
            <p className="text-slate-500 text-xs">{Math.round(file.size / 1024)} Ko</p>
          </div>
        ) : (
          <>
            <Image size={40} className="text-slate-600 mx-auto mb-2" />
            <p className="text-slate-400 text-sm">Cliquez pour sélectionner le trombinoscope</p>
            <p className="text-slate-500 text-xs mt-1">Export PDF Pronote ou image (JPG, PNG)</p>
          </>
        )}
        <input ref={fileRef} type="file" accept="image/*,.pdf" className="hidden" onChange={handleFileChange} />
      </div>

      {hasFile && !analyzed && (
        <>
          {!isPDF && manualGrid && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-3">
                  <label className="text-slate-400 text-xs font-semibold uppercase block mb-2">Lignes</label>
                  <div className="flex items-center gap-2">
                    <button onClick={() => setRows(r => Math.max(1, r - 1))} className="bg-slate-700 w-8 h-8 rounded-lg text-white font-bold">-</button>
                    <span className="flex-1 text-center text-white font-bold">{rows}</span>
                    <button onClick={() => setRows(r => Math.min(20, r + 1))} className="bg-slate-700 w-8 h-8 rounded-lg text-white font-bold">+</button>
                  </div>
                </div>
                <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-3">
                  <label className="text-slate-400 text-xs font-semibold uppercase block mb-2">Colonnes</label>
                  <div className="flex items-center gap-2">
                    <button onClick={() => setCols(c => Math.max(1, c - 1))} className="bg-slate-700 w-8 h-8 rounded-lg text-white font-bold">-</button>
                    <span className="flex-1 text-center text-white font-bold">{cols}</span>
                    <button onClick={() => setCols(c => Math.min(10, c + 1))} className="bg-slate-700 w-8 h-8 rounded-lg text-white font-bold">+</button>
                  </div>
                </div>
              </div>
              <p className="text-slate-500 text-xs text-center">{rows * cols} élèves attendus</p>
            </>
          )}
          {(isPDF || !manualGrid) && (
            <div className="text-slate-400 text-xs text-center bg-slate-800/40 rounded-xl px-4 py-2">
              Détection automatique de la grille de photos
              {!isPDF && (
                <button onClick={() => setManualGrid(true)} className="block mx-auto mt-1 text-purple-300 hover:text-purple-200 underline underline-offset-2">
                  Régler la grille manuellement
                </button>
              )}
            </div>
          )}
          {!isPDF && manualGrid && (
            <button onClick={() => setManualGrid(false)} className="block mx-auto text-xs text-purple-300 hover:text-purple-200 underline underline-offset-2">
              Revenir à la détection automatique
            </button>
          )}

          {error && <p className="text-red-400 text-sm text-center bg-red-900/20 rounded-xl px-4 py-3">{error}</p>}

          <button
            onClick={analyze}
            disabled={analyzing}
            className="w-full bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white font-bold py-4 rounded-xl flex items-center justify-center gap-2"
          >
            {analyzing ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                {isPDF ? 'Lecture du PDF…' : 'Analyse OCR…'} {analyzeProgress}%
              </>
            ) : (
              <>{isPDF ? 'Lire les noms du PDF' : 'Analyser les noms'}</>
            )}
          </button>
        </>
      )}

      {analyzed && (
        <>
          <div className="text-sm text-slate-300">
            {validCount} élève{validCount !== 1 ? 's' : ''} prêt{validCount !== 1 ? 's' : ''} à importer.
            {' '}Vérifiez et corrigez si nécessaire.
          </div>
          {notice && <p className="text-amber-300 text-xs bg-amber-900/20 rounded-xl px-4 py-3">{notice}</p>}

          <div className="grid grid-cols-3 gap-2">
            {cells.map((cell, i) => (
              <div
                key={i}
                className={`rounded-xl overflow-hidden border transition-all ${
                  cell.skip ? 'opacity-30 border-slate-800' : 'border-slate-700 bg-slate-800/60'
                }`}
              >
                {cell.photo
                  ? <img src={cell.photo} alt="" className="w-full aspect-square object-cover" />
                  : <div className="w-full aspect-square flex items-center justify-center text-white font-black text-3xl" style={{ background: 'linear-gradient(135deg, #6d28d9, #8b5cf6)' }}>
                      {(cell.name || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
                    </div>}
                <div className="px-2 py-1.5">
                  {editingIdx === i ? (
                    <div className="flex gap-1">
                      <input
                        className="flex-1 bg-slate-900 border border-slate-600 rounded text-white text-xs px-1 py-0.5 outline-none min-w-0"
                        value={editVal}
                        onChange={e => setEditVal(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && confirmEdit()}
                        autoFocus
                      />
                      <button onClick={confirmEdit} className="text-emerald-400 shrink-0"><Save size={12} /></button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1">
                      <span className="text-white text-[11px] flex-1 truncate leading-tight">{cell.name || '—'}</span>
                      <button onClick={() => startEdit(i)} className="text-slate-500 hover:text-slate-200 shrink-0"><Edit3 size={10} /></button>
                      <button onClick={() => toggleSkip(i)} className={`shrink-0 ${cell.skip ? 'text-emerald-400' : 'text-red-400/60 hover:text-red-400'}`}>
                        {cell.skip ? <Check size={10} /> : <X size={10} />}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-3 space-y-2">
            <label className="text-slate-400 text-xs font-semibold uppercase block">Importer dans la classe</label>
            <select
              value={targetClass}
              onChange={e => setTargetClass(e.target.value)}
              className="w-full bg-slate-900 border border-slate-600 rounded-lg text-white text-sm px-3 py-2 outline-none"
            >
              {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              <option value="__new">+ Nouvelle classe…</option>
              <option value="">Sans classe</option>
            </select>
            {targetClass === '__new' && (
              <input
                value={newClassName}
                onChange={e => setNewClassName(e.target.value)}
                placeholder="Nom de la classe (ex. 6e B)"
                className="w-full bg-slate-900 border border-slate-600 focus:border-purple-500/50 rounded-lg text-white text-sm px-3 py-2 outline-none"
              />
            )}
          </div>

          <button
            onClick={saveToRoster}
            disabled={validCount === 0}
            className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold py-4 rounded-xl flex items-center justify-center gap-2"
          >
            <Check size={18} /> Importer {validCount} élève{validCount !== 1 ? 's' : ''}
          </button>

          <button
            onClick={() => { setAnalyzed(false); setCells([]); setError(null); }}
            className="w-full text-slate-400 hover:text-slate-200 text-sm py-2"
          >
            Recommencer
          </button>
        </>
      )}
    </div>
  );
};
