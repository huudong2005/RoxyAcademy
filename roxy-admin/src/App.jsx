import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import MonthlyReport from './pages/MonthlyReport';
import Courses from './pages/Courses';
import Curriculum from './pages/Curriculum';
import CourseCurriculum from './pages/CourseCurriculum';
import CourseRegistrations from './pages/CourseRegistrations';
import Students from './pages/Students';
import ClassList from './pages/ClassList';
import Schedules from './pages/Schedules';
import Holidays from './pages/Holidays';
import Attendance from './pages/Attendance';
import Tuitions from './pages/Tuitions';
import Payments from './pages/Payments';
import Homeworks from './pages/Homeworks';
import Grades from './pages/Grades';
import Evaluations from './pages/Evaluations';
import TeacherAttendances from './pages/TeacherAttendances';
import DailyTeacherAttendance from './pages/DailyTeacherAttendance';
import LeaveRequests from './pages/LeaveRequests';
import Branches from './pages/Branches';
import BranchDetail from './pages/BranchDetail';
import Blocks from './pages/Blocks';
import Teachers from './pages/Teachers';
import Messages from './pages/Messages';
import Newsfeed from './pages/Newsfeed';
import AdminLayout from './layouts/AdminLayout';
import ProtectedRoute from './components/ProtectedRoute';
import AuthProvider from './context/AuthProvider';
import BlocksProvider from './context/BlocksProvider';

const ALL_ROLES = ['SuperAdmin', 'BranchManager', 'Teacher', 'Parent', 'Student'];
const STAFF_ROLES = ['SuperAdmin', 'BranchManager'];
const EVAL_ROLES = ['SuperAdmin', 'BranchManager', 'Teacher'];
const TUITION_ROLES = ['SuperAdmin', 'BranchManager', 'Parent', 'Student'];
const PAYMENT_ROLES = ['SuperAdmin', 'BranchManager', 'Parent'];
const SUPERADMIN_ONLY = ['SuperAdmin'];

export default function App() {
  return (
    <AuthProvider>
      <BlocksProvider>
        <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />

          <Route element={<ProtectedRoute />}>
            <Route element={<AdminLayout />}>
              <Route element={<ProtectedRoute allowedRoles={ALL_ROLES} />}>
                <Route path="/" element={<Dashboard />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/students" element={<Students />} />
                <Route path="/classes" element={<ClassList />} />
                <Route path="/schedules" element={<Schedules />} />
                <Route path="/attendance" element={<Attendance />} />
                <Route path="/homeworks" element={<Homeworks />} />
                <Route path="/grades" element={<Grades />} />
                <Route path="/leave-requests" element={<LeaveRequests />} />
                <Route path="/messages" element={<Messages />} />
                <Route path="/newsfeed" element={<Newsfeed />} />
              </Route>

              <Route element={<ProtectedRoute allowedRoles={STAFF_ROLES} />}>
                <Route path="/reports" element={<MonthlyReport />} />
                <Route path="/monthly-report" element={<MonthlyReport />} />
                <Route path="/courses" element={<Courses />} />
                <Route path="/course-registrations" element={<CourseRegistrations />} />
                <Route path="/holidays" element={<Holidays />} />
                <Route path="/teachers" element={<Teachers />} />
                <Route path="/teacher-attendance" element={<DailyTeacherAttendance />} />
                <Route path="/teacher-attendances" element={<TeacherAttendances />} />
              </Route>

              <Route element={<ProtectedRoute allowedRoles={EVAL_ROLES} />}>
                <Route path="/evaluations" element={<Evaluations />} />
                <Route path="/curriculum" element={<Curriculum />} />
                <Route path="/courses/:courseId/curriculum" element={<CourseCurriculum />} />
              </Route>

              <Route element={<ProtectedRoute allowedRoles={TUITION_ROLES} />}>
                <Route path="/tuitions" element={<Tuitions />} />
              </Route>

              <Route element={<ProtectedRoute allowedRoles={PAYMENT_ROLES} />}>
                <Route path="/payments" element={<Payments />} />
              </Route>

              <Route element={<ProtectedRoute allowedRoles={SUPERADMIN_ONLY} />}>
                <Route path="/branches" element={<Branches />} />
                <Route path="/branches/:id" element={<BranchDetail />} />
                <Route path="/blocks" element={<Blocks />} />
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </BrowserRouter>
      </BlocksProvider>
    </AuthProvider>
  );
}
