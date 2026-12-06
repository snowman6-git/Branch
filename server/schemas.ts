import { z } from 'zod';

// ---- 공통 ----
const username = z.string().trim().toLowerCase().min(3, '아이디는 3자 이상이어야 해요.').max(24, '아이디는 24자 이하여야 해요.').regex(/^[a-z0-9_-]+$/, '아이디는 영문/숫자/_/- 만 가능해요.');
const password = z.string().min(4, '비밀번호는 4자 이상이어야 해요.').max(200, '비밀번호는 너무 길어요.');
const name = z.string().trim().min(1, '닉네임이 필요해요.').max(40, '닉네임은 40자 이내로 해주세요.');
const docType = z.enum(['루트', '브랜치', '포크']);
const visibility = z.enum(['public', 'password', 'members']);
const groupId = z.number().int().positive();
const userId = z.number().int().positive();

// ---- auth ----
export const signupSchema = z.object({
  username,
  name,
  password,
  role: z.enum(['관리자', '사용자']).optional(),
  keep: z.boolean().optional(),
});

export const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1, '아이디가 필요해요.').max(24),
  password: z.string().min(1, '비밀번호가 필요해요.').max(200),
  keep: z.boolean().optional(),
});

// ---- docs ----
export const createDocSchema = z.object({
  title: z.string().trim().min(1, '제목이 필요해요.').max(100, '제목은 100자 이내로 해주세요.'),
  parent: z.string().trim().max(100, '상위문서 제목도 100자 이내로 해주세요.').nullable().optional(),
  type: docType.optional(),
  summary: z.string().max(400).optional(),
  body: z.string().max(10000).optional(),
  visibility: visibility.optional(),
  groups: z.array(groupId).max(20).optional(),
  password: z.string().trim().max(200).optional(),
  memo: z.string().trim().max(200, '변경 내역은 200자 이내로 해주세요.').optional(),
});

export const updateDocSchema = z.object({
  title: z.string().trim().min(1, '제목이 필요해요.').max(100, '제목은 100자 이내로 해주세요.').optional(),
  summary: z.string().max(400).optional(),
  body: z.string().max(10000).optional(),
  visibility: visibility.optional(),
  groups: z.array(groupId).max(20).optional(),
  password: z.string().trim().max(200).optional(),
  memo: z.string().trim().max(200, '변경 내역은 200자 이내로 해주세요.').optional(),
  expectedVersion: z.number().int().positive().optional(),
});

export const unlockDocSchema = z.object({
  password: z.string().max(200).optional(),
});

export const docPasswordSchema = z.object({
  password: z.string().trim().max(200).optional(),
});

// ---- avatar ----
export const avatarSchema = z.object({
  url: z.string().trim().regex(/^\/api\/uploads\/[\w.-]+$/, '프로필 사진은 /api/uploads/ 경로에서만 가능해요.').or(z.literal('')),
});

export const meNameSchema = z.object({
  name: z.string().trim().min(1, '닉네임이 필요해요.').max(40, '닉네임은 40자 이내로 해주세요.'),
});

// ---- 변경 이력 추가 ----
export const customHistorySchema = z.object({
  action: z.string().trim().min(1, '기록 유형이 필요해요.').max(20, '기록 유형은 20자 이내로 해주세요.'),
  changes: z.string().trim().min(1, '변경 내용이 필요해요.').max(200, '변경 내용은 200자 이내로 해주세요.'),
});

// ---- groups ----
export const createGroupSchema = z.object({
  name: z.string().trim().min(1, '그룹 이름이 필요해요.').max(30, '그룹 이름은 30자 이내로 해주세요.'),
});

export const updateGroupSchema = z.object({
  name: z.string().trim().min(1, '그룹 이름이 필요해요.').max(30, '그룹 이름은 30자 이내로 해주세요.'),
});

export const addMemberSchema = z.object({
  userId,
});

