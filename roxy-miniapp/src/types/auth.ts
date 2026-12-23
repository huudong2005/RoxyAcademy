export type MiniAppAllowedRole = 'Parent' | 'Teacher';

export const MINIAPP_ROLE_FORBIDDEN_MESSAGE =
  'Zalo Mini App chỉ dành cho Phụ huynh và Giáo viên.';

export function isMiniAppAllowedRole(
  role?: string | null
): role is MiniAppAllowedRole {
  return role === 'Parent' || role === 'Teacher';
}

export interface UserInfo {
  id: number;
  fullName: string;
  role: 'SuperAdmin' | 'BranchManager' | 'Teacher' | 'Parent' | 'Student';
  branchId: number | null;
  branchName?: string | null;
  preferredLanguage: string;
  phoneNumber: string;
  email: string | null;
  avatarUrl: string | null;
}

export interface LoginResponse {
  accessToken: string;
  expiresAt: string;
  user: UserInfo;
}

export interface ZaloLoginRequest {
  accessToken: string;
}

export interface ZaloLoginResponse {
  needsLink: boolean;
  accessToken: string | null;
  expiresAt: string | null;
  user: UserInfo | null;
}

export interface ZaloLinkRequest {
  accessToken: string;
  phoneToken: string;
}

export interface ZaloLinkResponse {
  needsLink: false;
  accessToken: string;
  expiresAt: string;
  user: UserInfo;
}

export interface StudentActiveClassDto {
  classId: number;
  className: string;
  courseName: string;
  teacherName: string | null;
  branchName: string;
}

export interface StudentSummary {
  id: number;
  fullName: string;
  dob?: string | null;
  gender?: string | null;
  parentId?: number | null;
  parentName?: string | null;
  parentPhone?: string | null;
  branchId?: number | null;
  branchName?: string | null;
  school?: string | null;
  grade?: string | null;
  avatarUrl?: string | null;
  status?: string;
  activeClasses?: StudentActiveClassDto[];
}

export type StudentDto = StudentSummary;
