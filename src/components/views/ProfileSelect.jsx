import { useState } from 'react';
import { ChevronRight, Edit2, GraduationCap, Plus, Trash2, Upload, User } from 'lucide-react';
import { Card } from '../ui/Card';
import { ConfirmDialog } from '../ui/ConfirmDialog';

export const ProfileSelect = ({ profiles = [], onSelect, onCreate, onRename, onDelete, onImportProfile, onTeacherMode }) => {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState(null);

  const ordered = [...profiles].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

  const submitCreate = () => {
    if (!newName.trim()) return;
    onCreate(newName.trim());
    setNewName('');
    setCreating(false);
  };

  const startRename = (profile) => {
    setRenamingId(profile.id);
    setRenameValue(profile.name);
  };

  const submitRename = (id) => {
    if (!renameValue.trim()) return;
    onRename(id, renameValue.trim());
    setRenamingId(null);
  };

  return (
    <div className="space-y-6 animate-fade-in pt-6">
      <div className="text-center space-y-1">
        <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-lg" style={{ background: 'linear-gradient(135deg, #2563eb, #0ea5e9)' }}>
          <User size={28} className="text-white" />
        </div>
        <h1 className="text-2xl font-black text-white">Qui es-tu ?</h1>
        <p className="text-slate-400 text-sm">Choisis ton profil pour retrouver tes séances.</p>
      </div>

      <div className="grid gap-3">
        {ordered.map((profile) => (
          <Card key={profile.id}>
            {renamingId === profile.id ? (
              <div className="flex gap-2">
                <input
                  autoFocus
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && submitRename(profile.id)}
                  className="flex-1 bg-slate-900 border border-slate-700 rounded-lg p-2 text-white outline-none"
                />
                <button onClick={() => submitRename(profile.id)} className="bg-accent text-white rounded-lg px-3 text-sm font-bold">
                  OK
                </button>
                <button onClick={() => setRenamingId(null)} className="text-slate-400 px-2 text-sm">
                  Annuler
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <button onClick={() => onSelect(profile.id)} className="flex-1 flex items-center gap-3 text-left min-w-0">
                  <span className="w-11 h-11 rounded-xl flex items-center justify-center font-black text-lg uppercase shrink-0 text-white" style={{ background: 'linear-gradient(135deg, #2563eb, #0ea5e9)' }}>
                    {profile.name.charAt(0)}
                  </span>
                  <span className="font-bold text-white flex-1 truncate">{profile.name}</span>
                  <ChevronRight size={16} className="text-slate-600 shrink-0" />
                </button>
                <div className="flex items-center gap-0.5 pl-1 border-l border-slate-700/60 ml-1">
                  <button
                    onClick={() => startRename(profile)}
                    className="text-slate-500 hover:text-slate-300 p-2 rounded-lg hover:bg-slate-700/50 transition-colors"
                    aria-label={`Renommer ${profile.name}`}
                  >
                    <Edit2 size={15} />
                  </button>
                  <button
                    onClick={() => setPendingDeleteId(profile.id)}
                    className="text-slate-500 hover:text-red-400 p-2 rounded-lg hover:bg-red-900/20 transition-colors"
                    aria-label={`Supprimer ${profile.name}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            )}
          </Card>
        ))}
      </div>

      {creating ? (
        <Card>
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submitCreate()}
            placeholder="Prénom"
            className="w-full bg-slate-900 border border-slate-700 rounded-lg p-3 text-white outline-none"
          />
          <div className="grid grid-cols-2 gap-2 mt-3">
            <button
              onClick={() => { setCreating(false); setNewName(''); }}
              className="border border-slate-600 text-slate-300 hover:bg-slate-800 rounded-lg py-2.5 text-sm font-bold"
            >
              Annuler
            </button>
            <button
              onClick={submitCreate}
              className="bg-accent hover:bg-accent-dark text-white rounded-lg py-2.5 text-sm font-bold"
            >
              Créer
            </button>
          </div>
        </Card>
      ) : (
        <button
          onClick={() => setCreating(true)}
          className="w-full flex items-center justify-center gap-2 border border-dashed border-slate-600 text-slate-300 hover:border-accent hover:text-accent rounded-xl2 py-4 font-bold transition-colors"
        >
          <Plus size={18} /> Nouveau profil
        </button>
      )}

      {onImportProfile && (
        <div className="text-center pt-2">
          <button
            onClick={onImportProfile}
            className="inline-flex items-center gap-1.5 text-slate-400 hover:text-accent text-sm font-semibold"
          >
            <Upload size={14} /> Tablette oubliée ? Importer mon profil
          </button>
        </div>
      )}

      {onTeacherMode && (
        <div className="pt-2">
          <button
            onClick={onTeacherMode}
            className="w-full flex items-center justify-center gap-2 bg-slate-800/40 border border-slate-700/40 hover:border-blue-500/40 hover:bg-slate-800/60 rounded-xl2 py-3 text-blue-400/80 hover:text-blue-300 text-sm font-semibold transition-colors"
          >
            <GraduationCap size={16} />
            Espace enseignant
          </button>
        </div>
      )}

      {pendingDeleteId !== null && (
        <ConfirmDialog
          title="Supprimer ce profil ?"
          message="Toutes ses données (calculs 1RM, séances) seront définitivement supprimées."
          onConfirm={() => {
            onDelete(pendingDeleteId);
            setPendingDeleteId(null);
          }}
          onCancel={() => setPendingDeleteId(null)}
        />
      )}
    </div>
  );
};
