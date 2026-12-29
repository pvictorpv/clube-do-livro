export type AccentTheme = 'oxblood' | 'forest' | 'navy' | 'ochre';

export type FieldType = 'rating' | 'textarea' | 'text' | 'quotes' | 'select' | 'boolean';
export type FieldStage = 'mid_period' | 'final_review';
export type MemberRole = 'admin' | 'member';
export type MemberStatus = 'active' | 'invited';
export type CycleStatus = 'active' | 'completed' | 'upcoming';

export interface QuoteItem {
  text: string;
  page?: string;
}

export type FieldValue = string | number | boolean | QuoteItem[];

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  reminderEmail: string;
  photoURL?: string;
  remindersEnabled: boolean;
  createdAt?: string;
  updatedAt: string;
}

export interface Club {
  id: string;
  name: string;
  description: string;
  inviteCode: string;
  ownerId: string;
  adminIds: string[];
  memberIds: string[];
  rotationOrder: string[];
  currentRotationIndex: number;
  spoilerLock: boolean;
  midPeriodReminderEnabled: boolean;
  deadlineReminderDaysBefore: number;
  accentTheme: AccentTheme;
  createdAt: string;
  updatedAt: string;
}

export interface ClubMember {
  id: string;
  clubId: string;
  userId?: string;
  name: string;
  email?: string;
  phone?: string;
  role: MemberRole;
  status: MemberStatus;
  remindersEnabled: boolean;
  joinedAt: string;
  updatedAt?: string;
}

export interface ClubMemberContact {
  id: string;
  clubId: string;
  userId?: string;
  email: string;
  phone?: string;
  updatedAt: string;
}

export interface ClubField {
  id: string;
  clubId: string;
  key: string;
  label: string;
  helperText?: string;
  type: FieldType;
  stage: FieldStage;
  required: boolean;
  spoilerProtected: boolean;
  options?: string[];
  order: number;
  archived: boolean;
  isCore?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ReadingCycle {
  id: string;
  clubId: string;
  monthKey: string;
  monthLabel: string;
  chooserMemberId?: string;
  chooserName: string;
  bookTitle: string;
  bookAuthor: string;
  bookCoverUrl?: string;
  bookSynopsis?: string;
  bookPages?: number;
  bookPublishedYear?: string;
  startDate: string;
  midPeriodDate: string;
  meetingDate: string;
  meetingTime?: string;
  meetingLocation?: string;
  meetingNotes?: string;
  status: CycleStatus;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

export interface MemberEntry {
  id: string;
  clubId: string;
  cycleId: string;
  userId: string;
  memberName: string;
  rating: number;
  values: Record<string, FieldValue>;
  hasMidPeriodSubmission: boolean;
  hasFinalSubmission: boolean;
  midPeriodSubmittedAt?: string;
  finalSubmittedAt?: string;
  updatedAt: string;
}

export interface ReminderLog {
  id: string;
  clubId: string;
  cycleId: string;
  type: 'mid_period' | 'deadline';
  recipientName: string;
  recipientEmail: string;
  subject: string;
  contributorsSummary?: string;
  deliveryMode: 'smtp' | 'brevo' | 'preview';
  status: 'sent' | 'preview' | 'failed';
  errorMessage?: string;
  sentAt: string;
}

export interface BookSearchResult {
  source: 'google_books' | 'open_library';
  externalId: string;
  title: string;
  author: string;
  coverUrl: string;
  synopsis: string;
  pages?: number;
  publishedYear?: string;
}

export interface ReminderRecipient {
  memberId: string;
  name: string;
  email: string;
  phone?: string;
  status: MemberStatus;
  hasMidPeriodOnly?: boolean;
  alreadyNotified: boolean;
}

export interface ReminderPreviewResponse {
  providerMode: 'smtp' | 'brevo' | 'preview';
  midPeriod: {
    date: string;
    enabled: boolean;
    contributorsSummary: string;
    pending: ReminderRecipient[];
    preview: { subject: string; text: string; html: string };
  };
  deadline: {
    meetingDate: string;
    daysBefore: number;
    contributorsSummary: string;
    pending: ReminderRecipient[];
    preview: { subject: string; text: string; html: string };
  };
  logs: ReminderLog[];
}
