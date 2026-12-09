import { useState, useRef } from 'react';
import { ChevronLeft, Image, Loader2, Check, X, Edit3, Save } from 'lucide-react';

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

function cropCell(image, x, y, cellW, cellH) {
  const canvas = document.createElement('canvas');
  canvas.width = cellW;
  canvas.height = cellH;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, x, y, cellW, cellH, 0, 0, cellW, cellH);
  return canvas;
}

function cropPhoto(image, x, y, cellW, cellH) {
  const photoH = Math.round(cellH * 0.72);
  const canvas = document.createElement('canvas');
  canvas.width = cellW;
  canvas.height = photoH;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, x, y, cellW, photoH, 0, 0, cellW, photoH);
  return canvas.toDataURL('image/jpeg', 0.7);
}

async function ocrCells(canvases, onProgress) {
  // Lazy-load Tesseract.js
  const { createWorker } = await import('tesseract.js');
  let worker;
  try {
    worker = await createWorker('fra');
    await worker.setParameters({
      tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzÀÂÄÇÈÉÊËÎÏÔÙÛÜàâäçèéêëîïôùûüÿœæŒÆ- '
    });
    const results = [];
    for (let i = 0; i < canvases.length; i++) {
      onProgress(i, canvases.length);
      const { data: { text } } = await worker.recognize(canvases[i]);
      results.push(text.trim().replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim());
    }
    return results;
  } finally {
    if (worker) await worker.terminate().catch(() => {});
  }
}

