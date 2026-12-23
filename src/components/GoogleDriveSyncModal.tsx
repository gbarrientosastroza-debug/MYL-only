import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import {
  signInWithGoogleDrive,
  signOutGoogleDrive,
  backupDecksToGoogleDrive,
  restoreDecksFromGoogleDrive,
  initDriveAuth,
  getCachedDriveToken,
} from '../services/googleDriveService';
import { loadAllSavedDecks } from '../utils/deckStorage';

interface GoogleDriveSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDecksChanged?: () => void;
}

export const GoogleDriveSyncModal: React.FC<GoogleDriveSyncModalProps> = ({
  isOpen,
  onClose,
  onDecksChanged,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(getCachedDriveToken());
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [localDeckCount, setLocalDeckCount] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setLocalDeckCount(loadAllSavedDecks().length);
      const unsubscribe = initDriveAuth(
        (u, t) => {
          setUser(u);
          setToken(t);
        },
        () => {
          setUser(null);
          setToken(null);
        }
      );
      return () => unsubscribe();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSignIn = async () => {
    setLoading(true);
    setStatusMessage(null);
    setIsError(false);
    try {
      const res = await signInWithGoogleDrive();
      setUser(res.user);
      setToken(res.accessToken);
      setStatusMessage(`✅ Conectado como ${res.user.displayName || res.user.email}`);
    } catch (err: any) {
      setIsError(true);
      setStatusMessage(err.message || 'Error al iniciar sesión con Google');
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    setLoading(true);
    try {
      await signOutGoogleDrive();
      setUser(null);
      setToken(null);
      setStatusMessage('Sesión cerrada.');
    } catch (err: any) {
      setIsError(true);
      setStatusMessage(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleBackup = async () => {
    if (!token) {
      await handleSignIn();
      return;
    }
    setLoading(true);
    setStatusMessage(null);
    setIsError(false);
    try {
      const res = await backupDecksToGoogleDrive(token);
      setStatusMessage(`☁️ ¡Éxito! Se respaldaron ${res.deckCount} mazos en tu Google Drive.`);
      setLocalDeckCount(res.deckCount);
      if (onDecksChanged) onDecksChanged();
    } catch (err: any) {
      setIsError(true);
      setStatusMessage(err.message || 'Error al respaldar en Google Drive');
    } finally {
      setLoading(false);
    }
  };

  const handleRestore = async () => {
    if (!token) {
      await handleSignIn();
      return;
    }
    setLoading(true);
    setStatusMessage(null);
    setIsError(false);
    try {
      const res = await restoreDecksFromGoogleDrive(token);
      setStatusMessage(`📥 ¡Restauración completada! Se descargaron y sincronizaron ${res.deckCount} mazos.`);
      setLocalDeckCount(res.deckCount);
      if (onDecksChanged) onDecksChanged();
    } catch (err: any) {
      setIsError(true);
      setStatusMessage(err.message || 'Error al restaurar desde Google Drive');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-md bg-neutral-900 border border-amber-500/40 rounded-xl shadow-2xl p-6 text-neutral-100 flex flex-col gap-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-amber-500/20 pb-3">
          <div className="flex items-center gap-2">
            <span className="text-2xl">☁️</span>
            <div>
              <h2 className="font-cinzel text-lg font-bold text-amber-300">
                Sincronización con Google Drive
              </h2>
              <p className="text-xs text-neutral-400">
                Respalda y restaura tus mazos en la nube
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-neutral-400 hover:text-white text-lg font-bold w-8 h-8 rounded-full flex items-center justify-center bg-neutral-800 hover:bg-neutral-700 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* User Info / Sign In */}
        <div className="bg-neutral-800/60 rounded-lg p-3 border border-neutral-700/60 flex flex-col gap-2">
          {user ? (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 overflow-hidden">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'User'}
                    className="w-8 h-8 rounded-full border border-amber-500/40"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-amber-600/30 text-amber-300 flex items-center justify-center font-bold text-xs">
                    {(user.displayName || user.email || 'G')[0].toUpperCase()}
                  </div>
                )}
                <div className="truncate">
                  <div className="text-xs font-semibold text-neutral-200 truncate">
                    {user.displayName || 'Usuario Google'}
                  </div>
                  <div className="text-[10px] text-neutral-400 truncate">
                    {user.email}
                  </div>
                </div>
              </div>
              <button
                disabled={loading}
                onClick={handleSignOut}
                className="text-[11px] text-neutral-400 hover:text-rose-400 underline shrink-0 px-2 py-1"
              >
                Cerrar sesión
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 py-1">
              <p className="text-xs text-neutral-300 text-center">
                Conecta tu cuenta de Google para respaldar tus mazos guardados y acceder a ellos desde cualquier dispositivo con tu permiso.
              </p>
              <button
                type="button"
                disabled={loading}
                onClick={handleSignIn}
                className="w-full py-2 px-3 rounded-lg bg-white hover:bg-neutral-100 text-neutral-800 font-medium text-xs flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 48 48">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                <span>Conectar con Google Drive</span>
              </button>
            </div>
          )}
        </div>

        {/* Stats */}
        <div className="flex items-center justify-between text-xs px-2 text-neutral-400">
          <span>Mazos guardados localmente:</span>
          <span className="font-bold text-amber-400">{localDeckCount}</span>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-3">
          <button
            disabled={loading}
            onClick={handleBackup}
            className="flex flex-col items-center justify-center gap-1.5 py-3 px-3 rounded-lg bg-amber-700/80 hover:bg-amber-600 text-white border border-amber-500/50 transition-all font-cinzel font-bold text-xs shadow-md disabled:opacity-50 cursor-pointer"
          >
            <span className="text-xl">⬆️</span>
            <span>Subir a Drive</span>
            <span className="text-[9.5px] font-sans font-normal text-amber-200/80">Guardar respaldo actual</span>
          </button>

          <button
            disabled={loading}
            onClick={handleRestore}
            className="flex flex-col items-center justify-center gap-1.5 py-3 px-3 rounded-lg bg-sky-800/80 hover:bg-sky-700 text-white border border-sky-500/50 transition-all font-cinzel font-bold text-xs shadow-md disabled:opacity-50 cursor-pointer"
          >
            <span className="text-xl">⬇️</span>
            <span>Descargar de Drive</span>
            <span className="text-[9.5px] font-sans font-normal text-sky-200/80">Restaurar respaldo</span>
          </button>
        </div>

        {/* Status Message */}
        {statusMessage && (
          <div
            className={`text-xs p-2.5 rounded-lg border text-center ${
              isError
                ? 'bg-rose-950/60 border-rose-500/50 text-rose-300'
                : 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
            }`}
          >
            {statusMessage}
          </div>
        )}

        {/* Loading Spinner */}
        {loading && (
          <div className="text-center text-xs text-amber-300 flex items-center justify-center gap-2">
            <span className="animate-spin text-base">⏳</span>
            <span>Procesando con Google Drive...</span>
          </div>
        )}
      </div>
    </div>
  );
};
