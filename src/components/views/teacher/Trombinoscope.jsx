import { useState, useRef } from 'react';
import { ChevronLeft, Image, Loader2, Check, X, Edit3, Save, FileText } from 'lucide-react';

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

function cropCanvas(canvas, x, y, w, h) {
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  out.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, w, h);
  return out.toDataURL('image/jpeg', 0.7);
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

async function parsePDF(file, cols, rows, onProgress) {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs';

  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 2.0 });
  const W = viewport.width;
  const H = viewport.height;

  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
  onProgress(40);

  const textContent = await page.getTextContent();
  onProgress(65);

  // Map every text item to canvas coordinates
  const items = textContent.items
    .filter(item => item.str && item.str.trim().length > 1)
    .map(item => {
      const [cx, cy] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
      return { str: item.str.trim(), cx, cy };
    });

  // ── Step 1: cluster items by Y to find horizontal text bands ──────────────
  const yThresh = H / rows / 2.5;
  const yBands = clusterByCoord(items, i => i.cy, yThresh)
    .sort((a, b) => clusterCenter(a, i => i.cy) - clusterCenter(b, i => i.cy));

  // ── Step 2: keep only student name bands ──────────────────────────────────
  // A student name band must:
  //   1. Span > 40% of page width (spread across columns)
  //   2. Have ≥2 items that look like names: letters/hyphens/spaces only, no digits
  //      → filters out header rows with dates, URLs, version strings, etc.
  //   3. Those name-like items must form at least 2 distinct x-groups (columns)
  const isNameLike = s => s.length >= 2 && /^[A-Za-zÀ-ÿ'’\-\s]+$/.test(s.trim());

  const nameRowBands = yBands.filter(band => {
    const xs = band.map(i => i.cx);
    if (xs.length < 2) return false;
    if ((Math.max(...xs) - Math.min(...xs)) <= W * 0.4) return false;
    const nameLike = band.filter(i => isNameLike(i.str));
    if (nameLike.length < 2) return false;
    const xGroups = clusterByCoord(nameLike, i => i.cx, W / cols / 2);
    return xGroups.length >= 2;
  }).slice(0, rows);

  // ── Step 3: derive cell Y boundaries from name band positions ─────────────
  //    The name text sits at the BOTTOM of each cell.
  //    We use the top of each name band as the bottom of the photo area.
  //    The photo area starts where the previous band ended (or the top margin).

  // For each band, minimum cy in the band ≈ top edge of the text block
  const bandTopY = nameRowBands.map(band => Math.min(...band.map(i => i.cy)));
  // mean cy of band ≈ baseline of the text
  const bandMidY = nameRowBands.map(band => clusterCenter(band, i => i.cy));

  // Estimate cell height from spacing between name bands
  let cellH;
  if (nameRowBands.length >= 2) {
    const spacings = [];
    for (let i = 1; i < bandMidY.length; i++) spacings.push(bandMidY[i] - bandMidY[i - 1]);
    cellH = spacings.reduce((s, v) => s + v, 0) / spacings.length;
  } else {
    cellH = H / rows; // fallback
  }

  // Top of first row = top of first name band minus (cellH minus name text height)
  // Name occupies ~18% of cell, so photo occupies ~82%
  const nameAreaH = cellH * 0.18;
  const photoH = cellH - nameAreaH;

  // ── Step 4: derive cell X boundaries ──────────────────────────────────────
  //    Use name-like items from all student bands to find column x-centers
  const allNameItems = nameRowBands.flat().filter(i => isNameLike(i.str));
  const xThresh = W / cols / 2;
  const xClusters = clusterByCoord(allNameItems, i => i.cx, xThresh)
    .sort((a, b) => clusterCenter(a, i => i.cx) - clusterCenter(b, i => i.cx))
    .slice(0, cols);

  // Build column left edges from x-cluster centers
  const colCenters = xClusters.map(cl => clusterCenter(cl, i => i.cx));
  // Estimate column width
  let colW;
  if (colCenters.length >= 2) {
    const diffs = [];
    for (let i = 1; i < colCenters.length; i++) diffs.push(colCenters[i] - colCenters[i - 1]);
    colW = diffs.reduce((s, v) => s + v, 0) / diffs.length;
  } else {
    colW = W / cols;
  }
  const colLefts = colCenters.map(cx => Math.max(0, cx - colW * 0.5));

  // ── Step 5: build cells ───────────────────────────────────────────────────
  const cells = [];

  for (let r = 0; r < nameRowBands.length; r++) {
    const band = nameRowBands[r];
    const photoTop = bandTopY[r] - photoH;

    // For each column, find the name text closest to that column's center
    for (let c = 0; c < cols; c++) {
      const cx = colCenters[c] ?? (c + 0.5) * colW;
      const left = colLefts[c] ?? c * colW;
      const width = colW;

      // Find name-like text items in this column+row band
      const colItems = band
        .filter(i => Math.abs(i.cx - cx) < colW * 0.6 && isNameLike(i.str))
        .sort((a, b) => a.cy - b.cy);

      const name = colItems.map(i => i.str).join(' ').trim();

      cells.push({
        name,
        photo: cropCanvas(canvas, left, Math.max(0, photoTop), width, photoH),
        skip: !name
      });
    }
  }

  onProgress(100);
  return cells;
}

