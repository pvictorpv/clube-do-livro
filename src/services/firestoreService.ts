import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, logSnapshotError, OperationType } from '../firebase';
import { createDefaultClubFields, EMAIL_REGEX, generateInviteCode } from '../constants/defaultFields';
import type {
  AccentTheme,
  BookSearchResult,
  Club,
  ClubField,
  ClubMember,
  FieldValue,
  MemberEntry,
  ReadingCycle,
  ReminderPreviewResponse,
  UserProfile,
} from '../types';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('Faça login para continuar.');
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function ensureUserProfile(
  uid: string,
  defaults: { displayName: string; email: string; photoURL?: string }
): Promise<UserProfile> {
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    const now = new Date().toISOString();
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      uid,
      displayName: defaults.displayName || defaults.email.split('@')[0] || 'Leitor(a)',
      email: defaults.email.toLowerCase(),
      reminderEmail: defaults.email.toLowerCase(),
      photoURL: defaults.photoURL || '',
      remindersEnabled: true,
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(ref, profile);
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'reminderEmail' | 'remindersEnabled'>>
): Promise<void> {
  const ref = doc(db, 'users', uid);
  try {
    const now = new Date().toISOString();
    await setDoc(
      ref,
      {
        uid,
        ...updates,
        ...(updates.reminderEmail ? { reminderEmail: updates.reminderEmail.trim().toLowerCase() } : {}),
        updatedAt: now,
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function syncUserProfileAcrossClubs(
  uid: string,
  clubs: Club[],
  updates: { displayName: string; reminderEmail: string; remindersEnabled: boolean }
): Promise<void> {
  if (clubs.length === 0) return;
  const now = new Date().toISOString();
  const cleanName = updates.displayName.trim().slice(0, 80);
  const cleanEmail = updates.reminderEmail.trim().toLowerCase().slice(0, 160);
  try {
    const batch = writeBatch(db);
    for (const club of clubs) {
      const membershipId = `${club.id}_${uid}`;
      batch.update(doc(db, 'clubMembers', membershipId), {
        name: cleanName,
        remindersEnabled: updates.remindersEnabled,
        updatedAt: now,
      });
      batch.set(
        doc(db, 'clubMemberContacts', membershipId),
        {
          id: membershipId,
          clubId: club.id,
          userId: uid,
          email: cleanEmail,
          updatedAt: now,
        },
        { merge: true }
      );
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'clubMembers');
  }
}

export function subscribeUserProfile(
  uid: string,
  onChange: (profile: UserProfile | null) => void
): Unsubscribe {
  const ref = doc(db, 'users', uid);
  return onSnapshot(
    ref,
    (snap) => onChange(snap.exists() ? (snap.data() as UserProfile) : null),
    (err) => logSnapshotError(err, OperationType.GET, `users/${uid}`)
  );
}

export function subscribeUserClubs(
  uid: string,
  onChange: (clubs: Club[]) => void
): Unsubscribe {
  const q = query(collection(db, 'clubs'), where('memberIds', 'array-contains', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Club, 'id'>) }))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onChange(list);
    },
    (err) => logSnapshotError(err, OperationType.LIST, 'clubs')
  );
}

export function subscribeClubData(
  clubId: string,
  callbacks: {
    onMembers: (members: ClubMember[]) => void;
    onFields: (fields: ClubField[]) => void;
    onCycles: (cycles: ReadingCycle[]) => void;
    onEntries: (entries: MemberEntry[]) => void;
  }
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      query(collection(db, 'clubMembers'), where('clubId', '==', clubId)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ClubMember, 'id'>) }));
        callbacks.onMembers(list);
      },
      (err) => logSnapshotError(err, OperationType.LIST, 'clubMembers')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'clubFields'), where('clubId', '==', clubId)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ClubField, 'id'>) }))
          .sort((a, b) => a.order - b.order);
        callbacks.onFields(list);
      },
      (err) => logSnapshotError(err, OperationType.LIST, 'clubFields')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'cycles'), where('clubId', '==', clubId)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ReadingCycle, 'id'>) }))
          .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
        callbacks.onCycles(list);
      },
      (err) => logSnapshotError(err, OperationType.LIST, 'cycles')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'entries'), where('clubId', '==', clubId)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MemberEntry, 'id'>) }));
        callbacks.onEntries(list);
      },
      (err) => logSnapshotError(err, OperationType.LIST, 'entries')
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}

