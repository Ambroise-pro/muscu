import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export const QRCodeDisplay = ({ data, size = 280, label = null }) => {
  const [dataUrl, setDataUrl] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!data) return;
    setDataUrl(null);
    setError(null);
    QRCode.toDataURL(data, {
      width: size,
      margin: 2,
      errorCorrectionLevel: 'L',
      color: { dark: '#000000', light: '#ffffff' }
    })
      .then(url => setDataUrl(url))
      .catch(err => {
        console.error('QR generation error', err);
        setError('Données trop volumineuses pour un QR code.');
      });
  }, [data, size]);

  if (error) {
    return (
      <div className="flex items-center justify-center bg-red-900/20 border border-red-500/40 rounded-xl p-6 text-red-300 text-sm text-center">
        {error}
      </div>
    );
  }

  if (!dataUrl) {
    return (
      <div
        className="flex items-center justify-center bg-slate-900 rounded-xl"
        style={{ width: size, height: size }}
      >
        <div className="text-slate-500 text-sm">Génération...</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="bg-white p-3 rounded-xl shadow-lg">
        <img src={dataUrl} alt="QR Code" width={size} height={size} className="block" />
      </div>
      {label && <div className="text-xs text-slate-400 text-center">{label}</div>}
    </div>
  );
};
