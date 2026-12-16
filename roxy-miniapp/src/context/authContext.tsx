import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import axiosClient, { setOnUnauthorizedHandler } from '@/api/axiosClient';
import { parseUtcDate } from '@/types/academic';
import {
  isMiniAppAllowedRole,
  MINIAPP_ROLE_FORBIDDEN_MESSAGE,
  type StudentSummary,
  type UserInfo,
} from '@/types/auth';
import {
  clearAuthSession,
  loadAuthSession,
  loadStorageData,
  saveAuthSession,
  saveStorageData,
  STORAGE_KEYS,
} from '@/utils/storage';

interface AuthContextValue {
  initializing: boolean;
  isAuthenticated: boolean;
  user: UserInfo | null;
  students: StudentSummary[];
  studentsLoading: boolean;
  activeStudent: StudentSummary | null;
  selectStudent: (studentId: number) => void;
  completeLogin: (payload: {
    accessToken: string;
    expiresAt: string;
    user: UserInfo;
  }) => Promise<UserInfo>;
  updateUser: (nextUser: UserInfo) => Promise<void>;
  refreshProfileAndStudents: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [initializing, setInitializing] = useState(true);
  const [user, setUser] = useState<UserInfo | null>(null);
  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [activeStudentId, setActiveStudentId] = useState<number | null>(null);

  const fetchStudentsList = useCallback(async () => {
    setStudentsLoading(true);
    try {
      const res = await axiosClient.get('/Students', {
        params: { page: 1, pageSize: 50 },
      });
      const data = res.data;
      const list: StudentSummary[] = Array.isArray(data?.items)
        ? data.items
        : Array.isArray(data)
        ? data
        : [];
      setStudents(list);

      const stored = await loadStorageData([STORAGE_KEYS.ACTIVE_STUDENT_ID]);
      const savedId = stored[STORAGE_KEYS.ACTIVE_STUDENT_ID]
        ? Number(stored[STORAGE_KEYS.ACTIVE_STUDENT_ID])
        : null;

      if (savedId && list.some((s) => s.id === savedId)) {
        setActiveStudentId(savedId);
      } else if (list.length > 0) {
        setActiveStudentId(list[0].id);
        await saveStorageData({
          [STORAGE_KEYS.ACTIVE_STUDENT_ID]: list[0].id,
        });
      } else {
        setActiveStudentId(null);
      }
    } catch {
      setStudents([]);
      setActiveStudentId(null);
    } finally {
      setStudentsLoading(false);
    }
  }, []);

  const updateUser = useCallback(async (nextUser: UserInfo) => {
    setUser(nextUser);
    const currentSession = await loadAuthSession();
    if (currentSession.accessToken && currentSession.expiresAt) {
      await saveAuthSession({
        accessToken: currentSession.accessToken,
        expiresAt: currentSession.expiresAt,
        user: nextUser,
      });
    }
  }, []);

  const refreshProfileAndStudents = useCallback(async () => {
    const meRes = await axiosClient.get<UserInfo>('/Auth/me');
    const verifiedUser = meRes.data;
    if (!isMiniAppAllowedRole(verifiedUser?.role)) {
      await clearAuthSession();
      setUser(null);
      setStudents([]);
      setActiveStudentId(null);
      throw new Error(MINIAPP_ROLE_FORBIDDEN_MESSAGE);
    }
    setUser(verifiedUser);

    const currentSession = await loadAuthSession();
    if (currentSession.accessToken && currentSession.expiresAt) {
      await saveAuthSession({
        accessToken: currentSession.accessToken,
        expiresAt: currentSession.expiresAt,
        user: verifiedUser,
      });
    }

    if (verifiedUser.role === 'Parent') {
      await fetchStudentsList();
    } else {
      setStudents([]);
      setActiveStudentId(null);
      setStudentsLoading(false);
    }
  }, [fetchStudentsList]);

  const logout = useCallback(async () => {
    await clearAuthSession();
    setUser(null);
    setStudents([]);
    setActiveStudentId(null);
  }, []);

