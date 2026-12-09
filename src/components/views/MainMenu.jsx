import {
  Activity, AlertTriangle, Calendar, ChevronRight, Download, History, Upload, QrCode
} from 'lucide-react';

const BACKUP_REMINDER_DAYS = 7;

const SecondaryAction = ({ icon, title, onClick, disabled }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    className={`flex items-center gap-3 bg-slate-800/60 border border-slate-700/60 rounded-xl2 px-4 py-3.5 transition-all text-left w-full ${
      disabled ? 'opacity-40 cursor-not-allowed' : 'hover:bg-slate-800 hover:border-slate-600 active:scale-[0.98]'
    }`}
  >
    <span className="text-slate-400 shrink-0">{icon}</span>
    <span className="text-slate-300 text-sm font-semibold flex-1">{title}</span>
    {!disabled && <ChevronRight size={15} className="text-slate-600 shrink-0" />}
  </button>
);

export const MainMenu = ({ savedRMs, seances = [], setView, onCreateSeance, onExportData, onImportData, lastExportAt, safetyAccepted, onRecoverSessions }) => {
  const locked = !safetyAccepted;
  const rmEntries = Object.entries(savedRMs || {});
  const lastSeance = seances[0];

  const daysSinceExport = lastExportAt
    ? Math.floor((Date.now() - new Date(lastExportAt).getTime()) / (1000 * 60 * 60 * 24))
    : null;
  const backupStale = daysSinceExport === null || daysSinceExport >= BACKUP_REMINDER_DAYS;

  return (
    <div className="space-y-4 animate-fade-in pt-2">

      {/* Stats strip */}
      <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl2 p-4">
        <div className="grid grid-cols-2 divide-x divide-slate-700/60">
          <div className="pr-4">
            <div className="text-slate-400 text-[11px] font-semibold uppercase tracking-wide mb-1">1RM enregistrés</div>
            <div className="text-3xl font-black text-blue-400">{rmEntries.length}</div>
            {rmEntries.length > 0 ? (
              <div className="text-slate-500 text-[11px] mt-0.5 truncate">{rmEntries[rmEntries.length - 1][0]}</div>
            ) : (
              <div className="text-slate-600 text-[11px] mt-0.5">Aucun pour l'instant</div>
            )}
          </div>
          <div className="pl-4">
            <div className="text-slate-400 text-[11px] font-semibold uppercase tracking-wide mb-1">Séances</div>
            <div className="text-3xl font-black text-emerald-400">{seances.length}</div>
            {lastSeance ? (
              <div className="text-slate-500 text-[11px] mt-0.5">
                {new Date(lastSeance.createdAt).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}
              </div>
            ) : (
              <div className="text-slate-600 text-[11px] mt-0.5">Aucune pour l'instant</div>
            )}
          </div>
        </div>
      </div>

      {/* Hero CTA */}
      <button
        onClick={onCreateSeance}
        disabled={locked}
        className={`w-full rounded-xl2 p-5 text-left transition-all shadow-card ${
          locked
            ? 'bg-slate-800/70 border border-slate-700/70 opacity-50 cursor-not-allowed'
            : 'active:scale-[0.99]'
        }`}
        style={!locked ? { background: 'linear-gradient(135deg, #1d4ed8 0%, #2563eb 45%, #0284c7 100%)' } : undefined}
      >
        <div className="flex items-center gap-4">
          <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
            locked ? 'bg-slate-700 text-slate-400' : 'bg-white/15 text-white'
          }`}>
            <Activity size={22} />
          </div>
          <div className="flex-1 min-w-0">
            <div className={`text-xl font-black ${locked ? 'text-slate-400' : 'text-white'}`}>Nouvelle séance</div>
            <div className={`text-sm mt-0.5 ${locked ? 'text-slate-500' : 'text-blue-200/80'}`}>
              Calculer un 1RM · Entraîner
            </div>
          </div>
          {!locked && <ChevronRight size={20} className="text-blue-300/60 shrink-0" />}
        </div>
      </button>

      {/* Secondary actions */}
      <div className="grid gap-2">
        <SecondaryAction
          icon={<Calendar size={18} />}
          title="Historique des séances"
          onClick={() => setView('history')}
          disabled={locked}
        />
        <SecondaryAction
          icon={<QrCode size={18} />}
          title="Récupérer mes séances"
          onClick={onRecoverSessions}
          disabled={locked}
        />
      </div>

      {/* Backup section */}
      <div className={`bg-slate-800/50 border rounded-xl2 p-4 ${
        locked ? 'opacity-50 border-slate-700/50' : backupStale ? 'border-amber-600/50' : 'border-slate-700/50'
      }`}>
        <div className="text-sm font-bold text-white mb-1">Sauvegarde &amp; restauration</div>
        <p className="text-slate-400 text-xs mb-3">
          Exportez un fichier et importez-le sur une autre tablette (ajout sans écraser).
        </p>

        {!locked && (
          <div className={`flex items-start gap-2 text-xs rounded-lg px-3 py-2 mb-3 ${
            backupStale
              ? 'bg-amber-900/30 border border-amber-600/40 text-amber-200'
              : 'bg-slate-900/50 text-slate-400'
          }`}>
            {backupStale && <AlertTriangle size={13} className="mt-0.5 shrink-0" />}
            {lastExportAt ? (
              <span>
                Dernière sauvegarde le {new Date(lastExportAt).toLocaleDateString('fr-FR')}
                {backupStale && ' — pensez à en refaire une.'}
              </span>
            ) : (
              <span>Aucune sauvegarde effectuée — pensez à exporter avant le prochain cours.</span>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={onExportData}
            disabled={locked}
            className={`flex items-center justify-center gap-1.5 bg-slate-900 border border-slate-700 rounded-lg py-2.5 text-sm font-bold text-slate-200 transition-colors ${
              locked ? 'cursor-not-allowed' : 'hover:bg-slate-800 hover:border-slate-600'
            }`}
          >
            <Download size={14} /> Exporter
          </button>
          <button
            onClick={onImportData}
            disabled={locked}
            className={`flex items-center justify-center gap-1.5 bg-accent rounded-lg py-2.5 text-sm font-bold text-white transition-colors ${
              locked ? 'opacity-60 cursor-not-allowed' : 'hover:bg-accent-dark'
            }`}
          >
            <Upload size={14} /> Importer
          </button>
        </div>
      </div>

      {rmEntries.length === 0 && seances.length === 0 && !locked && (
        <div className="flex items-start gap-2 text-slate-500 text-xs px-1">
          <History size={14} className="mt-0.5 shrink-0" />
          Aucune donnée pour l'instant : lancez une nouvelle séance pour commencer.
        </div>
      )}
    </div>
  );
};
