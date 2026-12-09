import { useMemo } from 'react';
import { QrCode, ChevronRight } from 'lucide-react';
import { QRCodeDisplay } from '../ui/QRCodeDisplay';
import { encodeSession } from '../../utils/qrData';

export const StudentQR = ({ profile, seance, onDone }) => {
  const qrData = useMemo(() => {
    if (!profile || !seance) return null;
    return encodeSession(profile, seance);
  }, [profile, seance]);

  const exerciseCount = seance?.workout?.items?.length || 0;
  const rmCount = seance?.rmCalcs?.length || 0;
  const completedAt = seance?.workout?.completedAt || seance?.createdAt;

  return (
    <div className="space-y-5 animate-fade-in pb-8">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <QrCode size={22} className="text-blue-400" />
          <h2 className="text-2xl font-bold text-white">QR Professeur</h2>
        </div>
        <p className="text-slate-400 text-sm">
          Montrez ce QR code à votre professeur pour qu'il scanne votre séance du jour.
        </p>
      </div>

      {/* Session summary */}
      <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl px-4 py-3">
        <div className="text-slate-400 text-xs font-semibold uppercase tracking-wide mb-2">Contenu de la séance</div>
        <div className="flex items-center justify-between text-sm mb-1">
          <span className="text-white font-semibold">{profile?.name}</span>
          {completedAt && (
            <span className="text-slate-400 text-xs">
              {new Date(completedAt).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' })}
            </span>
          )}
        </div>
        <div className="text-slate-500 text-xs space-y-0.5">
          {rmCount > 0 && <div>· {rmCount} calcul{rmCount > 1 ? 's' : ''} 1RM</div>}
          {exerciseCount > 0 && (
            <div>
              · {exerciseCount} exercice{exerciseCount !== 1 ? 's' : ''}
              {seance?.workout?.settings?.goal && ` (${
                { volume: 'Volume', tonification: 'Tonification', puissance: 'Puissance' }[seance.workout.settings.goal] || ''
              })`}
            </div>
          )}
          {seance?.bilan && <div>· Bilan de séance inclus</div>}
        </div>
      </div>

      {/* QR Code */}
      <div className="flex justify-center">
        {qrData ? (
          <QRCodeDisplay data={qrData} size={Math.min(320, typeof window !== 'undefined' ? window.innerWidth - 48 : 320)} />
        ) : (
          <div className="text-slate-500 text-sm py-10">Génération du QR en cours…</div>
        )}
      </div>

      <div className="text-center text-slate-500 text-xs px-4">
        Gardez cet écran allumé pendant que le professeur scanne.
      </div>

      <button
        onClick={onDone}
        className="w-full flex items-center justify-center gap-2 bg-slate-700 hover:bg-slate-600 text-white font-bold py-4 rounded-xl"
      >
        Terminer <ChevronRight size={18} />
      </button>
    </div>
  );
};