export const setRoleSchema = z.object({
  role: z.enum(['관리자', '사용자']),
});

// ---- 변경 내역 수정 ----
export const updateHistoryEntrySchema = z.object({
  changes: z.string().trim().min(1, '변경 내용이 필요해요.').max(200, '변경 내용은 200자 이내로 해주세요.'),
});

// ---- patch notes ----
export const createPatchNoteSchema = z.object({
  category: z.enum(['bug', 'feature', 'security', 'optimization']),
  body: z.string().trim().min(1, '내용을 입력해 주세요.').max(1000, '패치노트는 1000자 이내로 해주세요.'),
});

// ---- announcements (전역 배너 공지) ----
export const createAnnouncementSchema = z.object({
  body: z.string().trim().min(1, '공지 내용을 입력해 주세요.').max(300, '공지는 300자 이내로 해주세요.'),
});

// ---- feedback ----
export const createFeedbackSchema = z.object({
  body: z.string().trim().min(1, '내용을 입력해주세요.').max(500, '피드백은 500자 이내로 해주세요.'),
});

export const updateFeedbackStatusSchema = z.object({
  status: z.enum(['unverified', 'done', 'progress', 'pending', 'rejected']),
});

// ---- 피드백 댓글 ----
export const createFeedbackCommentSchema = z.object({
  body: z.string().trim().min(1, '댓글을 입력해주세요.').max(500, '댓글은 500자 이내로 해주세요.'),
});

// ---- 피드백 좋아요/싫어요 ----
export const feedbackVoteSchema = z.object({
  vote: z.enum(['like', 'dislike']),
});

// ---- 가입 승인 — 그룹 지정 옵션 ----
export const approveUserSchema = z.object({
  groupId: z.number().int().positive().optional(),
});

// ---- 새 문서 기본값 ----
export const updateUserDefaultsSchema = z.object({
  visibility: visibility.optional(),
  groups: z.array(groupId).max(20).optional(),
});

// ---- 대표 그룹 ----
export const updatePrimaryGroupSchema = z.object({
  groupId: z.number().int().positive().nullable().optional(),
});

// ---- rate limits ----
export const rateLimitSchema = z.object({
  windowSec: z.number().int().positive().max(3600).optional(),
  categories: z.object({
    signup: z.number().int().positive().max(1000).optional(),
    login: z.number().int().positive().max(1000).optional(),
    dbWrite: z.number().int().positive().max(1000).optional(),
    dbRead: z.number().int().positive().max(1000).optional(),
    default: z.number().int().positive().max(1000).optional(),
  }).optional(),
});

// ---- generic body validator ----
export function validate<T>(schema: z.ZodType<T>, body: unknown): { success: true; data: T } | { success: false; error: string } {
  const result = schema.safeParse(body);
  if (result.success) return { success: true, data: result.data };
  const issue = result.error.issues[0];
  if (!issue) return { success: false, error: '입력값이 잘못됐어요.' };
  // 한국어 매핑 — zod 기본 영어 메시지를 최대한 한국어로 번역
  const raw = issue.message ?? '';
  const path = issue.path?.length ? issue.path[0] : '';
  let message: string;
  if (raw.includes('Invalid input')) {
    message = path ? `${path} 형식이 잘못됐어요.` : '입력값 형식이 잘못됐어요.';
  } else if (raw.includes('Too small')) {
    message = `${path || '값'}이(가) 최소 기준보다 작아요.`;
  } else if (raw.includes('Too big')) {
    message = `${path || '값'}이(가) 최대 기준보다 커요.`;
  } else if (raw.includes('Invalid option')) {
    message = `${path || '값'} 값이 지원하지 않는 유형이에요.`;
  } else if (raw.includes('Unrecognized key')) {
    message = path ? `알 수 없는 필드예요: ${path}` : '알 수 없는 필드예요.';
  } else {
    message = raw;
  }
  return { success: false, error: message };
}
