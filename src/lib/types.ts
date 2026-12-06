export type DocType = '루트' | '브랜치' | '포크';

export interface Doc {
  id: number;
  title: string;
  type: DocType;
  parent: string | null;
  depth: number;
  sub: string;
  views: number;
  updated: string;
  created: string;
  body: string;
  updatedAt: string;
  createdAt: string;
  author: string;
  authorId: number | null;
  version: number;
  hasPassword: boolean;
  visibility: 'public' | 'password' | 'members';
  groups: Array<{ id: number; name: string }>;
  locked: boolean;
}

export type View = 'home' | 'doc' | 'my-docs' | 'profile' | 'tutorial' | 'patchnotes' | 'feedback' | 'notifications' | 'admin-stats' | 'admin-pending' | 'admin-ratelimit' | 'admin-groups';

export interface HistoryItem {
  id: number;
  action: string;
  changes: string;
  diff: string | null;
  revisionId: number | null;
  at: string;
  timeAgo: string;
  user: { id: number | null; name: string; username: string; avatar: string | null; primary_group: { id: number; name: string } | null } | null;
}

export interface RevisionItem {
  id: number;
  version: number;
  action: string;
  changes: string;
  diff: string | null;
  title: string;
  at: string;
  timeAgo: string;
}

export interface GroupMember {
  userId: number;
  name: string;
  username: string;
  role: string;
  avatar: string | null;
  primaryGroup: string | null;
}

export interface Group {
  id: number;
  name: string;
  created_at: string;
  memberCount: number;
  members: GroupMember[];
}

export interface GroupUser {
  id: number;
  name: string;
  username: string;
  role: string;
  avatar: string | null;
  primaryGroup: string | null;
}