export const Trombinoscope = ({ setView }) => {
  const fileRef = useRef(null);
  const [imgSrc, setImgSrc] = useState(null);
  const [imgEl, setImgEl] = useState(null);
  const [rows, setRows] = useState(5);
  const [cols, setCols] = useState(4);
  const [cells, setCells] = useState([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState(0);
  const [analyzed, setAnalyzed] = useState(false);
  const [editingIdx, setEditingIdx] = useState(null);
  const [editVal, setEditVal] = useState('');

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const src = ev.target.result;
      setImgSrc(src);
      setCells([]);
      setAnalyzed(false);
      const img = new window.Image();
      img.onload = () => setImgEl(img);
      img.src = src;
    };
    reader.readAsDataURL(file);
  };

  const analyze = async () => {
    if (!imgEl) return;
    setAnalyzing(true);
    setAnalyzeProgress(0);
    setCells([]);
    setAnalyzed(false);

    try {
      const cellW = Math.floor(imgEl.naturalWidth / cols);
      const cellH = Math.floor(imgEl.naturalHeight / rows);
      const nameCanvases = [];
      const photoDataUrls = [];

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * cellW;
          const y = r * cellH;
          // Name region = bottom 28% of cell
          const nameY = y + Math.round(cellH * 0.72);
          const nameH = cellH - Math.round(cellH * 0.72);
          const nameCanvas = cropCell(imgEl, x, nameY, cellW, nameH);
          nameCanvases.push(nameCanvas);
          photoDataUrls.push(cropPhoto(imgEl, x, y, cellW, cellH));
        }
      }

      const names = await ocrCells(nameCanvases, (i, total) => {
        setAnalyzeProgress(Math.round((i / total) * 100));
      });

      const result = names.map((name, i) => ({
        name: name || '',
        photo: photoDataUrls[i],
        skip: !name
      }));

      setCells(result);
      setAnalyzed(true);
    } catch (err) {
      console.error('OCR error', err);
      // Fallback: just use the photos without OCR names
      const cellW = Math.floor(imgEl.naturalWidth / cols);
      const cellH = Math.floor(imgEl.naturalHeight / rows);
      const result = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          result.push({ name: '', photo: cropPhoto(imgEl, c * cellW, r * cellH, cellW, cellH), skip: false });
        }
      }
      setCells(result);
      setAnalyzed(true);
      alert("L'OCR n'a pas fonctionné. Entrez les noms manuellement.");
    } finally {
      setAnalyzing(false);
    }
  };

  const saveToRoster = () => {
    const data = loadTeacherData();
    const existing = data.students;
    const toAdd = cells.filter(c => !c.skip && c.name.trim());

    const newStudents = toAdd.map(cell => {
      const existingStudent = existing.find(
        s => s.name.toLowerCase() === cell.name.trim().toLowerCase()
      );
      if (existingStudent) {
        // Update photo if missing
        if (!existingStudent.photo && cell.photo) {
          return { ...existingStudent, photo: cell.photo };
        }
        return null; // skip, already exists
      }
      return {
        id: generateId(),
        name: cell.name.trim(),
        photo: cell.photo,
        aliases: [],
        sessions: []
      };
    }).filter(Boolean);

    const updatedExisting = existing.map(s => {
      const updated = toAdd.find(c => s.name.toLowerCase() === c.name.trim().toLowerCase());
      if (updated && !s.photo && updated.photo) {
        return { ...s, photo: updated.photo };
      }
      return s;
    });

    saveTeacherData({ ...data, students: [...newStudents, ...updatedExisting] });
    setView('teacher_hub');
  };

  const toggleSkip = (i) => {
    setCells(prev => prev.map((c, idx) => idx === i ? { ...c, skip: !c.skip } : c));
  };

  const startEdit = (i) => {
    setEditingIdx(i);
    setEditVal(cells[i].name);
  };

  const confirmEdit = () => {
    if (editingIdx === null) return;
    setCells(prev => prev.map((c, i) => i === editingIdx ? { ...c, name: editVal } : c));
    setEditingIdx(null);
  };

  const validCount = cells.filter(c => !c.skip && c.name.trim()).length;

  return (
    <div className="space-y-5 animate-fade-in pb-8">
      <div className="flex items-center gap-2">
        <button onClick={() => setView('teacher_hub')} className="text-slate-400 hover:text-white">
          <ChevronLeft size={22} />
        </button>
        <div>
          <h2 className="text-xl font-bold text-white">Trombinoscope Pronote</h2>
          <p className="text-slate-400 text-sm mt-0.5">Importez la photo de classe pour créer la liste.</p>
        </div>
      </div>

      {/* File upload */}
      <div
        onClick={() => fileRef.current?.click()}
        className="border-2 border-dashed border-slate-600 hover:border-slate-500 rounded-xl p-6 text-center cursor-pointer transition-all"
      >
        {imgSrc ? (
          <img src={imgSrc} alt="Trombinoscope" className="max-h-48 mx-auto rounded-lg object-contain" />
        ) : (
          <>
            <Image size={40} className="text-slate-600 mx-auto mb-2" />
            <p className="text-slate-400 text-sm">Cliquez pour sélectionner une photo de classe</p>
            <p className="text-slate-600 text-xs mt-1">Screenshot ou export Pronote (JPG, PNG)</p>
          </>
        )}
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
      </div>

      {imgSrc && !analyzed && (
        <>
          {/* Grid settings */}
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

          <button
            onClick={analyze}
            disabled={analyzing}
            className="w-full bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white font-bold py-4 rounded-xl flex items-center justify-center gap-2"
          >
            {analyzing ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                Analyse OCR… {analyzeProgress}%
              </>
            ) : (
              <>Analyser les noms</>
            )}
          </button>
        </>
      )}

      {/* Results */}
      {analyzed && (
        <>
          <div className="text-sm text-slate-300">
            {validCount} élève{validCount !== 1 ? 's' : ''} prêt{validCount !== 1 ? 's' : ''} à importer.
            Vérifiez et corrigez les noms si nécessaire.
          </div>

          <div className="grid grid-cols-3 gap-2">
            {cells.map((cell, i) => (
              <div
                key={i}
                className={`rounded-xl overflow-hidden border transition-all ${
                  cell.skip
                    ? 'opacity-30 border-slate-800'
                    : 'border-slate-700 bg-slate-800/60'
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
            onClick={() => { setAnalyzed(false); setCells([]); }}
            className="w-full text-slate-400 hover:text-slate-200 text-sm py-2"
          >
            Recommencer
          </button>
        </>
      )}
    </div>
  );
};
