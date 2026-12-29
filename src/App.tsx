import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { BookOpen, Library, ListOrdered, Mail, Settings, Users } from 'lucide-react';
import {
  auth,
  completeRedirectSignIn,
  getStandaloneBrowserUrl,
  isEmbeddedPreview,
  POPUP_FALLBACK_CODES,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import {
  changeClubMemberRole,
  createClub,
  deleteClub,
  deleteOrArchiveClubField,
  deleteReadingCycle,
  ensureUserProfile,
  inviteClubMember,
  joinClubByCode,
  removeClubMember,
  saveClubField,
  saveMemberEntry,
  saveReadingCycle,
  subscribeClubContacts,
  subscribeClubData,
  subscribeOwnClubContact,
  subscribeUserClubs,
  subscribeUserProfile,
  syncUserProfileAcrossClubs,
  transferClubOwnership,
  updateClubSettings,
  updateCycleStatus,
  updateUserProfile,
} from './services/firestoreService';
import type {
  AccentTheme,
  Club,
  ClubField,
  ClubMember,
  FieldValue,
  MemberEntry,
  ReadingCycle,
  UserProfile,
} from './types';
import { Header } from './components/Header';
import { LandingWelcome } from './components/LandingWelcome';
import { CurrentBookView } from './components/CurrentBookView';
import { RotationView } from './components/RotationView';
import { MembersView } from './components/MembersView';
import { ArchiveStatsView } from './components/ArchiveStatsView';
import { RemindersView } from './components/RemindersView';
import { ClubSettingsView } from './components/ClubSettingsView';
import { NewCycleModal } from './components/NewCycleModal';
import { ProfileModal } from './components/ProfileModal';
import { InstallAppModal } from './components/InstallAppModal';
import { usePwaInstall } from './hooks/usePwaInstall';

type TabKey = 'book' | 'members' | 'rotation' | 'archive' | 'reminders' | 'settings';

export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const attr = document.documentElement.getAttribute('data-theme');
    return attr === 'dark' ? 'dark' : 'light';
  });

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [clubs, setClubs] = useState<Club[]>([]);
  const [clubsLoaded, setClubsLoaded] = useState(false);
  const [activeClubId, setActiveClubId] = useState<string | null>(null);

  const [rawMembers, setRawMembers] = useState<ClubMember[]>([]);
  const [memberContacts, setMemberContacts] = useState<
    Record<string, { email: string; phone?: string }>
  >({});
  const [fields, setFields] = useState<ClubField[]>([]);
  const [cycles, setCycles] = useState<ReadingCycle[]>([]);
  const [entries, setEntries] = useState<MemberEntry[]>([]);

  const [activeTab, setActiveTab] = useState<TabKey>('book');
  const [selectedCycleId, setSelectedCycleId] = useState<string | null>(null);

  const [showClubModal, setShowClubModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showCycleModal, setShowCycleModal] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [editingCycle, setEditingCycle] = useState<ReadingCycle | null>(null);

  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [showOpenInBrowser, setShowOpenInBrowser] = useState(false);

  const pwaInstall = usePwaInstall();

  async function handleInstallClick() {
    if (pwaInstall.canPromptNative) {
      const outcome = await pwaInstall.triggerNativeInstall();
      if (outcome === 'unavailable') {
        setShowInstallModal(true);
      }
      return;
    }
    setShowInstallModal(true);
  }

  // Sync light/dark theme attribute + mobile browser theme-color bar
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#141210' : '#F7F3EA');
    }
    const appleStatus = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (appleStatus) {
      appleStatus.setAttribute('content', theme === 'dark' ? 'black' : 'default');
    }
    try {
      localStorage.setItem('livro-sem-filtro-theme', theme);
    } catch {
      // ignore storage failure
    }
  }, [theme]);

  const activeClub = useMemo(
    () => clubs.find((c) => c.id === activeClubId) || clubs[0] || null,
    [clubs, activeClubId]
  );

  // Sync club spine accent theme
  useEffect(() => {
    const accent = activeClub?.accentTheme || 'oxblood';
    document.documentElement.setAttribute('data-accent', accent);
  }, [activeClub?.accentTheme]);

  // Complete any pending redirect sign-in (iOS standalone PWA fallback) + auth listener
  useEffect(() => {
    completeRedirectSignIn().catch(() => {});
    let unsubProfile: (() => void) | null = null;
    let unsubClubs: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      unsubProfile?.();
      unsubClubs?.();
      unsubProfile = null;
      unsubClubs = null;

      setAuthUser(user);
      setAuthReady(true);

      if (!user) {
        setUserProfile(null);
        setClubs([]);
        setClubsLoaded(false);
        setActiveClubId(null);
        return;
      }

      try {
        await ensureUserProfile(user.uid, {
          displayName: user.displayName || user.email?.split('@')[0] || 'Leitor(a)',
          email: user.email || '',
          photoURL: user.photoURL || '',
        });
      } catch (err) {
        console.error('Failed to ensure profile:', err);
      }

      unsubProfile = subscribeUserProfile(user.uid, (p) => setUserProfile(p));
      unsubClubs = subscribeUserClubs(user.uid, (list) => {
        setClubs(list);
        setClubsLoaded(true);
        setActiveClubId((prev) => {
          if (prev && list.some((c) => c.id === prev)) return prev;
          return list[0]?.id || null;
        });
      });
    });

    return () => {
      unsubAuth();
      unsubProfile?.();
      unsubClubs?.();
    };
  }, []);

  const isOwner = Boolean(authUser && activeClub && activeClub.ownerId === authUser.uid);

  const isAdmin = Boolean(
    authUser &&
      activeClub &&
      Array.isArray(activeClub.adminIds) &&
      activeClub.adminIds.includes(authUser.uid)
  );

  // Active club real-time subscriptions (strictly gated on authUser)
  useEffect(() => {
    if (!authUser || !activeClub?.id) {
      setRawMembers([]);
      setMemberContacts({});
      setFields([]);
      setCycles([]);
      setEntries([]);
      return;
    }

    const unsub = subscribeClubData(activeClub.id, {
      onMembers: setRawMembers,
      onFields: setFields,
      onCycles: setCycles,
      onEntries: setEntries,
    });

    return () => unsub();
  }, [authUser, activeClub?.id]);

  // Guard admin-only tabs if user loses admin role or switches to a non-admin club
  useEffect(() => {
    if (!isAdmin && (activeTab === 'reminders' || activeTab === 'settings')) {
      setActiveTab('book');
    }
  }, [isAdmin, activeTab]);

  // Admin gets all club contacts; regular members see only their own contact
  useEffect(() => {
    if (!authUser || !activeClub?.id) {
      setMemberContacts({});
      return;
    }
    if (isAdmin) {
      return subscribeClubContacts(activeClub.id, setMemberContacts);
    }
    return subscribeOwnClubContact(activeClub.id, authUser.uid, setMemberContacts);
  }, [authUser, activeClub?.id, isAdmin]);

  const members = useMemo(
    () =>
      rawMembers.map((m) => ({
        ...m,
        email: memberContacts[m.id]?.email,
        phone: memberContacts[m.id]?.phone,
      })),
    [rawMembers, memberContacts]
  );

  // Keep selectedCycleId pointed to active cycle when switching clubs
  useEffect(() => {
    setSelectedCycleId(null);
  }, [activeClub?.id]);

  const currentCycle = useMemo(() => {
    if (selectedCycleId) {
      const found = cycles.find((c) => c.id === selectedCycleId);
      if (found) return found;
    }
    return cycles.find((c) => c.status === 'active') || cycles[0] || null;
  }, [cycles, selectedCycleId]);

  const currentMember = useMemo(
    () => members.find((m) => m.userId === authUser?.uid) || null,
    [members, authUser?.uid]
  );

  const suggestedChooser = useMemo(() => {
    if (!activeClub || members.length === 0) return null;
    const order = activeClub.rotationOrder || [];
    const idx = order.length > 0 ? (activeClub.currentRotationIndex || 0) % order.length : 0;
    const key = order[idx];
    return members.find((m) => m.userId === key || m.id === key) || members[0];
  }, [activeClub, members]);

  const hasActiveCycle = useMemo(() => cycles.some((c) => c.status === 'active'), [cycles]);

  const isCurrentTurnChooser = Boolean(
    authUser &&
      suggestedChooser &&
      (suggestedChooser.userId === authUser.uid ||
        (currentMember && suggestedChooser.id === currentMember.id))
  );

  const canStartNewCycle = isAdmin || (isCurrentTurnChooser && !hasActiveCycle);

  async function ensureSignedIn(): Promise<User> {
    if (auth.currentUser) return auth.currentUser;
    setAuthNotice(null);
    setShowOpenInBrowser(false);
    try {
      const user = await signInWithGoogle();
      return user;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (isEmbeddedPreview() || POPUP_FALLBACK_CODES.has(code)) {
        setShowOpenInBrowser(true);
        setAuthNotice(
          'O popup de login com Google foi bloqueado ou está em uma janela embutida. Abra o app em uma aba do navegador para entrar.'
        );
      } else {
        setAuthNotice(
          err instanceof Error ? err.message : 'Não foi possível concluir o login com Google.'
        );
      }
      throw err;
    }
  }

  async function handleHeaderSignIn() {
    try {
      await ensureSignedIn();
    } catch {
      // handled via authNotice
    }
  }

  async function handleCreateClub(payload: {
    name: string;
    description: string;
    accentTheme: AccentTheme;
    reminderEmail: string;
    displayName: string;
  }) {
    const user = await ensureSignedIn();
    const finalName = payload.displayName || userProfile?.displayName || user.displayName || 'Administrador';
    const finalEmail = (payload.reminderEmail || userProfile?.reminderEmail || user.email || '').toLowerCase();

    await ensureUserProfile(user.uid, {
      displayName: finalName,
      email: user.email || finalEmail,
      photoURL: user.photoURL || '',
    });
    if (payload.reminderEmail || payload.displayName) {
      await updateUserProfile(user.uid, {
        displayName: finalName,
        reminderEmail: finalEmail,
      });
    }

    const newClubId = await createClub({
      name: payload.name,
      description: payload.description,
      accentTheme: payload.accentTheme,
      creatorUid: user.uid,
      creatorName: finalName,
      creatorEmail: finalEmail,
    });
    setActiveClubId(newClubId);
    setActiveTab('book');
  }

  async function handleJoinClub(payload: {
    inviteCode: string;
    displayName: string;
    reminderEmail: string;
  }) {
    const user = await ensureSignedIn();
    const finalName = payload.displayName || userProfile?.displayName || user.displayName || 'Membro';
    const finalEmail = (payload.reminderEmail || userProfile?.reminderEmail || user.email || '').toLowerCase();
    const joined = await joinClubByCode({
      inviteCode: payload.inviteCode,
      displayName: finalName,
      reminderEmail: finalEmail,
    });
    setActiveClubId(joined.clubId);
    setActiveTab('book');
  }

  async function handleSaveProfile(updates: {
    displayName: string;
    reminderEmail: string;
    remindersEnabled: boolean;
  }) {
    if (!authUser) return;
    await updateUserProfile(authUser.uid, updates);
    await syncUserProfileAcrossClubs(authUser.uid, clubs, updates);
  }

  async function handleSaveCycle(
    payload: Omit<ReadingCycle, 'id' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) {
    if (!activeClub) return;
    const savedId = await saveReadingCycle(payload, existingId);
    setSelectedCycleId(savedId);
  }

  async function handleSaveEntry(payload: { values: Record<string, FieldValue> }) {
    if (!authUser || !activeClub || !currentCycle) return;
    const existing = entries.find(
      (e) => e.cycleId === currentCycle.id && e.userId === authUser.uid
    );
    await saveMemberEntry({
      clubId: activeClub.id,
      cycleId: currentCycle.id,
      userId: authUser.uid,
      memberName:
        currentMember?.name || userProfile?.displayName || authUser.displayName || 'Leitor(a)',
      values: payload.values,
      existing,
    });
  }

  const standaloneUrl = getStandaloneBrowserUrl();

  return (
    <div className="app-shell">
      <Header
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        clubs={clubs}
        activeClubId={activeClub?.id || null}
        onSelectClub={(id) => {
          setActiveClubId(id);
          setActiveTab('book');
        }}
        onOpenNewClub={() => setShowClubModal(true)}
        onOpenProfile={() => {
          if (userProfile) setShowProfileModal(true);
        }}
        onSignIn={handleHeaderSignIn}
        onGoHome={() => {
          setSelectedCycleId(null);
          setActiveTab('book');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        showInstallButton={pwaInstall.showInstallButton}
        onInstallClick={handleInstallClick}
        userProfile={userProfile}
        isSignedIn={Boolean(authUser)}
      />

      {authUser && activeClub && (
        <nav className="nav-bar" aria-label="Seções do clube">
          <div className="container">
            <div className="nav-tabs" role="tablist" aria-label="Abas do clube">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'book'}
                id="tab-book"
                className={`nav-tab ${activeTab === 'book' ? 'active' : ''}`}
                onClick={() => setActiveTab('book')}
              >
                <BookOpen size={15} />
                <span>Livro do Mês</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'members'}
                id="tab-members"
                className={`nav-tab ${activeTab === 'members' ? 'active' : ''}`}
                onClick={() => setActiveTab('members')}
              >
                <Users size={15} />
                <span>Membros ({members.length})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'rotation'}
                id="tab-rotation"
                className={`nav-tab ${activeTab === 'rotation' ? 'active' : ''}`}
                onClick={() => setActiveTab('rotation')}
              >
                <ListOrdered size={15} />
                <span>Rodízio</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'archive'}
                id="tab-archive"
                className={`nav-tab ${activeTab === 'archive' ? 'active' : ''}`}
                onClick={() => setActiveTab('archive')}
              >
                <Library size={15} />
                <span>Acervo</span>
              </button>
              {isAdmin && (
                <>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'reminders'}
                    id="tab-reminders"
                    className={`nav-tab ${activeTab === 'reminders' ? 'active' : ''}`}
                    onClick={() => setActiveTab('reminders')}
                  >
                    <Mail size={15} />
                    <span>Lembretes</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'settings'}
                    id="tab-settings"
                    className={`nav-tab ${activeTab === 'settings' ? 'active' : ''}`}
                    onClick={() => setActiveTab('settings')}
                  >
                    <Settings size={15} />
                    <span>Ajustes</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </nav>
      )}

      <main className="main-content">
        <div className="container">
          {!authReady ? (
            <div className="card" style={{ textAlign: 'center', padding: 40 }}>
              <span className="muted">Abrindo a biblioteca...</span>
            </div>
          ) : !authUser || (clubsLoaded && !activeClub) ? (
            <LandingWelcome
              theme={theme}
              isSignedIn={Boolean(authUser)}
              userProfile={userProfile}
              authNotice={authNotice}
              showOpenInBrowserLink={showOpenInBrowser}
              standaloneUrl={standaloneUrl}
              onCreateClub={handleCreateClub}
              onJoinClub={handleJoinClub}
            />
          ) : !activeClub ? (
            <div className="card" style={{ textAlign: 'center', padding: 40 }}>
              <span className="muted">Carregando seus clubes...</span>
            </div>
          ) : (
            <>
              {activeTab === 'book' && (
                <CurrentBookView
                  club={activeClub}
                  cycle={currentCycle}
                  fields={fields}
                  entries={entries}
                  members={members}
                  currentUserId={authUser.uid}
                  currentMemberName={
                    currentMember?.name || userProfile?.displayName || authUser.displayName || 'Membro'
                  }
                  isAdmin={isAdmin}
                  canStartNewCycle={canStartNewCycle}
                  isCurrentTurnChooser={isCurrentTurnChooser}
                  onOpenNewCycle={() => {
                    setEditingCycle(null);
                    setShowCycleModal(true);
                  }}
                  onEditCycle={(c) => {
                    setEditingCycle(c);
                    setShowCycleModal(true);
                  }}
                  onCompleteCycle={async (c) => {
                    await updateCycleStatus(activeClub.id, c.id, 'completed');
                  }}
                  onReopenCycle={async (c) => {
                    await updateCycleStatus(activeClub.id, c.id, 'active');
                  }}
                  onDeleteCycle={async (c, confirmName) => {
                    await deleteReadingCycle(activeClub.id, c.id, confirmName);
                    setSelectedCycleId(null);
                  }}
                  onSaveEntry={handleSaveEntry}
                />
              )}

              {activeTab === 'members' && (
                <MembersView
                  club={activeClub}
                  members={members}
                  currentUserId={authUser.uid}
                  isAdmin={isAdmin}
                  isOwner={isOwner}
                  onInviteMember={async (payload) => {
                    await inviteClubMember(activeClub, payload, members);
                  }}
                  onToggleRole={async (member) => {
                    await changeClubMemberRole(
                      activeClub.id,
                      member.id,
                      member.role === 'admin' ? 'member' : 'admin'
                    );
                  }}
                  onRemoveMember={async (member, confirmName) => {
                    await removeClubMember(activeClub, member, confirmName);
                    if (member.userId === authUser.uid) {
                      setActiveTab('book');
                    }
                  }}
                />
              )}

              {activeTab === 'rotation' && (
                <RotationView
                  club={activeClub}
                  members={members}
                  isAdmin={isAdmin}
                  onReorderRotation={async (nextOrder, nextIdx) => {
                    await updateClubSettings(activeClub.id, {
                      rotationOrder: nextOrder,
                      ...(typeof nextIdx === 'number' ? { currentRotationIndex: nextIdx } : {}),
                    });
                  }}
                  onOpenMembers={() => setActiveTab('members')}
                />
              )}

              {activeTab === 'archive' && (
                <ArchiveStatsView
                  cycles={cycles}
                  entries={entries}
                  fields={fields}
                  currentUserId={authUser.uid}
                  spoilerLock={activeClub.spoilerLock}
                  onInspectCycle={(cycleId) => {
                    setSelectedCycleId(cycleId);
                    setActiveTab('book');
                  }}
                />
              )}

              {activeTab === 'reminders' && isAdmin && (
                <RemindersView club={activeClub} cycle={currentCycle} />
              )}

              {activeTab === 'settings' && isAdmin && (
                <ClubSettingsView
                  theme={theme}
                  club={activeClub}
                  fields={fields}
                  members={members}
                  currentUserId={authUser.uid}
                  isOwner={isOwner}
                  onSaveClubSettings={async (updates) => {
                    await updateClubSettings(activeClub.id, updates);
                  }}
                  onSaveField={async (field) => {
                    await saveClubField(field);
                  }}
                  onToggleArchiveField={async (field) => {
                    await deleteOrArchiveClubField(field, false);
                  }}
                  onTransferOwnership={async (targetMemberId, confirmClubName) => {
                    await transferClubOwnership(activeClub.id, targetMemberId, confirmClubName);
                  }}
                  onDeleteClub={async (confirmClubName) => {
                    await deleteClub(activeClub.id, confirmClubName);
                    setActiveTab('book');
                    setSelectedCycleId(null);
                  }}
                />
              )}
            </>
          )}
        </div>
      </main>

      {showClubModal && (
        <LandingWelcome
          isModal
          theme={theme}
          isSignedIn={Boolean(authUser)}
          userProfile={userProfile}
          authNotice={authNotice}
          showOpenInBrowserLink={showOpenInBrowser}
          standaloneUrl={standaloneUrl}
          onCreateClub={handleCreateClub}
          onJoinClub={handleJoinClub}
          onCloseModal={() => setShowClubModal(false)}
        />
      )}

      {showProfileModal && userProfile && (
        <ProfileModal
          profile={userProfile}
          onSave={handleSaveProfile}
          onSignOut={async () => {
            await signOutUser();
            setShowProfileModal(false);
          }}
          onClose={() => setShowProfileModal(false)}
        />
      )}

      {showCycleModal && activeClub && authUser && (
        <NewCycleModal
          club={activeClub}
          members={members}
          currentUserId={authUser.uid}
          isAdmin={isAdmin}
          currentMember={currentMember}
          editingCycle={editingCycle}
          suggestedChooser={suggestedChooser}
          onSave={handleSaveCycle}
          onClose={() => {
            setShowCycleModal(false);
            setEditingCycle(null);
          }}
        />
      )}

      <InstallAppModal
        isOpen={showInstallModal}
        onClose={() => setShowInstallModal(false)}
        isIos={pwaInstall.isIos}
        isIosSafari={pwaInstall.isIosSafari}
        isAndroid={pwaInstall.isAndroid}
        canPromptNative={pwaInstall.canPromptNative}
        onTriggerNativeInstall={pwaInstall.triggerNativeInstall}
      />
    </div>
  );
}

export default App;
