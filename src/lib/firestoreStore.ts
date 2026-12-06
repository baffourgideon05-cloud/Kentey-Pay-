import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import type {
  CustomerPublicRecord,
  PublicSiteConfig,
  TutorialVideo,
} from '../types.ts';
import { auth, db, handleFirestoreError, hasRealFirebaseConfig, OperationType } from './firebase.ts';
import { isValidPublicSiteConfig, normalizePublicSiteConfig } from './safe.ts';

const SITE_CONFIG_COLLECTION = 'siteConfig';
const SITE_CONFIG_DOC_ID = 'public';
const TUTORIAL_VIDEOS_COLLECTION = 'tutorialVideos';
const CUSTOMERS_COLLECTION = 'customers';

function isPermissionDeniedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code) : '';
  const message = 'message' in error ? String((error as { message?: unknown }).message) : '';
  return (
    code.includes('permission-denied') ||
    message.toLowerCase().includes('missing or insufficient permissions')
  );
}

export async function loadPublicSiteFromFirestore(): Promise<PublicSiteConfig | null> {
  if (!hasRealFirebaseConfig) return null;
  const path = `${SITE_CONFIG_COLLECTION}/${SITE_CONFIG_DOC_ID}`;
  try {
    const snap = await getDoc(doc(db, SITE_CONFIG_COLLECTION, SITE_CONFIG_DOC_ID));
    if (!snap.exists()) return null;
    const raw = snap.data();
    if (!isValidPublicSiteConfig(raw)) return null;
    return normalizePublicSiteConfig(raw);
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      handleFirestoreError(error, OperationType.GET, path);
    }
    return null;
  }
}

export async function loadPublishedTutorialsFromFirestore(): Promise<TutorialVideo[] | null> {
  if (!hasRealFirebaseConfig) return null;
  try {
    const q = query(
      collection(db, TUTORIAL_VIDEOS_COLLECTION),
      where('isPublished', '==', true),
      limit(50),
    );
    const snaps = await getDocs(q);
    if (snaps.empty) return [];
    return snaps.docs
      .map((d, idx) => {
        const data = d.data();
        return {
          id: idx + 1,
          title: String(data.title || ''),
          description: String(data.description || ''),
          videoUrl: String(data.videoUrl || ''),
          mimeType: String(data.mimeType || 'video/mp4'),
          fileSizeBytes: Number(data.fileSizeBytes || 0),
          sortOrder: Number(data.sortOrder ?? idx),
          isPublished: Boolean(data.isPublished),
          createdAt: '',
        };
      })
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      handleFirestoreError(error, OperationType.LIST, TUTORIAL_VIDEOS_COLLECTION);
    }
    return null;
  }
}