export function subscribeClubContacts(
  clubId: string,
  onContacts: (contacts: Record<string, { email: string; phone?: string }>) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'clubMemberContacts'), where('clubId', '==', clubId)),
    (snap) => {
      const map: Record<string, { email: string; phone?: string }> = {};
      for (const d of snap.docs) {
        const data = d.data() as { email?: string; phone?: string };
        map[d.id] = { email: data.email || '', phone: data.phone || '' };
      }
      onContacts(map);
    },
    (err) => logSnapshotError(err, OperationType.LIST, 'clubMemberContacts')
  );
}

export function subscribeOwnClubContact(
  clubId: string,
  uid: string,
  onContact: (contacts: Record<string, { email: string; phone?: string }>) => void
): Unsubscribe {
  const membershipId = `${clubId}_${uid}`;
  return onSnapshot(
    doc(db, 'clubMemberContacts', membershipId),
    (snap) => {
      if (!snap.exists()) {
        onContact({});
        return;
      }
      const data = snap.data() as { email?: string; phone?: string };
      onContact({ [membershipId]: { email: data.email || '', phone: data.phone || '' } });
    },
    (err) => logSnapshotError(err, OperationType.GET, `clubMemberContacts/${membershipId}`)
  );
}

export async function createClub(input: {
  name: string;
  description: string;
  accentTheme: AccentTheme;
  creatorUid: string;
  creatorName: string;
  creatorEmail: string;
  creatorPhone?: string;
}): Promise<string> {
  const clubRef = doc(collection(db, 'clubs'));
  const clubId = clubRef.id;
  const now = new Date().toISOString();
  const inviteCode = generateInviteCode(input.name);

  const club: Club = {
    id: clubId,
    name: input.name.trim(),
    description: input.description.trim(),
    inviteCode,
    ownerId: input.creatorUid,
    adminIds: [input.creatorUid],
    memberIds: [input.creatorUid],
    rotationOrder: [input.creatorUid],
    currentRotationIndex: 0,
    spoilerLock: true,
    midPeriodReminderEnabled: false,
    deadlineReminderDaysBefore: 3,
    accentTheme: input.accentTheme,
    createdAt: now,
    updatedAt: now,
  };

  const membershipId = `${clubId}_${input.creatorUid}`;
  const member: ClubMember = {
    id: membershipId,
    clubId,
    userId: input.creatorUid,
    name: input.creatorName.trim(),
    role: 'admin',
    status: 'active',
    remindersEnabled: true,
    joinedAt: now,
    updatedAt: now,
  };

  const contact = {
    id: membershipId,
    clubId,
    userId: input.creatorUid,
    email: input.creatorEmail.trim().toLowerCase(),
    phone: (input.creatorPhone || '').trim(),
    updatedAt: now,
  };

  const defaultFields = createDefaultClubFields(clubId, now);

  try {
    const batch = writeBatch(db);
    batch.set(clubRef, club);
    batch.set(doc(db, 'clubMembers', membershipId), member);
    batch.set(doc(db, 'clubMemberContacts', membershipId), contact);
    for (const field of defaultFields) {
      batch.set(doc(db, 'clubFields', field.id), field);
    }
    await batch.commit();
    return clubId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `clubs/${clubId}`);
  }
}

