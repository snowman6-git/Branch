export type DocType = '루트' | '브랜치' | '포크';

export interface DocRow {
  id: number;
  title: string;
  type: DocType;
  parent_id: number | null;
  parent_title: string | null;
  depth: number;
  summary: string;
  body: string;
  views: number;
  author: string;
  author_id: number | null;
  author_name: string | null;
  password_hash: string | null;
  visibility: string;
  version: number;
  updated_at: string;
  created_at: string;
}

export interface UserRow {
  id: number;
  username: string;
  name: string;
  password_hash: string;
  role: string;
  status: string;
  avatar: string | null;
  theme: string;
  default_visibility: string;
  default_group_mode: string;
  default_groups: string;
  primary_group_id: number | null;
  created_at: string;
}

export interface HistoryRow {
  id: number;
  doc_id: number;
  user_id: number | null;
  user_name: string | null;
  user_username: string | null;
  user_avatar: string | null;
  user_primary_group_id: number | null;
  user_primary_group: string | null;
  action: string;
  changes: string;
  diff: string | null;
  revision_id: number | null;
  at: string;
}


export interface PatchNoteRow {
  id: number;
  author_id: number;
  category: string;
  body: string;
  created_at: string;
  updated_at: string;
  author_name: string;
  author_username: string;
  author_avatar: string | null;
  author_primary_group_id: number | null;
  author_primary_group: string | null;
}


export interface FeedbackRow {
  id: number;
  author_id: number;
  body: string;
  status: string;
  created_at: string;
  updated_at: string;
  author_name: string;
  author_username: string;
  author_avatar: string | null;
  author_primary_group_id: number | null;
  author_primary_group: string | null;
  likes: number;
  dislikes: number;
  my_vote: 'like' | 'dislike' | null;
}


export interface AnnouncementRow {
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


export interface GroupRow {
  id: number;
  name: string;
  created_at: string;
}

export interface GroupWithMembers extends GroupRow {
  memberCount: number;
  members: Array<{ userId: number; name: string; username: string; role: string; avatar: string | null }>;
}


export interface FeedbackCommentRow {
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


export interface NotificationRow {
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