export async function syncSiteConfigToFirestore(site: PublicSiteConfig): Promise<void> {
  if (!hasRealFirebaseConfig) return;
  if (!auth.currentUser) {
    throw new Error('Sign in with Google inside Cloud Database first to sync storefront settings.');
  }

  const normalized = normalizePublicSiteConfig(site);
  const publicMenu = normalized.menu
    .filter((m) => !(m.adminOnly && m.type !== 'builtin'))
    .map((m) => {
      const hidden = Boolean(m.adminOnly) || m.showToCustomer === false;
      if (!hidden) return m;
      return {
        ...m,
        label: m.adminOnly ? '' : m.label,
        showToCustomer: false,
        showInHeader: false,
        showInFooter: false,
        pageTitle: undefined,
        pageBody: undefined,
        customUrl: undefined,
      };
    });
  const path = `${SITE_CONFIG_COLLECTION}/${SITE_CONFIG_DOC_ID}`;
  const payload = {
    theme: { ...normalized.theme },
    content: { ...normalized.content },
    menu: publicMenu.slice(0, 30),
    activationFeeGhs:
      normalized.activationFeeGhs > 0 ? normalized.activationFeeGhs : 150,
    paystackPublicKey: (normalized.paystackPublicKey || '').slice(0, 200),
    paystackConfigured: Boolean(normalized.paystackConfigured),
    createAccountLink: (normalized.createAccountLink || '').slice(0, 500),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, SITE_CONFIG_COLLECTION, SITE_CONFIG_DOC_ID), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncTutorialVideosToFirestore(videos: TutorialVideo[]): Promise<number> {
  if (!hasRealFirebaseConfig) return 0;
  if (!auth.currentUser) {
    throw new Error('Sign in with Google inside Cloud Database first to sync tutorial videos.');
  }

  const capped = videos.slice(0, 50);
  let synced = 0;

  for (const video of capped) {
    const docId = `video_${video.id}`;
    const path = `${TUTORIAL_VIDEOS_COLLECTION}/${docId}`;
    const ref = doc(db, TUTORIAL_VIDEOS_COLLECTION, docId);
    try {
      const existingSnap = await getDoc(ref);
      const createdAt = existingSnap.exists()
        ? (existingSnap.data().createdAt as Timestamp | ReturnType<typeof serverTimestamp>)
        : serverTimestamp();

      await setDoc(ref, {
        title: (video.title || 'Tutorial Video').slice(0, 160),
        description: (video.description || '').slice(0, 1500),
        videoUrl: (video.videoUrl || '').slice(0, 1000),
        mimeType: (video.mimeType || 'video/mp4').slice(0, 60),
        fileSizeBytes: Math.max(0, Number(video.fileSizeBytes || 0)),
        sortOrder: Math.max(0, Math.min(10000, Number(video.sortOrder || 0))),
        isPublished: Boolean(video.isPublished),
        createdAt,
        updatedAt: serverTimestamp(),
      });
      synced++;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
  return synced;
}

export async function syncCustomersToFirestore(customers: CustomerPublicRecord[]): Promise<number> {
  if (!hasRealFirebaseConfig) return 0;
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Sign in with Google inside Cloud Database first to sync customer records.');
  }

  const capped = customers.slice(0, 200);
  let synced = 0;

  for (let i = 0; i < capped.length; i += 25) {
    const chunk = capped.slice(i, i + 25);
    const batch = writeBatch(db);

    for (const c of chunk) {
      const docId = `cust_${c.id}`;
      const ref = doc(db, CUSTOMERS_COLLECTION, docId);
      let existingCreatedAt: Timestamp | ReturnType<typeof serverTimestamp> = serverTimestamp();
      let ownerUid = uid;
      try {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const prev = snap.data();
          if (prev.createdAt) existingCreatedAt = prev.createdAt as Timestamp;
          if (typeof prev.ownerUid === 'string' && prev.ownerUid) ownerUid = prev.ownerUid;
        }
      } catch (error) {
        if (isPermissionDeniedError(error)) {
          handleFirestoreError(error, OperationType.GET, `${CUSTOMERS_COLLECTION}/${docId}`);
        }
      }

      const safePhone = (c.phone || '0000000').trim();
      batch.set(ref, {
        ownerUid,
        fullName: (c.fullName || 'Merchant').trim().slice(0, 120),
        storeName: (c.storeName || 'Store').trim().slice(0, 120),
        email: (c.email || 'merchant@example.com').trim().slice(0, 160),
        phone: (safePhone.length >= 7 ? safePhone : safePhone.padEnd(7, '0')).slice(0, 32),
        recommendedBy: (c.recommendedBy || '').trim().slice(0, 120),
        amountPaid: Math.max(0, Math.min(1000000, Number(c.amountPaid || 0))),
        paymentReference: (c.paymentReference || '').trim().slice(0, 80),
        paymentChannel: (c.paymentChannel || '').trim().slice(0, 60),
        paymentStatus: c.paymentStatus === 'paid' ? 'paid' : 'pending',
        paidAt: (c.paidAt || '').trim().slice(0, 64),
        createdAt: existingCreatedAt,
        updatedAt: serverTimestamp(),
      });
      synced++;
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, CUSTOMERS_COLLECTION);
    }
  }

  return synced;
}

export async function listCustomersFromFirestore(maxRows = 100): Promise<CustomerPublicRecord[]> {
  if (!hasRealFirebaseConfig || !auth.currentUser) return [];
  try {
    const q = query(
      collection(db, CUSTOMERS_COLLECTION),
      orderBy('updatedAt', 'desc'),
      limit(Math.min(maxRows, 200)),
    );
    const snaps = await getDocs(q);
    return snaps.docs.map((d, idx) => {
      const data = d.data();
      const numericId = Number(d.id.replace(/^cust_/, '')) || idx + 1;
      return {
        id: numericId,
        fullName: String(data.fullName || ''),
        storeName: String(data.storeName || ''),
        email: String(data.email || ''),
        phone: String(data.phone || ''),
        recommendedBy: String(data.recommendedBy || ''),
        amountPaid: Number(data.amountPaid || 0),
        paymentReference: String(data.paymentReference || ''),
        paymentChannel: String(data.paymentChannel || ''),
        paymentStatus: data.paymentStatus === 'paid' ? 'paid' : 'pending',
        paidAt: data.paidAt ? String(data.paidAt) : null,
        createdAt: '',
      };
    });
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      handleFirestoreError(error, OperationType.LIST, CUSTOMERS_COLLECTION);
    }
    return [];
  }
}
