import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut as firebaseSignOut,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { SavedDeck, loadAllSavedDecks, saveAllDecks } from '../utils/deckStorage';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.appdata',
];

const provider = new GoogleAuthProvider();
DRIVE_SCOPES.forEach((scope) => provider.addScope(scope));

let cachedAccessToken: string | null = null;
let isSigningIn = false;

export const initDriveAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user && cachedAccessToken) {
      if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
    } else if (!user) {
      cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export const signInWithGoogleDrive = async (): Promise<{ user: User; accessToken: string }> => {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('No se pudo obtener el token de acceso de Google');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isSigningIn = false;
  }
};

export const signOutGoogleDrive = async (): Promise<void> => {
  cachedAccessToken = null;
  await firebaseSignOut(auth);
};

export const getCachedDriveToken = (): string | null => cachedAccessToken;

const BACKUP_FILE_NAME = 'mylo_decks_backup.json';

export async function findDriveBackupFile(accessToken: string): Promise<string | null> {
  const query = encodeURIComponent(`name = '${BACKUP_FILE_NAME}' and trashed = false`);
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime)`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Error al buscar archivo en Google Drive: ${err}`);
  }

  const data = await res.json();
  if (data.files && data.files.length > 0) {
    return data.files[0].id;
  }
  return null;
}

export async function backupDecksToGoogleDrive(accessToken: string): Promise<{ fileId: string; deckCount: number; timestamp: number }> {
  const decks = loadAllSavedDecks();
  const fileId = await findDriveBackupFile(accessToken);

  const payload = {
    version: 'mylo_vault_v1',
    timestamp: Date.now(),
    deckCount: decks.length,
    decks,
  };

  const fileContent = JSON.stringify(payload, null, 2);

  if (fileId) {
    // Update existing file
    const res = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: fileContent,
    });

    if (!res.ok) {
      throw new Error(`Error al actualizar backup en Google Drive: ${await res.text()}`);
    }

    return { fileId, deckCount: decks.length, timestamp: payload.timestamp };
  } else {
    // Create new file
    const metadata = {
      name: BACKUP_FILE_NAME,
      mimeType: 'application/json',
      description: 'Copia de seguridad de Mazos de Mitos y Leyendas: El Reto',
    };

    const boundary = '-------314159265358979323846';
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const multipartRequestBody =
      delimiter +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      'Content-Type: application/json\r\n\r\n' +
      fileContent +
      closeDelimiter;

    const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartRequestBody,
    });

    if (!res.ok) {
      throw new Error(`Error al crear backup en Google Drive: ${await res.text()}`);
    }

    const created = await res.json();
    return { fileId: created.id, deckCount: decks.length, timestamp: payload.timestamp };
  }
}

export async function restoreDecksFromGoogleDrive(accessToken: string): Promise<{ decks: SavedDeck[]; deckCount: number; timestamp: number }> {
  const fileId = await findDriveBackupFile(accessToken);
  if (!fileId) {
    throw new Error('No se encontró ningún respaldo de mazos en tu Google Drive.');
  }

  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    throw new Error(`Error al descargar respaldo de Google Drive: ${await res.text()}`);
  }

  const data = await res.json();
  if (!data.decks || !Array.isArray(data.decks)) {
    throw new Error('El archivo de respaldo no tiene un formato válido de mazos.');
  }

  // Merge and save
  saveAllDecks(data.decks);

  return {
    decks: data.decks,
    deckCount: data.decks.length,
    timestamp: data.timestamp || Date.now(),
  };
}
