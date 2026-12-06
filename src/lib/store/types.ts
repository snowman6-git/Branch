import type { Group } from '../types';

export type DocVisibility = 'public' | 'password' | 'members';

export interface Me {
  id: number;
  username: string;
  name: string;
  role: string;
  status: 'pending' | 'approved' | 'rejected';
  initial: string;
  avatar: string | null;
  theme: 'light' | 'dark';
  default_visibility: 'public' | 'password' | 'members';
  default_groups: Array<{ id: number; name: string }>;
  primary_group: { id: number; name: string } | null;
  groups: Array<{ id: number; name: string }>;
}

export interface Stats {
  total: number;
  root: number;
  branch: number;
  users: number;
}



export interface AdminGroups {
  groups: Group[];
}

export interface PendingUser {
  id: number;
  username: string;
  name: string;
  role: string;
  initial: string;
  avatar: string | null;
  primary_group: { id: number; name: string } | null;
  groups: Array<{ id: number; name: string }>;
}



export interface PatchNote {
  id: number;
  author_id: number;
  category: 'bug' | 'feature' | 'security' | 'optimization';
  body: string;
  created_at: string;
  updated_at: string;
  author_name: string;
  author_username: string;
  author_avatar: string | null;
  author_primary_group: string | null;
}



export interface Announcement {
  id: number;
  author_id: number;
  body: string;
  is_active: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  author_name: string;
  author_username: string;
  author_avatar: string | null;
}



export interface FeedbackItem {
  id: number;
  author_id: number;
  body: string;
  status: 'unverified' | 'done' | 'progress' | 'pending' | 'rejected';
  created_at: string;
  updated_at: string;
  author_name: string;
  author_username: string;
  author_avatar: string | null;
  author_primary_group: string | null;
  likes: number;
  dislikes: number;
  my_vote: 'like' | 'dislike' | null;
}



export interface RateLimitConfig {
  windowSec: number;
  categories: {
    signup: number;
    login: number;
    dbWrite: number;
    dbRead: number;
    default: number;
  };
}

export interface RateLimitResult {
  config: RateLimitConfig;
  excludedIps: string[];
}


export interface ServerLogEntry {
  id: number;
  ts: string;
  method: string;
  path: string;
  status: number;
  ip: string;
  durationMs: number;
  userAgent: string;
}

export interface TrafficStats {
  total: number;
  today: number;
  totalBytes: number;
  todayBytes: number;
  uniqueIps: number;
  topIps: Array<{ ip: string; count: number }>;
  topToday: Array<{ ip: string; count: number }>;
}

export interface DbStats {
  sizeBytes: number;
  pageCount: number;
  pageSize: number;
}

export interface ServerStats {
  db: DbStats;
  traffic: TrafficStats;
  logs: ServerLogEntry[];
  uptimeSeconds: number;
}

export interface OrphanImage {
  filename: string;
  sizeBytes: number;
  mtimeMs: number;
  recent: boolean;
}

export interface OrphanImagesResult {
  orphans: OrphanImage[];
  totalBytes: number;
  count: number;
  deleted?: number;
  freedBytes?: number;
}



export interface SSENotification {
  id: number;
  user_id: number;
  type: 'feedback_status' | 'feedback_comment' | 'feedback_reply';
  body: string;
  actor_id: number | null;
  actor_name: string | null;
  feedback_id: number | null;
  read: number;
  created_at: string;
}

export interface SSEEvent {
  type: 'docs' | 'groups' | 'pending' | 'history' | 'stats' | 'users' | 'announcement' | 'feedback' | 'notification';
  docId?: number;
  groupId?: number;
  userId?: number;
  feedbackId?: number;
  notification?: SSENotification;
}

export interface FeedbackComment {
  id: number;
  feedback_id: number;
  author_id: number;
  body: string;
  created_at: string;
  author_name: string;
  author_username: string;
  author_avatar: string | null;
  author_primary_group_id: number | null;
  author_primary_group: string | null;
}

export interface NotificationItem {
  id: number;
  user_id: number;
  type: 'feedback_status' | 'feedback_comment' | 'feedback_reply';
  body: string;
  actor_id: number | null;
  actor_name: string | null;
  feedback_id: number | null;
  read: number;
  created_at: string;
}



export interface PresenceUser {
  userId: number;
  name: string;
  avatar: string | null;
  color: string;
  lastSeen: number;
  editing: boolean;
  guest?: boolean;
}



export interface EditRequestEvent {
  requesterId: number;
  requesterName: string;
  docId: number;
}



export interface EditResponseEvent {
  userId: number;
  userName: string;
  accept: boolean;
  docId: number;
}



export interface Delta { start: number; end: number; insert: string }



export type TypingEvent = { userId: number; userName: string; delta: { start: number; end: number; insert: string } | null; fullDraft: string | null; cursor: number | null; docId: number };


export interface DiffLine { type: 'add' | 'remove' | 'context'; line: string; }
export interface DiffPayload { lines: DiffLine[]; overflow: number; summary: string | null; }

