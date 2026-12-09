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

  // Portrait detection via pixel density (adapted from EPS-BARLETTA/Mon-Carnet-de-bord)
  const pixels = ctx.getImageData(0, 0, W, H).data;
  const dark = new Uint8Array(W * H);
  const rowDark = new Float32Array(H);

  for (let y = 0; y < H; y++) {
    let count = 0;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const off = p * 4;
      if (Math.min(pixels[off], pixels[off + 1], pixels[off + 2]) < 200) {
        dark[p] = 1;
        count++;
      }
    }
    // Nearly-full-width dark rows are borders/dividers — ignore them
    rowDark[y] = count > 0.98 * W ? 0 : count;
  }

  const portraitRowBands = denseBands(rowDark, W * 0.03, Math.max(28, H * 0.04));
  onProgress(70);

  if (!portraitRowBands.length) {
    throw new Error('Aucune photo détectée. Vérifiez que le PDF contient bien les photos des élèves.');
  }

  // For each portrait row band, detect individual columns
  const grid = portraitRowBands.map(([top, bottom]) => {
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

  if (!grid.length) {
    throw new Error('Impossible de détecter les portraits. Essayez en important une image (JPG/PNG).');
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
        photo: cropCanvas(canvas, left, row.top, colW, row.bottom - row.top),
        skip: !name,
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
  const cellW = Math.floor(imgEl.naturalWidth / cols);
  const cellH = Math.floor(imgEl.naturalHeight / rows);
  const photoH = Math.round(cellH * 0.72);
  const nameCanvases = [];
  const photos = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cellW;
      const y = r * cellH;
      nameCanvases.push(cropCellCanvas(imgEl, x, y + photoH, cellW, cellH - photoH));
      photos.push(cropCanvas(imgEl, x, y, cellW, photoH));
    }
  }

  const names = nameCanvases.map(() => '');
  let ocrFailed = false;
  let worker;
  try {
    const { createWorker } = await import('tesseract.js');
    worker = await createWorker();
    await worker.loadLanguage('fra');
    await worker.initialize('fra');
    await worker.setParameters({
      tessedit_char_whitelist:
        'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzÀÂÄÇÈÉÊËÎÏÔÙÛÜàâäçèéêëîïôùûüÿœæŒÆ- '
    });
    for (let i = 0; i < nameCanvases.length; i++) {
      onProgress(Math.round((i / nameCanvases.length) * 100));
      const { data: { text } } = await worker.recognize(nameCanvases[i]);
      names[i] = text.trim().replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
    }
  } catch (err) {
    console.error('ocr error', err);
    ocrFailed = true;
  } finally {
    if (worker) await Promise.resolve(worker.terminate()).catch(() => {});
  }

  const cells = photos.map((photo, i) => ({
    name: names[i],
    photo,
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
        const { cells: imgCells, ocrFailed } = await parseImage(imgEl, cols, rows, setAnalyzeProgress);
        setCells(imgCells);
        if (ocrFailed) setNotice('La lecture automatique des noms a échoué : saisissez les noms avec le crayon sous chaque photo.');
      }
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
          {!isPDF && (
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
          {isPDF && (
            <p className="text-slate-400 text-xs text-center bg-slate-800/40 rounded-xl px-4 py-2">
              Détection automatique de la grille de photos
            </p>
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