export async function updateClubSettings(
  clubId: string,
  updates: Partial<
    Pick<
      Club,
      | 'name'
      | 'description'
      | 'inviteCode'
      | 'spoilerLock'
      | 'midPeriodReminderEnabled'
      | 'deadlineReminderDaysBefore'
      | 'accentTheme'
      | 'rotationOrder'
      | 'currentRotationIndex'
      | 'adminIds'
      | 'memberIds'
    >
  >
): Promise<void> {
  try {
    await updateDoc(doc(db, 'clubs', clubId), {
      ...updates,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `clubs/${clubId}`);
  }
}

export async function inviteClubMember(
  club: Club,
  input: { name: string; email: string },
  existingMembers: ClubMember[] = []
): Promise<void> {
  const cleanEmail = input.email.trim().toLowerCase();
  if (!EMAIL_REGEX.test(cleanEmail)) {
    throw new Error('Informe um e-mail válido para convidar.');
  }
  const alreadyExists = existingMembers.some(
    (m) => (m.email || '').trim().toLowerCase() === cleanEmail
  );
  if (alreadyExists) {
    throw new Error('Já existe um membro ou convite pendente com este e-mail neste clube.');
  }

  const memberRef = doc(collection(db, 'clubMembers'));
  const now = new Date().toISOString();
  const newMember: ClubMember = {
    id: memberRef.id,
    clubId: club.id,
    name: input.name.trim().slice(0, 80),
    role: 'member',
    status: 'invited',
    remindersEnabled: true,
    joinedAt: now,
    updatedAt: now,
  };
  const newContact = {
    id: memberRef.id,
    clubId: club.id,
    email: cleanEmail.slice(0, 160),
    phone: '',
    updatedAt: now,
  };
  try {
    const batch = writeBatch(db);
    batch.set(memberRef, newMember);
    batch.set(doc(db, 'clubMemberContacts', memberRef.id), newContact);
    batch.update(doc(db, 'clubs', club.id), {
      rotationOrder: [...club.rotationOrder, memberRef.id],
      updatedAt: now,
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `clubMembers/${memberRef.id}`);
  }
}

export async function updateClubMember(
  club: Club,
  member: ClubMember,
  updates: Partial<Pick<ClubMember, 'name' | 'email' | 'phone' | 'role' | 'remindersEnabled'>>
): Promise<void> {
  const now = new Date().toISOString();
  const { email, phone, ...publicUpdates } = updates;
  try {
    const batch = writeBatch(db);
    if (Object.keys(publicUpdates).length > 0) {
      batch.update(doc(db, 'clubMembers', member.id), {
        ...publicUpdates,
        updatedAt: now,
      });
    }

    if (email !== undefined || phone !== undefined) {
      batch.set(
        doc(db, 'clubMemberContacts', member.id),
        {
          id: member.id,
          clubId: club.id,
          ...(member.userId ? { userId: member.userId } : {}),
          ...(email !== undefined ? { email: email.trim().toLowerCase() } : {}),
          ...(phone !== undefined ? { phone: phone.trim() } : {}),
          updatedAt: now,
        },
        { merge: true }
      );
    }

    if (updates.role && member.userId) {
      const nextAdmins = new Set(club.adminIds);
      if (updates.role === 'admin') {
        nextAdmins.add(member.userId);
      } else if (member.userId !== club.ownerId) {
        nextAdmins.delete(member.userId);
      }
      batch.update(doc(db, 'clubs', club.id), {
        adminIds: Array.from(nextAdmins),
        updatedAt: now,
      });
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `clubMembers/${member.id}`);
  }
}

export async function removeClubMember(
  club: Club,
  member: ClubMember,
  confirmName: string
): Promise<{ removed: boolean; isSelf: boolean }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/clubs/${club.id}/members/remove`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ memberId: member.id, confirmName }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível excluir o membro.');
  }
  return data;
}

export async function saveClubField(field: ClubField): Promise<void> {
  try {
    await setDoc(doc(db, 'clubFields', field.id), {
      ...field,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `clubFields/${field.id}`);
  }
}

export async function deleteOrArchiveClubField(field: ClubField, permanent = false): Promise<void> {
  if (field.isCore) {
    throw new Error('Campos essenciais do clube não podem ser arquivados ou removidos.');
  }
  try {
    if (permanent) {
      await deleteDoc(doc(db, 'clubFields', field.id));
    } else {
      await updateDoc(doc(db, 'clubFields', field.id), {
        archived: !field.archived,
        updatedAt: new Date().toISOString(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `clubFields/${field.id}`);
  }
}

export async function saveReadingCycle(
  cycle: Omit<ReadingCycle, 'id' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
  previousActiveCycleId?: string
): Promise<string> {
  const ref = existingId ? doc(db, 'cycles', existingId) : doc(collection(db, 'cycles'));
  const now = new Date().toISOString();
  const sanitizedCycle: Omit<ReadingCycle, 'id' | 'createdAt' | 'updatedAt'> = {
    ...cycle,
    bookTitle: cycle.bookTitle.trim().slice(0, 160),
    bookAuthor: cycle.bookAuthor.trim().slice(0, 120),
    bookCoverUrl: (cycle.bookCoverUrl || '').trim().slice(0, 600),
    bookSynopsis: (cycle.bookSynopsis || '').trim().slice(0, 2000),
    bookPublishedYear: (cycle.bookPublishedYear || '').trim().slice(0, 16),
    chooserName: (cycle.chooserName || 'Clube').trim().slice(0, 80),
  };

  try {
    const batch = writeBatch(db);
    if (sanitizedCycle.status === 'active' && previousActiveCycleId && previousActiveCycleId !== ref.id) {
      batch.update(doc(db, 'cycles', previousActiveCycleId), {
        status: 'completed',
        updatedAt: now,
      });
    }
    if (existingId) {
      batch.update(ref, { ...sanitizedCycle, updatedAt: now });
    } else {
      batch.set(ref, {
        ...sanitizedCycle,
        id: ref.id,
        createdAt: now,
        updatedAt: now,
      });
    }
    await batch.commit();
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `cycles/${ref.id}`);
  }
}

export async function updateCycleStatus(
  cycleId: string,
  status: ReadingCycle['status']
): Promise<void> {
  try {
    await updateDoc(doc(db, 'cycles', cycleId), {
      status,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `cycles/${cycleId}`);
  }
}

export async function deleteReadingCycle(clubId: string, cycleId: string): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/clubs/${clubId}/cycles/${cycleId}`, {
    method: 'DELETE',
    headers,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível excluir o livro do mês.');
  }
}

export async function saveMemberEntry(input: {
  clubId: string;
  cycleId: string;
  userId: string;
  memberName: string;
  values: Record<string, FieldValue>;
  existing?: MemberEntry | null;
}): Promise<void> {
  const entryId = `${input.cycleId}_${input.userId}`;
  const now = new Date().toISOString();
  const mergedValues: Record<string, FieldValue> = {
    ...(input.existing?.values || {}),
    ...input.values,
  };
  const numericRating =
    typeof mergedValues.rating === 'number'
      ? mergedValues.rating
      : Number(mergedValues.rating || input.existing?.rating || 0);

  const payload: MemberEntry = {
    id: entryId,
    clubId: input.clubId,
    cycleId: input.cycleId,
    userId: input.userId,
    memberName: input.memberName.trim().slice(0, 80),
    rating: Number.isFinite(numericRating) ? numericRating : 0,
    values: mergedValues,
    hasMidPeriodSubmission: false,
    hasFinalSubmission: true,
    midPeriodSubmittedAt: input.existing?.midPeriodSubmittedAt || '',
    finalSubmittedAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(doc(db, 'entries', entryId), payload, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `entries/${entryId}`);
  }
}

export async function joinClubByCode(payload: {
  inviteCode: string;
  displayName: string;
  reminderEmail: string;
}): Promise<{ clubId: string; clubName: string; alreadyMember: boolean }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/clubs/join', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Não foi possível entrar no clube.');
  return data;
}

export async function searchBooks(q: string): Promise<BookSearchResult[]> {
  const res = await fetch(`/api/books/search?q=${encodeURIComponent(q)}`);
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data.books) ? data.books : [];
}

export async function fetchBookPages(title: string, author: string): Promise<number | null> {
  try {
    const res = await fetch(
      `/api/books/pages?title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data.pages === 'number' && data.pages > 0 ? data.pages : null;
  } catch {
    return null;
  }
}

export async function fetchReminderPreview(
  clubId: string,
  cycleId: string
): Promise<ReminderPreviewResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/clubs/${clubId}/cycles/${cycleId}/reminders/preview`, {
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Não foi possível carregar os lembretes.');
  return data;
}

export async function sendCycleReminders(
  clubId: string,
  cycleId: string,
  forceResend = false
): Promise<{
  sentCount: number;
  skippedCount: number;
  providerMode: 'smtp' | 'brevo' | 'preview';
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/clubs/${clubId}/cycles/${cycleId}/reminders/send`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ type: 'deadline', forceResend }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Erro ao disparar lembretes.');
  return data;
}
