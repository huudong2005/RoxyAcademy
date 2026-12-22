import React, { useEffect, useState } from 'react';
import {
  App,
  Route,
  SnackbarProvider,
  ZMPRouter,
  useLocation,
  useNavigate,
} from 'zmp-ui';
import { Routes, Navigate } from 'react-router-dom';
import logo from '@/assets/logo-roxy-v2.svg';
import AppHeader from '@/components/AppHeader';
import BottomNavBar, { type TabKey } from '@/components/BottomNavBar';
import TeacherBottomNavBar, {
  type TeacherTabKey,
} from '@/components/TeacherBottomNavBar';
import { AuthProvider, useAuth } from '@/context/authContext';
import { BadgeProvider, useAccountBadge } from '@/context/badgeContext';
import AccountPage from '@/pages/AccountPage';
import CourseDetailPage from '@/pages/CourseDetailPage';
import CourseRegisterPage from '@/pages/CourseRegisterPage';
import CoursesPage from '@/pages/CoursesPage';
import EvaluationsPage from '@/pages/EvaluationsPage';
import GuestPage from '@/pages/GuestPage';
import HomeworksPage from '@/pages/HomeworksPage';
import LoginPage from '@/pages/LoginPage';
import NewsfeedPage from '@/pages/NewsfeedPage';
import NotificationsPage from '@/pages/NotificationsPage';
import SchedulesPage from '@/pages/SchedulesPage';
import TodayPage from '@/pages/TodayPage';
import TuitionsPage from '@/pages/TuitionsPage';
import TeacherAccountPage from '@/pages/teacher/TeacherAccountPage';
import TeacherAttendancePage from '@/pages/teacher/TeacherAttendancePage';
import TeacherEvaluationsPage from '@/pages/teacher/TeacherEvaluationsPage';
import TeacherHomeworkCreatePage from '@/pages/teacher/TeacherHomeworkCreatePage';
import TeacherHomeworksPage from '@/pages/teacher/TeacherHomeworksPage';
import TeacherLeaveRequestCreatePage from '@/pages/teacher/TeacherLeaveRequestCreatePage';
import TeacherLeaveRequestsPage from '@/pages/teacher/TeacherLeaveRequestsPage';
import TeacherMessageComposePage from '@/pages/teacher/TeacherMessageComposePage';
import TeacherMessagesPage from '@/pages/teacher/TeacherMessagesPage';
import TeacherSchedulesPage from '@/pages/teacher/TeacherSchedulesPage';
import TeacherTodayPage from '@/pages/teacher/TeacherTodayPage';

function resolveActiveTab(pathname: string): TabKey {
  if (pathname.startsWith('/schedules')) return '/schedules';
  if (pathname.startsWith('/homeworks')) return '/homeworks';
  if (pathname.startsWith('/tuitions')) return '/tuitions';
  if (pathname.startsWith('/account')) return '/account';
  return '/today';
}

function resolveTeacherActiveTab(pathname: string): TeacherTabKey {
  if (pathname.startsWith('/teacher/schedules')) return '/teacher/schedules';
  if (pathname.startsWith('/teacher/homeworks')) return '/teacher/homeworks';
  if (pathname.startsWith('/teacher/evaluations')) return '/teacher/evaluations';
  if (
    pathname.startsWith('/teacher/account') ||
    pathname.startsWith('/teacher/leave-requests')
  ) {
    return '/teacher/account';
  }
  return '/teacher/today';
}

