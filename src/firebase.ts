import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

function getFriendlyFirestoreMessage(error: unknown, operationType: OperationType): string {
  const code = (error as { code?: string })?.code || '';
  if (code === 'permission-denied') {
    return 'Você não tem permissão para realizar esta ação.';
  }
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return 'Conexão instável com o servidor. Verifique sua internet e tente novamente.';
  }
  if (code === 'not-found') {
    return 'Registro não encontrado ou já foi removido.';
  }
  if (operationType === OperationType.DELETE) {
    return 'Não foi possível concluir a exclusão agora. Tente novamente.';
  }
  return 'Não foi possível concluir a operação agora. Tente novamente.';
}

export function logSnapshotError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): void {
  const code = (error as { code?: string })?.code || '';
  // Transient permission-denied happens cleanly when leaving a club or changing roles
  if (code === 'permission-denied') {
    return;
  }
  console.warn(`Firestore listener (${operationType} ${path || ''}):`, error);
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const u = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid,
      email: u?.email,
      emailVerified: u?.emailVerified,
      isAnonymous: u?.isAnonymous,
      tenantId: u?.tenantId,
      providerInfo:
        u?.providerData?.map((p) => ({ providerId: p.providerId, email: p.email })) || [],
    },
  };
  console.error('Firestore Error:', errInfo);
  throw new Error(getFriendlyFirestoreMessage(error, operationType));
}

export function isEmbeddedPreview(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    nav.standalone === true
  );
}

export function getStandaloneBrowserUrl(): string {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') {
    url.hostname = 'localhost';
  }
  return url.toString();
}

export async function completeRedirectSignIn(): Promise<User | null> {
  try {
    const result = await getRedirectResult(auth);
    return result?.user || null;
  } catch {
    return null;
  }
}

export async function signInWithGoogle(): Promise<User> {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    throw new Error('Redirecionando para localhost para concluir o login...');
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const result = await signInWithPopup(auth, provider);
    return result.user;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (
      isStandalonePwa() &&
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/web-storage-unsupported')
    ) {
      await signInWithRedirect(auth, provider);
      throw new Error('Redirecionando para concluir o login com Google...');
    }
    throw err;
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/unauthorized-domain',
]);