  useEffect(() => {
    setOnUnauthorizedHandler(() => {
      setUser(null);
      setStudents([]);
      setActiveStudentId(null);
    });
    return () => setOnUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    let ignore = false;

    const bootstrap = async () => {
      setInitializing(true);
      try {
        const session = await loadAuthSession();
        const parsedExpiry = parseUtcDate(session.expiresAt);
        const hasValidExpiry =
          parsedExpiry !== null && parsedExpiry.getTime() > Date.now();

        if (session.accessToken && hasValidExpiry) {
          if (session.user && isMiniAppAllowedRole(session.user.role) && !ignore) {
            setUser(session.user);
          }
          try {
            const meRes = await axiosClient.get<UserInfo>('/Auth/me');
            if (!ignore) {
              if (!isMiniAppAllowedRole(meRes.data?.role)) {
                await clearAuthSession();
                setUser(null);
                setStudents([]);
                setActiveStudentId(null);
                return;
              }
              setUser(meRes.data);
              await saveAuthSession({
                accessToken: session.accessToken,
                expiresAt: session.expiresAt!,
                user: meRes.data,
              });
              if (meRes.data.role === 'Parent') {
                await fetchStudentsList();
              } else {
                setStudents([]);
                setActiveStudentId(null);
                setStudentsLoading(false);
              }
            }
          } catch {
            if (!ignore) {
              await clearAuthSession();
              setUser(null);
              setStudents([]);
              setActiveStudentId(null);
            }
          }
        } else {
          await clearAuthSession();
          if (!ignore) {
            setUser(null);
            setStudents([]);
            setActiveStudentId(null);
          }
        }
      } finally {
        if (!ignore) {
          setInitializing(false);
        }
      }
    };

    bootstrap();

    return () => {
      ignore = true;
    };
  }, [fetchStudentsList]);

  const completeLogin = useCallback(
    async (payload: {
      accessToken: string;
      expiresAt: string;
      user: UserInfo;
    }): Promise<UserInfo> => {
      if (!isMiniAppAllowedRole(payload.user?.role)) {
        await clearAuthSession();
        setUser(null);
        setStudents([]);
        setActiveStudentId(null);
        throw new Error(MINIAPP_ROLE_FORBIDDEN_MESSAGE);
      }

      await saveAuthSession(payload);
      let effectiveUser = payload.user;
      try {
        const meRes = await axiosClient.get<UserInfo>('/Auth/me');
        if (meRes.data) {
          if (!isMiniAppAllowedRole(meRes.data.role)) {
            await clearAuthSession();
            setUser(null);
            setStudents([]);
            setActiveStudentId(null);
            throw new Error(MINIAPP_ROLE_FORBIDDEN_MESSAGE);
          }
          effectiveUser = meRes.data;
          await saveAuthSession({
            accessToken: payload.accessToken,
            expiresAt: payload.expiresAt,
            user: effectiveUser,
          });
        }
      } catch (err: any) {
        if (err?.message === MINIAPP_ROLE_FORBIDDEN_MESSAGE) {
          throw err;
        }
        // Keep user from login response if /Auth/me fails transiently
      }

      setUser(effectiveUser);
      if (effectiveUser.role === 'Parent') {
        await fetchStudentsList();
      } else {
        setStudents([]);
        setActiveStudentId(null);
        setStudentsLoading(false);
      }
      return effectiveUser;
    },
    [fetchStudentsList]
  );

  const selectStudent = useCallback((studentId: number) => {
    setActiveStudentId(studentId);
    saveStorageData({
      [STORAGE_KEYS.ACTIVE_STUDENT_ID]: studentId,
    });
  }, []);

  const activeStudent =
    students.find((s) => s.id === activeStudentId) ||
    (students.length > 0 ? students[0] : null);

  return (
    <AuthContext.Provider
      value={{
        initializing,
        isAuthenticated: Boolean(user),
        user,
        students,
        studentsLoading,
        activeStudent,
        selectStudent,
        completeLogin,
        updateUser,
        refreshProfileAndStudents,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
