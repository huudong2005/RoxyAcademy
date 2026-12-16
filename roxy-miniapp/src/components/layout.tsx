import React, { useEffect } from 'react';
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
import { AuthProvider, useAuth } from '@/context/authContext';
import { BadgeProvider, useAccountBadge } from '@/context/badgeContext';
import AccountPage from '@/pages/AccountPage';
import CourseDetailPage from '@/pages/CourseDetailPage';
import CourseRegisterPage from '@/pages/CourseRegisterPage';
import CoursesPage from '@/pages/CoursesPage';
import EvaluationsPage from '@/pages/EvaluationsPage';
import HomeworksPage from '@/pages/HomeworksPage';
import LoginPage from '@/pages/LoginPage';
import NewsfeedPage from '@/pages/NewsfeedPage';
import NotificationsPage from '@/pages/NotificationsPage';
import SchedulesPage from '@/pages/SchedulesPage';
import TodayPage from '@/pages/TodayPage';
import TuitionsPage from '@/pages/TuitionsPage';

function resolveActiveTab(pathname: string): TabKey {
  if (pathname.startsWith('/schedules')) return '/schedules';
  if (pathname.startsWith('/homeworks')) return '/homeworks';
  if (pathname.startsWith('/tuitions')) return '/tuitions';
  if (pathname.startsWith('/account')) return '/account';
  return '/today';
}

function AuthenticatedShell() {
  const { initializing, isAuthenticated } = useAuth();
  const { hasNewBadge, refreshBadge } = useAccountBadge();
  const location = useLocation();
  const navigate = useNavigate();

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
    return (
      <LoginPage
        onLoginSuccess={() => {
          navigate('/today', { replace: true });
        }}
      />
    );
  }

  const activeTab = resolveActiveTab(location.pathname);

  return (
    <div className="flex min-h-dvh w-full flex-col bg-mint-canvas text-ink">
      <AppHeader />

      <main className="flex-1 overflow-y-auto">
        <Routes>
          <Route
            path="/"
            element={<TodayPage />}
          />
          <Route
            path="/today"
            element={<TodayPage />}
          />
          <Route
            path="/schedules"
            element={<SchedulesPage />}
          />
          <Route
            path="/homeworks"
            element={<HomeworksPage />}
          />
          <Route
            path="/tuitions"
            element={<TuitionsPage />}
          />
          <Route
            path="/account"
            element={<AccountPage />}
          />
          <Route
            path="/evaluations"
            element={<EvaluationsPage />}
          />
          <Route
            path="/newsfeed"
            element={<NewsfeedPage />}
          />
          <Route
            path="/notifications"
            element={<NotificationsPage />}
          />
          <Route
            path="/courses"
            element={<CoursesPage />}
          />
          <Route
            path="/courses/:id"
            element={<CourseDetailPage />}
          />
          <Route
            path="/courses/:id/register"
            element={<CourseRegisterPage />}
          />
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
