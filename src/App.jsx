import { useState, useEffect, useRef } from 'react';
import { Dumbbell, PersonStanding, Plus, Shield, User } from 'lucide-react';
import { SAFETY_TITLE, SAFETY_SECTIONS, SAFETY_SECTION_ICONS, SAFETY_SUBSECTION_ICONS } from './constants/safety';
import { ProfileSelect } from './components/views/ProfileSelect';
import { MainMenu } from './components/views/MainMenu';
import { SessionHub } from './components/views/SessionHub';
import { RMCalculator } from './components/views/RMCalculator';
import { SessionBuilder } from './components/views/SessionBuilder';
import { ActiveSessionPlayer } from './components/views/ActiveSessionPlayer';
import { SessionHistory } from './components/views/SessionHistory';
import { SessionBilan } from './components/views/SessionBilan';
import { StudentQR } from './components/views/StudentQR';
import { StudentRecoveryScan } from './components/views/StudentRecoveryScan';
import { decodeHistoryPayload } from './utils/qrData';
import { TeacherHub } from './components/views/teacher/TeacherHub';
import { TeacherStudentDetail } from './components/views/teacher/TeacherStudentDetail';
import { RecoveryQR } from './components/views/teacher/RecoveryQR';
import { Trombinoscope } from './components/views/teacher/Trombinoscope';
import { isEmbedded } from './utils/carnetLink';

const DEFAULT_WORKOUT_SETTINGS = { goal: 'volume', restTime: 90 };
const PROFILE_DATA_SUFFIXES = ['rms', 'seances', 'last_export', 'safety_ack'];