function cropCellCanvas(img, x, y, w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(img, x, y, w, h, 0, 0, w, h);
  return c;
}

async function parseImage(imgEl, cols, rows, onProgress) {
  const { createWorker } = await import('tesseract.js');
  const cellW = Math.floor(imgEl.naturalWidth / cols);
  const cellH = Math.floor(imgEl.naturalHeight / rows);
  const nameCanvases = [];
  const photos = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cellW;
      const y = r * cellH;
      const nameY = y + Math.round(cellH * 0.72);
      nameCanvases.push(cropCellCanvas(imgEl, x, nameY, cellW, cellH - Math.round(cellH * 0.72)));
      photos.push(cropPhotoFromCanvas(imgEl, x, y, cellW, cellH));
    }
  }

  let worker;
  try {
    worker = await createWorker('fra');
    await worker.setParameters({
      tessedit_char_whitelist:
        'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzÀÂÄÇÈÉÊËÎÏÔÙÛÜàâäçèéêëîïôùûüÿœæŒÆ- '
    });
    const cells = [];
    for (let i = 0; i < nameCanvases.length; i++) {
      onProgress(Math.round((i / nameCanvases.length) * 100));
      const { data: { text } } = await worker.recognize(nameCanvases[i]);
      const name = text.trim().replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
      cells.push({ name, photo: photos[i], skip: !name });
    }
    return cells;
  } finally {
    if (worker) await worker.terminate().catch(() => {});
  }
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

  const handleFileChange = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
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

    try {
      let result;
      if (isPDF) {
        result = await parsePDF(file, cols, rows, setAnalyzeProgress);
      } else {
        result = await parseImage(imgEl, cols, rows, setAnalyzeProgress);
      }
      setCells(result);
      setAnalyzed(true);
    } catch (err) {
      console.error('parse error', err);
      setError('Erreur lors de l\'analyse. Vérifiez le fichier et réessayez.');
    } finally {
      setAnalyzing(false);
    }
  };

  const saveToRoster = () => {
    const data = loadTeacherData();
    const toAdd = cells.filter(c => !c.skip && c.name.trim());
    const newStudents = toAdd
      .map(cell => {
        const existing = data.students.find(
          s => s.name.toLowerCase() === cell.name.trim().toLowerCase()
        );
        if (existing) {
          if (!existing.photo && cell.photo) {
            Object.assign(existing, { photo: cell.photo });
          }
          return null;
        }
        return { id: generateId(), name: cell.name.trim(), photo: cell.photo, aliases: [], sessions: [] };
      })
      .filter(Boolean);
    saveTeacherData({ ...data, students: [...newStudents, ...data.students] });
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
          <p className="text-slate-400 text-sm mt-0.5">Importez le PDF Pronote pour créer la liste.</p>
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

          <div className="grid grid-cols-3 gap-2">
            {cells.map((cell, i) => (
              <div
                key={i}
                className={`rounded-xl overflow-hidden border transition-all ${
                  cell.skip ? 'opacity-30 border-slate-800' : 'border-slate-700 bg-slate-800/60'
                }`}
              >
                <img src={cell.photo} alt="" className="w-full aspect-square object-cover" />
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
