import { useState, useRef } from 'react';
import { Camera, Check, X } from 'lucide-react';

function resizePhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = reject;
      img.onload = () => {
        const size = Math.min(img.naturalWidth, img.naturalHeight);
        const out = document.createElement('canvas');
        out.width = 160; out.height = 160;
        out.getContext('2d').drawImage(
          img, (img.naturalWidth - size) / 2, (img.naturalHeight - size) / 2, size, size, 0, 0, 160, 160
        );
        resolve(out.toDataURL('image/jpeg', 0.8));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export const StudentEditForm = ({ student, classes = [], onSave, onCancel }) => {
  const [name, setName] = useState(student.name);
  const [photo, setPhoto] = useState(student.photo || null);
  const [classId, setClassId] = useState(student.classId || '');
  const photoRef = useRef(null);

  const pickPhoto = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try { setPhoto(await resizePhoto(f)); } catch { /* unreadable image */ }
  };

  const save = () => {
    if (!name.trim()) return;
    onSave({ name: name.trim(), photo, classId: classId || null });
  };

  return (
    <div className="bg-slate-800/70 border border-purple-500/30 rounded-xl2 p-4 space-y-3">
      <div className="flex items-center gap-3">
        <button
          onClick={() => photoRef.current?.click()}
          className="relative w-16 h-16 rounded-2xl overflow-hidden shrink-0 bg-slate-700 flex items-center justify-center"
        >
          {photo
            ? <img src={photo} className="w-full h-full object-cover" alt="" />
            : <Camera size={22} className="text-slate-400" />}
          <span className="absolute bottom-0 inset-x-0 bg-black/50 text-[9px] text-white py-0.5">Changer</span>
        </button>
        <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={pickPhoto} />
        <input
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && save()}
          placeholder="Nom de l'élève"
          autoFocus
          className="flex-1 min-w-0 bg-slate-900 border border-slate-600 focus:border-purple-500/50 rounded-lg text-white px-3 py-2 outline-none"
        />
      </div>
      {classes.length > 0 && (
        <select
          value={classId}
          onChange={e => setClassId(e.target.value)}
          className="w-full bg-slate-900 border border-slate-600 rounded-lg text-white text-sm px-3 py-2 outline-none"
        >
          <option value="">Sans classe</option>
          {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      )}
      {photo && (
        <button onClick={() => setPhoto(null)} className="text-xs text-red-400/80 hover:text-red-400">
          Retirer la photo
        </button>
      )}
      <div className="flex gap-2">
        <button onClick={onCancel} className="flex-1 flex items-center justify-center gap-1.5 bg-slate-700 text-slate-200 font-bold py-2.5 rounded-lg text-sm">
          <X size={14} /> Annuler
        </button>
        <button onClick={save} disabled={!name.trim()} className="flex-1 flex items-center justify-center gap-1.5 bg-emerald-600 disabled:opacity-50 text-white font-bold py-2.5 rounded-lg text-sm">
          <Check size={14} /> Enregistrer
        </button>
      </div>
    </div>
  );
};