export default function App() {
  const [profiles, setProfiles] = useState(() => {
    try {
      const stored = localStorage.getItem('muscu_profiles');
      return stored ? JSON.parse(stored) : [];
    } catch (e) {
      return [];
    }
  });

  const [activeProfileId, setActiveProfileId] = useState(() => {
    try {
      const stored = localStorage.getItem('muscu_active_profile');
      if (!stored) return null;
      const id = Number(stored);
      const stillExists = (() => {
        try {
          const list = JSON.parse(localStorage.getItem('muscu_profiles') || '[]');
          return list.some((p) => p.id === id);
        } catch (e) {
          return false;
        }
      })();
      return stillExists ? id : null;
    } catch (e) {
      return null;
    }
  });

  const profileKey = (name, id = activeProfileId) => `muscu_${name}_${id}`;

  const [view, setView] = useState(() => (isEmbedded() ? 'teacher_hub' : activeProfileId ? 'menu' : 'profile_select'));
  const readRecoveryHash = () => {
    try {
      const m = window.location.hash.match(/^#recup=(.+)$/);
      if (!m) return null;
      const decoded = decodeHistoryPayload(m[1]);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      return decoded;
    } catch { return null; }
  };
  const [pendingRecovery, setPendingRecovery] = useState(readRecoveryHash);
  useEffect(() => {
    const onHash = () => { const d = readRecoveryHash(); if (d) setPendingRecovery(d); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    if (pendingRecovery && activeProfileId && view === 'menu') setView('student_recovery_scan');
  }, [pendingRecovery, activeProfileId, view]);
  const [savedRMs, setSavedRMs] = useState(() => {
    if (!activeProfileId) return {};
    try {
      const stored = localStorage.getItem(profileKey('rms'));
      return stored ? JSON.parse(stored) : {};
    } catch (e) {
      return {};
    }
  });
  const [seances, setSeances] = useState(() => {
    if (!activeProfileId) return [];
    try {
      const stored = localStorage.getItem(profileKey('seances'));
      return stored ? JSON.parse(stored) : [];
    } catch (e) {
      return [];
    }
  });
  const [lastExportAt, setLastExportAt] = useState(() => {
    if (!activeProfileId) return null;
    try {
      return localStorage.getItem(profileKey('last_export'));
    } catch (e) {
      return null;
    }
  });
  const [safetyAccepted, setSafetyAccepted] = useState(() => {
    if (!activeProfileId) return false;
    try {
      return localStorage.getItem(profileKey('safety_ack')) === '1';
    } catch (e) {
      return false;
    }
  });

  const [activeSeanceId, setActiveSeanceId] = useState(null);
  const [teacherStudentId, setTeacherStudentId] = useState(null);
  const [teacherRecoveryStudentId, setTeacherRecoveryStudentId] = useState(null);
  const [toast, setToast] = useState(null);
  const [showGroupsPopup, setShowGroupsPopup] = useState(false);
  const [showSafetyPopup, setShowSafetyPopup] = useState(false);
  const fileInputRef = useRef(null);
  const newProfileFileInputRef = useRef(null);
  const seanceFileInputRef = useRef(null);

  useEffect(() => {
    if (activeProfileId && !safetyAccepted) setShowSafetyPopup(true);
  }, [activeProfileId, safetyAccepted]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  // --- Profils ---

  const persistProfiles = (next) => {
    setProfiles(next);
    localStorage.setItem('muscu_profiles', JSON.stringify(next));
  };

  const loadProfileData = (id) => {
    try {
      const rms = localStorage.getItem(profileKey('rms', id));
      setSavedRMs(rms ? JSON.parse(rms) : {});
      const seancesStored = localStorage.getItem(profileKey('seances', id));
      setSeances(seancesStored ? JSON.parse(seancesStored) : []);
      setLastExportAt(localStorage.getItem(profileKey('last_export', id)));
      setSafetyAccepted(localStorage.getItem(profileKey('safety_ack', id)) === '1');
    } catch (e) {
      console.error("Erreur lecture profil", e);
    }
    setActiveSeanceId(null);
  };

  const selectProfile = (id) => {
    setActiveProfileId(id);
    localStorage.setItem('muscu_active_profile', String(id));
    loadProfileData(id);
    setView('menu');
  };

  const createProfile = (name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const newProfile = { id: Date.now(), name: trimmed, createdAt: new Date().toISOString() };
    persistProfiles([...profiles, newProfile]);
    selectProfile(newProfile.id);
  };

  const renameProfile = (id, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    persistProfiles(profiles.map((p) => (p.id === id ? { ...p, name: trimmed } : p)));
  };

  const clearActiveProfileState = () => {
    setActiveProfileId(null);
    localStorage.removeItem('muscu_active_profile');
    setSavedRMs({});
    setSeances([]);
    setLastExportAt(null);
    setSafetyAccepted(false);
    setActiveSeanceId(null);
  };

  const deleteProfile = (id) => {
    persistProfiles(profiles.filter((p) => p.id !== id));
    PROFILE_DATA_SUFFIXES.forEach((suffix) => {
      localStorage.removeItem(profileKey(suffix, id));
    });
    if (activeProfileId === id) {
      clearActiveProfileState();
      setView('profile_select');
    }
  };

  const switchProfile = () => {
    clearActiveProfileState();
    setView('profile_select');
  };

  // --- Séances ---

  const persistSeances = (next) => {
    setSeances(next);
    localStorage.setItem(profileKey('seances'), JSON.stringify(next));
  };

  const updateSeance = (id, updaterFn) => {
    setSeances((prev) => {
      const next = prev.map((s) => (s.id === id ? updaterFn(s) : s));
      localStorage.setItem(profileKey('seances'), JSON.stringify(next));
      return next;
    });
  };

  const createSeance = () => {
    const newSeance = {
      id: Date.now(),
      createdAt: new Date().toISOString(),
      rmCalcs: [],
      workout: null
    };
    persistSeances([newSeance, ...seances]);
    setActiveSeanceId(newSeance.id);
    setView('session_hub');
  };

  const openSeance = (id) => {
    setActiveSeanceId(id);
    setView('session_hub');
  };

  const deleteSeance = (id) => {
    const removed = seances.find((s) => s.id === id);
    const remaining = seances.filter((s) => s.id !== id);
    persistSeances(remaining);
    if (activeSeanceId === id) setActiveSeanceId(null);

    (removed?.rmCalcs || []).forEach((calc) => {
      const stillReferenced = remaining.some((s) =>
        (s.rmCalcs || []).some((c) => c.exercise === calc.exercise)
      );
      if (!stillReferenced) {
        deleteRM(calc.exercise);
      }
    });
  };

  // Export/import d'une seule séance (ex: séance faite sur une tablette
  // empruntée, à ramener ensuite sur sa propre tablette).
  const handleExportSeance = (seance) => {
    if (!seance) return;
    const payload = {
      type: 'seance',
      version: 1,
      exportedAt: new Date().toISOString(),
      profileName: activeProfile?.name || '',
      seance
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const dateTag = new Date(seance.createdAt).toISOString().slice(0, 10);
    link.href = url;
    link.download = `muscu-seance-${dateTag}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("Séance exportée.");
  };

  const handleImportSeanceFile = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const incoming = parsed.seance || parsed.payload?.seance;
        if (!incoming) throw new Error("Fichier sans séance.");

        const importedSeance = {
          ...incoming,
          id: Date.now(),
          rmCalcs: (incoming.rmCalcs || []).map((c, idx) => ({ ...c, id: Date.now() + idx + 1 }))
        };
        persistSeances([importedSeance, ...seances]);
        showToast("Séance importée.");
      } catch (err) {
        console.error("Import invalide", err);
        showToast("Fichier invalide.");
      } finally {
        e.target.value = "";
      }
    };
    reader.readAsText(file);
  };

  const handleImportSeance = () => {
    if (seanceFileInputRef.current) seanceFileInputRef.current.click();
  };

  const activeSeance = seances.find((s) => s.id === activeSeanceId) || null;
  const allRmCalcs = seances.flatMap((s) => s.rmCalcs || []);

  const sessionItems = activeSeance?.workout?.items || [];
  const sessionSettings = activeSeance?.workout?.settings || DEFAULT_WORKOUT_SETTINGS;

  const setSessionItems = (updater) => {
    if (!activeSeanceId) return;
    updateSeance(activeSeanceId, (s) => {
      const currentItems = s.workout?.items || [];
      const nextItems = typeof updater === 'function' ? updater(currentItems) : updater;
      return {
        ...s,
        workout: {
          items: nextItems,
          settings: s.workout?.settings || DEFAULT_WORKOUT_SETTINGS,
          logs: s.workout?.logs || null,
          completedAt: s.workout?.completedAt || null
        }
      };
    });
  };

  const setSessionSettings = (updater) => {
    if (!activeSeanceId) return;
    updateSeance(activeSeanceId, (s) => {
      const currentSettings = s.workout?.settings || DEFAULT_WORKOUT_SETTINGS;
      const nextSettings = typeof updater === 'function' ? updater(currentSettings) : updater;
      return {
        ...s,
        workout: {
          items: s.workout?.items || [],
          settings: nextSettings,
          logs: s.workout?.logs || null,
          completedAt: s.workout?.completedAt || null
        }
      };
    });
  };

  // --- 1RM ---

  const saveRM = (exercise, weight, meta) => {
    const newRMs = { ...savedRMs, [exercise]: parseFloat(weight) };
    setSavedRMs(newRMs);
    localStorage.setItem(profileKey('rms'), JSON.stringify(newRMs));

    if (meta && activeSeanceId) {
      const entry = {
        id: Date.now(),
        date: new Date().toISOString(),
        exercise,
        rmResult: parseFloat(weight),
        ...meta
      };
      updateSeance(activeSeanceId, (s) => ({
        ...s,
        rmCalcs: [entry, ...(s.rmCalcs || [])]
      }));
    }
    showToast(`Saved: ${exercise}`);
  };

  const deleteRM = (key) => {
    const next = { ...savedRMs };
    delete next[key];
    setSavedRMs(next);
    localStorage.setItem(profileKey('rms'), JSON.stringify(next));
  };

  const deleteRMCalc = (calcId) => {
    const owner = seances.find((s) => (s.rmCalcs || []).some((c) => c.id === calcId));
    if (!owner) return;
    const deletedCalc = owner.rmCalcs.find((c) => c.id === calcId);

    updateSeance(owner.id, (s) => ({
      ...s,
      rmCalcs: (s.rmCalcs || []).filter((c) => c.id !== calcId)
    }));

    if (deletedCalc) {
      const stillReferenced = seances.some((s) =>
        (s.rmCalcs || []).some((c) => c.id !== calcId && c.exercise === deletedCalc.exercise)
      );
      if (!stillReferenced) {
        deleteRM(deletedCalc.exercise);
      }
    }
  };

  const onSessionComplete = (exercises, settings, logs) => {
    if (!activeSeanceId) return;
    updateSeance(activeSeanceId, (s) => ({
      ...s,
      workout: {
        items: exercises,
        settings,
        logs,
        completedAt: new Date().toISOString()
      }
    }));
  };

  const onBilanComplete = (bilan) => {
    if (activeSeanceId) {
      updateSeance(activeSeanceId, (s) => ({ ...s, bilan }));
    }
    // Stay on session_hub after bilan; student_qr is accessible via the QR button in bilan
    setView('session_hub');
  };

  const handleRecoverySessions = (recoveredData) => {
    const incomingSeances = recoveredData.sessions || [];
    const mergedSeances = mergeById(seances, incomingSeances.map((s, idx) => ({
      ...s,
      id: s.id || Date.now() + idx
    })));
    persistSeances(mergedSeances);
    showToast(`${incomingSeances.length} séance${incomingSeances.length > 1 ? 's' : ''} récupérée${incomingSeances.length > 1 ? 's' : ''} !`);
    setView('menu');
  };

  // --- Export / Import ---

  const handleExportData = () => {
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      profileName: activeProfile?.name || '',
      savedRMs,
      seances
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const dateTag = new Date().toISOString().slice(0, 10);
    const nameTag = activeProfile?.name ? `-${activeProfile.name.replace(/[^a-zA-Z0-9]+/g, '')}` : '';
    link.href = url;
    link.download = `muscu-backup${nameTag}-${dateTag}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    const now = new Date().toISOString();
    setLastExportAt(now);
    localStorage.setItem(profileKey('last_export'), now);
    showToast("Sauvegarde exportée.");
  };

  const mergeById = (current, incoming) => {
    const map = new Map(current.map((item) => [item.id, item]));
    incoming.forEach((item) => {
      if (!map.has(item.id)) map.set(item.id, item);
    });
    return Array.from(map.values()).sort((a, b) => new Date(b.createdAt || b.date) - new Date(a.createdAt || a.date));
  };

  const handleImportFile = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const incomingSavedRMs = parsed.savedRMs || parsed.payload?.savedRMs || {};
        const incomingSeances = parsed.seances || parsed.payload?.seances || [];

        const mergedRMs = { ...incomingSavedRMs, ...savedRMs };
        const mergedSeances = mergeById(seances, incomingSeances);

        setSavedRMs(mergedRMs);
        persistSeances(mergedSeances);
        localStorage.setItem(profileKey('rms'), JSON.stringify(mergedRMs));
        showToast("Sauvegarde importée (ajoutée).");
      } catch (err) {
        console.error("Import invalide", err);
        showToast("Fichier invalide.");
      } finally {
        e.target.value = "";
      }
    };
    reader.readAsText(file);
  };

  const handleImportData = () => {
    if (fileInputRef.current) fileInputRef.current.click();
  };

  // Import "tablette oubliée" : recrée un profil complet à partir d'un
  // fichier exporté, sans devoir d'abord créer manuellement un profil vide.
  const handleImportAsNewProfileFile = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const incomingSavedRMs = parsed.savedRMs || parsed.payload?.savedRMs || {};
        const incomingSeances = parsed.seances || parsed.payload?.seances || [];
        const importedName = (parsed.profileName || parsed.payload?.profileName || '').trim() || 'Profil importé';

        const newProfile = { id: Date.now(), name: importedName, createdAt: new Date().toISOString() };
        persistProfiles([...profiles, newProfile]);

        localStorage.setItem(profileKey('rms', newProfile.id), JSON.stringify(incomingSavedRMs));
        localStorage.setItem(profileKey('seances', newProfile.id), JSON.stringify(incomingSeances));

        selectProfile(newProfile.id);
        showToast(`Profil "${importedName}" importé.`);
      } catch (err) {
        console.error("Import invalide", err);
        showToast("Fichier invalide.");
      } finally {
        e.target.value = "";
      }
    };
    reader.readAsText(file);
  };

  const triggerImportAsNewProfile = () => {
    if (newProfileFileInputRef.current) newProfileFileInputRef.current.click();
  };

  const handleSafetyAccept = () => {
    setSafetyAccepted(true);
    localStorage.setItem(profileKey('safety_ack'), '1');
    setShowSafetyPopup(false);
    showToast("Règles de sécurité validées.");
  };

  const activeProfile = profiles.find((p) => p.id === activeProfileId) || null;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 font-sans selection:bg-accent/30">
      <div className="max-w-md md:max-w-2xl lg:max-w-3xl mx-auto min-h-screen flex flex-col relative">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 px-4 py-3 bg-slate-950/90 backdrop-blur border-b border-slate-800/80">
          <button
            onClick={() => activeProfileId && setView('menu')}
            className="flex items-center gap-2 text-left"
            aria-label="Retour au menu principal"
          >
            <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ background: 'linear-gradient(135deg, #2563eb, #0ea5e9)' }}>
              <Dumbbell size={16} className="text-white" />
            </span>
            <span className="font-black text-white tracking-tight">MuscuTracker</span>
          </button>
          {activeProfileId && (
            <div className="flex items-center gap-2">
              <button
                onClick={switchProfile}
                className="flex items-center gap-1.5 bg-slate-800/80 border border-slate-700/80 hover:border-slate-600 hover:bg-slate-700/80 rounded-full pl-2 pr-3.5 h-9 text-slate-200 text-xs font-bold shrink-0 transition-colors"
                aria-label="Changer de profil"
              >
                <span className="bg-blue-600/30 text-blue-300 w-6 h-6 rounded-full flex items-center justify-center font-black text-[11px]">
                  {activeProfile?.name?.charAt(0)?.toUpperCase()}
                </span>
                <span className="ml-1">{activeProfile?.name}</span>
              </button>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowSafetyPopup(true)}
                  className="bg-amber-700/15 hover:bg-amber-700/25 border border-amber-600/40 w-9 h-9 rounded-full text-amber-400 flex items-center justify-center shrink-0 transition-colors"
                  aria-label="Voir l'apparté sécurité"
                >
                  <Shield size={15} />
                </button>
                <button
                  onClick={() => setShowGroupsPopup(true)}
                  disabled={!safetyAccepted}
                  className={`bg-slate-800/80 border border-slate-700/80 w-9 h-9 rounded-full text-slate-400 flex items-center justify-center shrink-0 transition-colors ${
                    safetyAccepted ? 'hover:bg-slate-700/80 hover:text-slate-300' : 'opacity-40 cursor-not-allowed'
                  }`}
                  aria-label="Voir les groupes musculaires"
                >
                  <PersonStanding size={15} />
                </button>
              </div>
            </div>
          )}
        </header>

        <div className="p-4 flex flex-col flex-1">
        {view === 'profile_select' && (
          <ProfileSelect
            profiles={profiles}
            onSelect={selectProfile}
            onCreate={createProfile}
            onRename={renameProfile}
            onDelete={deleteProfile}
            onImportProfile={triggerImportAsNewProfile}
            onTeacherMode={() => setView('teacher_hub')}
          />
        )}

        {view === 'menu' && (
          <MainMenu
            savedRMs={savedRMs}
            seances={seances}
            setView={setView}
            onCreateSeance={createSeance}
            onExportData={handleExportData}
            onImportData={handleImportData}
            lastExportAt={lastExportAt}
            safetyAccepted={safetyAccepted}
            onRecoverSessions={() => setView('student_recovery_scan')}
          />
        )}

        {view === 'session_hub' && (
          <SessionHub
            setView={setView}
            activeSeance={activeSeance}
            showToast={showToast}
            onExportSeance={handleExportSeance}
            onShowQR={() => setView('student_qr')}
          />
        )}

        {view === 'calculator' && (
          <RMCalculator
            savedRMs={savedRMs} saveRM={saveRM} deleteRM={deleteRM}
            history={allRmCalcs} deleteHistoryItem={deleteRMCalc} setView={setView}
          />
        )}

        {view === 'session_builder' && (
          <SessionBuilder
            savedRMs={savedRMs} history={allRmCalcs} sessionItems={sessionItems} setSessionItems={setSessionItems}
            sessionSettings={sessionSettings} setSessionSettings={setSessionSettings} setView={setView}
          />
        )}

        {view === 'active_session' && (
          <ActiveSessionPlayer
            sessionItems={sessionItems}
            sessionSettings={sessionSettings}
            setView={setView}
            onSessionComplete={onSessionComplete}
          />
        )}

        {view === 'session_bilan' && (
          <SessionBilan
            onSave={onBilanComplete}
            onSkip={() => setView('session_hub')}
            onShowQR={null}
          />
        )}

        {view === 'student_qr' && (
          <StudentQR
            profile={activeProfile}
            seance={activeSeance}
            onDone={() => setView('session_hub')}
          />
        )}

        {view === 'student_recovery_scan' && (
          <StudentRecoveryScan
            onRecoveryComplete={(d) => { setPendingRecovery(null); handleRecoverySessions(d); }}
            initialPayload={pendingRecovery}
            onPayloadConsumed={() => setPendingRecovery(null)}
            onCancel={() => setView('menu')}
          />
        )}

        {view === 'teacher_hub' && (
          <TeacherHub
            setView={setView}
            onBack={() => (isEmbedded() ? window.Carnet.close() : setView(activeProfileId ? 'menu' : 'profile_select'))}
            onSelectStudent={(id) => setTeacherStudentId(id)}
          />
        )}

        {view === 'teacher_student' && teacherStudentId && (
          <TeacherStudentDetail
            studentId={teacherStudentId}
            setView={setView}
            onSelectStudentForRecovery={(id) => setTeacherRecoveryStudentId(id)}
          />
        )}

        {view === 'teacher_recovery' && (teacherRecoveryStudentId || teacherStudentId) && (
          <RecoveryQR
            studentId={teacherRecoveryStudentId || teacherStudentId}
            setView={setView}
          />
        )}

        {view === 'teacher_trombi' && (
          <Trombinoscope setView={setView} />
        )}

        {view === 'history' && (
          <SessionHistory
            seances={seances}
            onOpenSeance={openSeance}
            deleteSeance={deleteSeance}
            setView={setView}
            onImportSeance={handleImportSeance}
          />
        )}

        </div>

        {showGroupsPopup && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl max-w-md md:max-w-2xl w-full">
              <div className="flex items-center justify-between p-3 border-b border-slate-800">
                <div className="text-sm font-bold text-slate-200">Groupes musculaires</div>
                <button
                  onClick={() => setShowGroupsPopup(false)}
                  className="text-slate-500 hover:text-slate-200"
                  aria-label="Fermer"
                >
                  <Plus size={18} className="rotate-45" />
                </button>
              </div>
              <div className="p-3">
                <img
                  src={`${import.meta.env.BASE_URL}groupes.png`}
                  alt="Groupes musculaires"
                  className="w-full h-auto rounded-lg border border-slate-800"
                />
              </div>
            </div>
          </div>
        )}

        {showSafetyPopup && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-amber-700/50 rounded-xl shadow-2xl max-w-md md:max-w-2xl w-full">
              <div className="flex items-center justify-between p-3 border-b border-slate-800">
                <div className="text-sm font-bold text-amber-200">Apparté sécurité</div>
                <button
                  onClick={() => setShowSafetyPopup(false)}
                  className="text-slate-500 hover:text-slate-200"
                  aria-label="Fermer"
                >
                  <Plus size={18} className="rotate-45" />
                </button>
              </div>
              <div className="p-4 max-h-[70vh] overflow-y-auto space-y-4 text-sm">
                <div className="text-[11px] uppercase tracking-widest text-amber-300 font-bold">
                  {SAFETY_TITLE}
                </div>
                {SAFETY_SECTIONS.map((section) => (
                  <div key={section.heading} className="space-y-2">
                    <div className="text-amber-200 font-bold text-xs uppercase flex items-center gap-2">
                      <span className="text-amber-300">
                        {SAFETY_SECTION_ICONS[section.heading]}
                      </span>
                      {section.heading}
                    </div>
                    {section.items && (
                      <ul className="list-disc pl-4 space-y-1 text-slate-200 text-[13px]">
                        {section.items.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    )}
                    {section.subsections && (
                      <div className="space-y-3">
                        {section.subsections.map((sub) => (
                          <div key={sub.heading} className="space-y-1">
                            <div className="text-slate-300 font-semibold text-[13px] flex items-center gap-2">
                              <span className="text-slate-400">
                                {SAFETY_SUBSECTION_ICONS[sub.heading]}
                              </span>
                              {sub.heading}
                            </div>
                            <ul className="list-disc pl-4 space-y-1 text-slate-200 text-[13px]">
                              {sub.items.map((item) => (
                                <li key={item}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="border-t border-slate-800 p-3 flex items-center justify-between gap-3">
                <div className="text-xs text-slate-400">
                  {safetyAccepted ? "Règles déjà validées." : "Validez pour activer l'application."}
                </div>
                <button
                  onClick={handleSafetyAccept}
                  className="bg-amber-600 hover:bg-amber-500 text-slate-950 text-xs font-bold px-4 py-2 rounded-full"
                >
                  J'ai lu et je valide
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Toast Notification */}
        {toast && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-slate-800 border border-slate-700 text-white px-5 py-2.5 rounded-2xl shadow-pop z-50 animate-slide-up font-medium text-sm whitespace-nowrap flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
            {toast}
          </div>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          onChange={handleImportFile}
          className="hidden"
        />
        <input
          ref={newProfileFileInputRef}
          type="file"
          accept="application/json"
          onChange={handleImportAsNewProfileFile}
          className="hidden"
        />
        <input
          ref={seanceFileInputRef}
          type="file"
          accept="application/json"
          onChange={handleImportSeanceFile}
          className="hidden"
        />
      </div>

      <style>{`
        @keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
        .animate-fade-in { animation: fadeIn 0.3s ease-out forwards; }
        @keyframes slideUp { from { opacity: 0; transform: translate(-50%, 10px); } to { opacity: 1; transform: translate(-50%, 0); } }
        .animate-slide-up { animation: slideUp 0.2s ease-out forwards; }
      `}</style>
    </div>
  );
}