function AuthenticatedShell() {
  const { initializing, isAuthenticated, user } = useAuth();
  const { hasNewBadge, refreshBadge } = useAccountBadge();
  const location = useLocation();
  const navigate = useNavigate();
  const [showLoginScreen, setShowLoginScreen] = useState(false);
  const [loginReason, setLoginReason] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!initializing && !isAuthenticated) {
      setShowLoginScreen(false);
      setLoginReason(undefined);
    }
  }, [initializing, isAuthenticated]);

  useEffect(() => {
    if (!initializing && isAuthenticated) {
      void refreshBadge();
    }
  }, [initializing, isAuthenticated, location.pathname, refreshBadge]);

  if (initializing) {
    return (
      <div
        className="flex min-h-dvh flex-col items-center justify-center bg-mint-canvas px-6 pb-6 text-center"
        style={{ paddingTop: 'var(--roxy-screen-safe-top)' }}
      >
        <img
          src={logo}
          alt="Roxy Academy"
          className="mb-4 h-14 w-auto animate-pulse"
        />
        <p className="text-xs font-medium text-ink-secondary">
          Đang kiểm tra phiên đăng nhập...
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    if (showLoginScreen) {
      return (
        <LoginPage
          loginReason={loginReason}
          onBackToGuest={() => {
            setShowLoginScreen(false);
            setLoginReason(undefined);
          }}
          onLoginSuccess={(loggedInUser) => {
            setShowLoginScreen(false);
            setLoginReason(undefined);
            navigate(
              loggedInUser.role === 'Teacher' ? '/teacher/today' : '/today',
              { replace: true }
            );
          }}
        />
      );
    }

    return (
      <GuestPage
        onRequestLogin={(reason) => {
          setLoginReason(reason);
          setShowLoginScreen(true);
        }}
      />
    );
  }

  const isTeacher = user?.role === 'Teacher';

  if (isTeacher) {
    const teacherActiveTab = resolveTeacherActiveTab(location.pathname);

    return (
      <div className="flex min-h-dvh w-full flex-col bg-mint-canvas text-ink">
        <AppHeader />

        <main className="flex-1 overflow-y-auto">
          <Routes>
            <Route path="/teacher/today" element={<TeacherTodayPage />} />
            <Route
              path="/teacher/schedules"
              element={<TeacherSchedulesPage />}
            />
            <Route
              path="/teacher/attendance/:scheduleId"
              element={<TeacherAttendancePage />}
            />
            <Route
              path="/teacher/homeworks"
              element={<TeacherHomeworksPage />}
            />
            <Route
              path="/teacher/homeworks/create"
              element={<TeacherHomeworkCreatePage />}
            />
            <Route
              path="/teacher/evaluations"
              element={<TeacherEvaluationsPage />}
            />
            <Route path="/teacher/account" element={<TeacherAccountPage />} />
            <Route
              path="/teacher/leave-requests"
              element={<TeacherLeaveRequestsPage />}
            />
            <Route
              path="/teacher/leave-requests/create"
              element={<TeacherLeaveRequestCreatePage />}
            />
            <Route
              path="/teacher/newsfeed"
              element={<NewsfeedPage topBar="teacher" />}
            />
            <Route
              path="/teacher/messages"
              element={<TeacherMessagesPage />}
            />
            <Route
              path="/teacher/messages/compose"
              element={<TeacherMessageComposePage />}
            />
            <Route
              path="/teacher/notifications"
              element={<NotificationsPage topBar="teacher" />}
            />
            <Route
              path="*"
              element={<Navigate to="/teacher/today" replace />}
            />
          </Routes>
        </main>

        <TeacherBottomNavBar
          activeTab={teacherActiveTab}
          onSelectTab={(tab) => {
            navigate(tab);
          }}
        />
      </div>
    );
  }

  const activeTab = resolveActiveTab(location.pathname);

  return (
    <div className="flex min-h-dvh w-full flex-col bg-mint-canvas text-ink">
      <AppHeader />

      <main className="flex-1 overflow-y-auto">
        <Routes>
          <Route path="/" element={<TodayPage />} />
          <Route path="/today" element={<TodayPage />} />
          <Route path="/schedules" element={<SchedulesPage />} />
          <Route path="/homeworks" element={<HomeworksPage />} />
          <Route path="/tuitions" element={<TuitionsPage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/evaluations" element={<EvaluationsPage />} />
          <Route path="/newsfeed" element={<NewsfeedPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/courses" element={<CoursesPage />} />
          <Route path="/courses/:id" element={<CourseDetailPage />} />
          <Route path="/courses/:id/register" element={<CourseRegisterPage />} />
          <Route path="*" element={<Navigate to="/today" replace />} />
        </Routes>
      </main>

      <BottomNavBar
        activeTab={activeTab}
        hasAccountBadge={hasNewBadge}
        onSelectTab={(tab) => {
          navigate(tab);
        }}
      />
    </div>
  );
}

const Layout = () => {
  return (
    <App theme="light">
      <SnackbarProvider>
        <AuthProvider>
          <BadgeProvider>
            <ZMPRouter>
              <AuthenticatedShell />
            </ZMPRouter>
          </BadgeProvider>
        </AuthProvider>
      </SnackbarProvider>
    </App>
  );
};

export default Layout;
