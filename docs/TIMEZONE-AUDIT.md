# Báo cáo rà soát múi giờ hiển thị (Timezone Audit)

- **Commit kiểm tra**: `cf7b425` (`cf7b425ba88d2bc9c4dc220147e62d643399222d`)
- **Phạm vi**: `RoxyAppBE/` (ASP.NET Core 9), `roxy-admin/` (React 19 + Vite), `roxy-miniapp/` (Zalo Mini App)
- **Môi trường đối chiếu QA**:
  - Máy kiểm thử ở múi giờ `SE Asia Standard Time (UTC+07:00)` (`Asia/Saigon`).
  - API (`localhost:5123`), Web Admin (`5173`/`5174`) và MSSQL (`Server=MSI;Database=RoxyAcademy`) **không chạy / không kết nối được** tại thời điểm kiểm tra, do đó chưa truy vấn trực tiếp được bản ghi `TESTREG_2011` từ DB thật.
  - QA đã đối chiếu trực tiếp mã nguồn kết hợp chạy thực nghiệm trên Node.js v22.19.0 ở `UTC+07:00` với đúng định dạng JSON mà EF Core + `System.Text.Json` xuất ra.

---

## Nguyên nhân gốc từ Backend (`RoxyAppBE`)

1. **`RoxyAppBE/RoxyAcademy.Api/Program.cs` (dòng 50)**: Chỉ gọi `builder.Services.AddControllers();`, không cấu hình `AddJsonOptions` hay custom `JsonConverter` cho `DateTime` / `DateTime?`.
2. **Lưu trữ & `DateTimeKind`**:
   - Toàn bộ cột ngày-giờ (`CreatedAt`, `UpdatedAt`, `PaidAt`, `ConfirmedAt`, `MarkedAt`, `ReadAt`, `ReviewedAt`, `SubmittedAt`, `RegisteredAt`, `ApprovedAt`, `LastLoginAt`, `Homework.DueDate`) lưu trong SQL Server (`datetime2`) bằng `DateTime.UtcNow` / `sysutcdatetime()`.
   - Khi EF Core đọc từ DB lên, `DateTime.Kind` là `DateTimeKind.Unspecified`. Với `System.Text.Json` mặc định, chuỗi JSON trả ra **KHÔNG có hậu tố `'Z'`** (ví dụ `"2026-12-01T02:05:00"`), dù giá trị bên trong là giờ UTC.
   - Các `POST` trả DTO từ entity vừa gán `DateTime.UtcNow` trong memory (ví dụ `BranchesController.cs:71-77`, `CoursesController.cs:51-57`, `StudentsController.cs:196-203`, `UsersController.cs:128-137`, `HomeworkSubmissionsController.cs:192-200`) vẫn giữ `Kind = Utc` nên response `POST` **CÓ `'Z'`**, nhưng khi `GET` lại từ DB thì **MẤT `'Z'`**.
   - Ngoại lệ duy nhất khi `GET` từ DB có `'Z'` là `NotificationsController.cs:39-40` (đã gọi `DateTime.SpecifyKind(..., DateTimeKind.Utc)`).
   - Ngoại lệ cần lưu ý: `BillingDtos.cs:36` (`MonthlyBillingSummaryDto.ExecutedAtVn`, gán tại `MonthlyBillingBackgroundService.cs:141` bằng `DateTime.UtcNow.AddHours(7)`) có `Kind = Unspecified` nhưng giá trị đã là **giờ VN** (không phải UTC).
   - Các cột `DateOnly` (`Dob`, `StartDate`, `EndDate`, `StudyDate`, `LeaveDate`, `LessonDate`, `ExamDate`, `Tuition.DueDate`) trả chuỗi `YYYY-MM-DD`; `TimeOnly` (`StartTime`, `EndTime`) trả `HH:mm:ss`.

---

## 1. Danh sách từng chỗ SAI

> Quy ước ví dụ đối chiếu ở múi giờ Việt Nam (`UTC+07:00`):
> - Giờ UTC `"2026-12-01T02:05:00"` -> giờ đúng VN phải là **`09:05, 01/12/2026`**.
> - Giờ UTC `"2026-11-30T18:30:00"` -> giờ đúng VN phải là **`01:30, 01/12/2026`** (ngày **`01/12/2026`**).
> - Ví dụ ngữ cảnh `TESTREG_2011`: giao dịch gửi lúc `17:02` VN (tức `"10:02:00"` UTC không có `'Z'`) -> hiển thị sai thành `10:02`, giờ đúng phải là **`17:02`**.

### 1.1. Web Admin (`roxy-admin/src/`)

| File | Dòng | Hàm / Vị trí | Trường dữ liệu | Triệu chứng khi hiển thị | Giờ đúng phải là |
|---|---|---|---|---|---|
| `roxy-admin/src/utils/formatters.js` | 32–46 | `formatDateTime(dateString)` | Mọi `DateTime` UTC từ API thiếu `'Z'` | Dùng `new Date(dateString)` trực tiếp không gắn `'Z'`, không ép `Asia/Ho_Chi_Minh`. Hiển thị **chậm 7 giờ** (VD `"2026-12-01T02:05:00"` -> `02:05 01/12/2026`). | `09:05 01/12/2026` (cộng +7h VN) |
| `roxy-admin/src/utils/formatters.js` | 15–27 | `formatDate(dateString)` | Các `DateTime` UTC từ API thiếu `'Z'` (như `createdAt`) | Dùng `new Date(dateString)` trực tiếp không gắn `'Z'`. Nếu giờ UTC từ `17:00–23:59` (tức `00:00–06:59` VN) sẽ hiển thị **lùi 1 ngày** (VD `"2026-11-30T18:30:00"` -> `30/11/2026`). | `01/12/2026` |
| `roxy-admin/src/pages/Attendance.jsx` | 373–383 (gọi tại 892) | `formatDateTime(dtStr)` nội bộ | `markedAt` (`auditInfo.time`) | Dùng `new Date(dtStr)` + `toLocaleString('vi-VN')` không gắn `'Z'`. Giờ điểm danh bị **chậm 7 giờ** (VD điểm danh `09:05` VN -> hiện `02:05`). | `09:05, 01/12/2026` |
| `roxy-admin/src/pages/Students.jsx` | 845–854 (gọi tại 1439, 1478) | `formatDateTime(dateStr)` nội bộ | `reg.registeredAt` | Dùng `new Date(dateStr)` không gắn `'Z'` + `toLocaleDateString('vi-VN')`. Vừa **mất giờ:phút** dù tên hàm là `formatDateTime`, vừa **lùi 1 ngày** nếu đăng ký trong khung `00:00–06:59` VN. | `01/12/2026` (hoặc `01:30 01/12/2026` nếu hiện cả giờ) |
| `roxy-admin/src/pages/Homeworks.jsx` | 169, 186–191, 209–217 | `filteredHomeworks`, `getDueStatus` | `hw.dueDate` | `Homework.DueDate` là `DateTime` UTC từ DB không `'Z'`. `new Date(hw.dueDate).getTime()` hiểu là giờ local -> **báo quá hạn / sắp hết hạn sớm 7 tiếng** (VD hạn `17:00` VN = `"2026-12-01T10:00:00"`, lúc `11:00` VN đã báo quá hạn). | So sánh theo mốc `17:00` VN (`10:00Z`) |
| `roxy-admin/src/pages/Homeworks.jsx` | 304–315 | `handleOpenEditModal` | `hw.dueDate` | `new Date(hw.dueDate)` không gắn `'Z'` để fill input `datetime-local` -> ô nhập bị **chậm 7 giờ** (`10:00` thay vì `17:00`); nếu bấm Lưu lại không sửa sẽ lệch thêm 7 giờ nữa. | Điền `17:00` trên input `datetime-local` |
| `roxy-admin/src/pages/Homeworks.jsx` | 954, 1144, 1441, 1616, 1762, 2048 | Gọi `formatDateTime` (`utils/formatters.js`) | `hw.dueDate`, `sub.submittedAt`, `reviewedAt` | Tất cả hiển thị **chậm 7 giờ**. | Giờ VN (+7h) |
| `roxy-admin/src/pages/Homeworks.jsx` | 938 | Gọi `formatDate` (`utils/formatters.js`) | `hw.createdAt` | Hiển thị **lùi 1 ngày** nếu tạo trong khung `00:00–06:59` VN. | Ngày VN (+7h) |
| `roxy-admin/src/pages/Payments.jsx` | 490, 560, 665, 1371, 1377 | Gọi `formatDateTime` (`utils/formatters.js`) | `p.paidAt`, `p.createdAt`, `p.confirmedAt` | Hiển thị **chậm 7 giờ** (đúng triệu chứng giao dịch `TESTREG_2011`: gửi `17:02` VN -> hiện `10:02`). | `17:02` VN |
| `roxy-admin/src/pages/Tuitions.jsx` | 1457 | Gọi `formatDateTime` (`utils/formatters.js`) | `p.paidAt \|\| p.createdAt` | Hiển thị **chậm 7 giờ** trong lịch sử thanh toán học phí. | Giờ VN (+7h) |
| `roxy-admin/src/pages/ClassList.jsx` | 1590, 1594, 1744 | Gọi `formatDateTime` (`utils/formatters.js`) | `sc.registeredAt`, `sc.approvedAt`, `lp.updatedAt` | Hiển thị **chậm 7 giờ**. | Giờ VN (+7h) |
| `roxy-admin/src/pages/ClassList.jsx` | 582 | Lấy ngày hôm nay | `today` | Dùng `new Date().toISOString().split('T')[0]`. Từ `00:00–06:59` sáng giờ VN sẽ ra **ngày hôm qua** (VD `01:30` VN ngày `01/12` -> `"2026-11-30"`). | `"2026-12-01"` |
| `roxy-admin/src/pages/LeaveRequests.jsx` | 356 | `handleOpenCreateModal` | `today` | Dùng `new Date().toISOString().split('T')[0]`. Từ `00:00–06:59` sáng giờ VN ra **ngày hôm qua**. | `"2026-12-01"` |
| `roxy-admin/src/pages/LeaveRequests.jsx` | 1189, 1212, 1825, 1959 | Gọi `formatDateTime` (`utils/formatters.js`) | `req.reviewedAt`, `selectedRequest.createdAt` | Hiển thị **chậm 7 giờ**. | Giờ VN (+7h) |
| `roxy-admin/src/pages/Grades.jsx` | 1151, 1158 | Gọi `formatDateTime` (`utils/formatters.js`) | `detailGrade.createdAt`, `detailGrade.updatedAt` | Hiển thị **chậm 7 giờ**. | Giờ VN (+7h) |
| `roxy-admin/src/pages/Messages.jsx` | 516 | Gọi `formatDateTime` (`utils/formatters.js`) | `msg.createdAt` | Hiển thị **chậm 7 giờ**. | Giờ VN (+7h) |
| `roxy-admin/src/components/MessageModals.jsx` | 412, 454 | Gọi `formatDateTime` (`utils/formatters.js`) | `message.createdAt`, `message.readAt` | Hiển thị **chậm 7 giờ**. | Giờ VN (+7h) |
| `roxy-admin/src/pages/Newsfeed.jsx` | 424 | Gọi `formatDateTime` (`utils/formatters.js`) | `post.createdAt` | Hiển thị **chậm 7 giờ**. | Giờ VN (+7h) |
| `roxy-admin/src/pages/Newsfeed.jsx` | 153 | Sort danh sách bài viết | `a.createdAt`, `b.createdAt` | `new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()`. Nếu trộn item từ `GET` (không `'Z'`) và item mới tạo từ `POST` (có `'Z'`), 2 nguồn lệch nhau 7 giờ -> **sort sai thứ tự**. | Parse chuẩn UTC trước khi sort |
| `roxy-admin/src/components/NewsfeedModals.jsx` | 86, 88 | Gọi `formatDateTime` (`utils/formatters.js`) | `post.createdAt`, `post.updatedAt` | Hiển thị **chậm 7 giờ**. | Giờ VN (+7h) |
| `roxy-admin/src/pages/Teachers.jsx` | 533, 670 | Gọi `formatDateTime` (`utils/formatters.js`) | `t.lastLoginAt` | Hiển thị **chậm 7 giờ**. | Giờ VN (+7h) |
| `roxy-admin/src/pages/Teachers.jsx` | 530, 667 | Gọi `formatDate` (`utils/formatters.js`) | `t.createdAt` | Hiển thị **lùi 1 ngày** nếu tạo trong khung `00:00–06:59` VN. | Ngày VN (+7h) |
| `roxy-admin/src/components/TeacherModals.jsx` | 984 | Gọi `formatDateTime` (`utils/formatters.js`) | `detail.lastLoginAt` | Hiển thị **chậm 7 giờ**. | Giờ VN (+7h) |
| `roxy-admin/src/components/TeacherModals.jsx` | 978 | Gọi `formatDate` (`utils/formatters.js`) | `detail.createdAt` | Hiển thị **lùi 1 ngày** nếu tạo trong khung `00:00–06:59` VN. | Ngày VN (+7h) |
| `roxy-admin/src/pages/Branches.jsx` | 506 | Gọi `formatDate` (`utils/formatters.js`) | `branch.createdAt` | Hiển thị **lùi 1 ngày** nếu tạo trong khung `00:00–06:59` VN. | Ngày VN (+7h) |
| `roxy-admin/src/pages/BranchDetail.jsx` | 334, 849 | Gọi `formatDate` (`utils/formatters.js`) | `branch.createdAt`, `t.createdAt` | Hiển thị **lùi 1 ngày** nếu tạo trong khung `00:00–06:59` VN. | Ngày VN (+7h) |

### 1.2. Zalo Mini App (`roxy-miniapp/src/`)

| File | Dòng | Hàm / Vị trí | Trường dữ liệu | Triệu chứng | Giờ đúng phải là |
|---|---|---|---|---|---|
| `roxy-miniapp/src/pages/HomeworksPage.tsx` | 801 | `formatDateDdMmYyyy(g.createdAt)` (khi thiếu `examDate`) | `g.createdAt` (`DateTime` UTC) | Cắt `split('T')[0]` không chuyển UTC -> VN. Nếu tạo trong khung `00:00–06:59` VN (UTC `17:00–23:59` hôm trước) bị **lùi 1 ngày** (VD `"2026-11-30T18:30:00"` -> `30/11/2026`). | `01/12/2026` |
| `roxy-miniapp/src/pages/HomeworksPage.tsx` | 918 | `formatDateDdMmYyyy(selectedHw.submission.submittedAt)` | `submittedAt` (`DateTime` UTC) | Vừa **lùi 1 ngày** nếu nộp trong khung `00:00–06:59` VN, vừa **mất giờ:phút nộp** dù nhãn UI là `"Thời gian nộp"`. | Dùng `formatDateTimeLocalVn` -> `01:30 01/12/2026` |
| `roxy-miniapp/src/pages/HomeworksPage.tsx` | 643, 899 | `formatDateDdMmYyyy(hw.dueDate)` | `hw.dueDate` (`DateTime` UTC) | Cắt `split('T')[0]` không chuyển UTC -> VN. Nếu hạn nộp ở khung `00:00–06:59` VN (VD `00:00` ngày `02/12` VN = `"2026-12-01T17:00:00"`) sẽ hiển thị **lùi 1 ngày** (`01/12/2026`), và lệch với logic `isHomeworkOverdue` (dùng `extractLocalYyyyMmDd`). | `02/12/2026` (hoặc dùng `formatDateTimeLocalVn`) |
| `roxy-miniapp/src/pages/TodayPage.tsx` | 352 | `formatDateDdMmYyyy(hw.dueDate)` | `hw.dueDate` (`DateTime` UTC) | Tương tự trên: **lùi 1 ngày** nếu hạn nộp rơi vào `00:00–06:59` VN. | Ngày VN (+7h) |
| `roxy-miniapp/src/api/academicApi.ts` | 314, 356, 419, 462, 477 | Sort `createdAt` bằng `localeCompare` | `createdAt` | Thực nghiệm Node.js: `'2026-12-01T02:05:00Z'.localeCompare('2026-12-01T02:05:00.123') > 0` (vì `'Z'` > `'.'`), làm **sort sai thứ tự** khi trộn chuỗi có `'Z'` (`POST`) và không `'Z'` (`GET`) hoặc khác độ dài phần thập phân giây. | Sort bằng timestamp qua `parseUtcDate` |

---

## 2. Danh sách từng chỗ đã ĐÚNG (không sửa nhầm)

### 2.1. Backend (`RoxyAppBE`)
- `RoxyAppBE/RoxyAcademy.Api/Controllers/NotificationsController.cs:39-40`: đã gọi `DateTime.SpecifyKind(..., DateTimeKind.Utc)` cho `ReadAt` và `CreatedAt` khi đọc từ DB -> trả ra có `'Z'`.
- `RoxyAppBE/RoxyAcademy.Api/Services/TokenService.cs:19`: `LoginResponse.ExpiresAt` trả từ `DateTime.UtcNow.AddMinutes(...)` (`Kind = Utc`) -> có `'Z'`.
- Các trường `DateOnly` (`Dob`, `StartDate`, `EndDate`, `StudyDate`, `LeaveDate`, `LessonDate`, `ExamDate`, `Tuition.DueDate`) và `TimeOnly` (`StartTime`, `EndTime`) không mang múi giờ, trả đúng định dạng ngày/giờ thuần.

### 2.2. Web Admin (`roxy-admin/src/`)
- `roxy-admin/src/components/NotificationBell.jsx:5-34` (gọi tại dòng 344): `formatRelativeTime` tự gắn `'Z'` cho chuỗi ISO có `'T'` nhưng thiếu timezone trước khi `new Date(...)` -> **ĐÚNG** (mẫu chuẩn).
- `roxy-admin/src/components/NotificationBell.jsx:156, 174`, `Homeworks.jsx:394, 612, 693`, `Messages.jsx:136`, `Payments.jsx:1055`, `Tuitions.jsx:2300, 2597`: gọi `new Date().toISOString()` khi gửi lên API -> **ĐÚNG**.
- `roxy-admin/src/pages/Attendance.jsx:27-34, 364-370` (`formatDateISO`, `todayISO`, `formatDobAndAge` tại 664, 793): dùng local date / `split('T')[0]` cho `student.dob` -> **ĐÚNG**.
- `roxy-admin/src/pages/ClassList.jsx:390-400` (`formatDate` nội bộ tại 656, 895, 1729, 1836, 1841, 1933): tách `split('T')[0]` cho `DateOnly` (`lessonDate`, `startDate`, `endDate`, `studyDate`) -> **ĐÚNG**.
- `roxy-admin/src/pages/Students.jsx:703-746` (`calculateAge`, `formatLocalDate`, `getDobBounds`, `formatDate` nội bộ tại 1176, 1539, 2255): tách chuỗi cho `dob`, `startDate` -> **ĐÚNG**.
- `roxy-admin/src/pages/Schedules.jsx:29-61` (`getMonday`, `formatDateISO`, `todayISO`): dùng local date -> **ĐÚNG**. Dòng 1110 (`detailSchedule.studyDate`) đúng múi giờ vì là `DateOnly`, chỉ đang hiển thị thô `YYYY-MM-DD`.
- `roxy-admin/src/pages/Dashboard.jsx:146-151`: hiển thị ngày hiện tại client bằng `Intl.DateTimeFormat('vi-VN')` -> **ĐÚNG**.
- `roxy-admin/src/pages/Grades.jsx:79-94, 856, 934, 1083`: xử lý/hiển thị `DateOnly` `examDate` và local today -> **ĐÚNG**.
- `roxy-admin/src/pages/Homeworks.jsx:822, 1289`, `LeaveRequests.jsx:19-40, 795, 1707`, `TeacherModals.jsx:1027, 1065`, `BranchDetail.jsx:713-714, 913-919, 1025, 1066`, `Tuitions.jsx:728, 875, 1345, 1632-1639`: xử lý/hiển thị các trường `DateOnly` (`studyDate`, `leaveDate`, `startDate`, `endDate`, `dob`, `Tuition.dueDate`) -> **ĐÚNG** ở múi giờ VN. *(Lưu ý nhỏ: `Tuitions.jsx:1987-1998` dùng `new Date(tuition.dueDate)` đúng ở VN nhưng nên đổi sang `split('T')[0]` để an toàn nếu client ở múi giờ âm).*

### 2.3. Zalo Mini App (`roxy-miniapp/src/`)
- `roxy-miniapp/src/types/academic.ts:390-408` (`formatDateTimeLocalVn`), `604-614` (`parseUtcDate`), `620-649` (`formatRelativeTimeVi`): tự gắn `'Z'` cho chuỗi ISO thiếu timezone -> **ĐÚNG** ở VN. *(Khuyến nghị bổ sung `timeZone: 'Asia/Ho_Chi_Minh'` để đúng cả khi thiết bị user đặt múi giờ nước ngoài).*
- `roxy-miniapp/src/pages/AccountPage.tsx:1122, 1267`: `formatRelativeTimeVi(item.createdAt / notif.createdAt)` -> **ĐÚNG**.
- `roxy-miniapp/src/pages/TuitionsPage.tsx:1005, 1032, 1049, 1473, 1482`: dùng `formatDateTimeLocalVn` cho `reviewedAt`, `createdAt`, `paidAt`, `confirmedAt` và `formatDateDdMmYyyy` cho `DateOnly` `leaveDate` -> **ĐÚNG**.
- `roxy-miniapp/src/pages/TuitionsPage.tsx:776, 1129` và `roxy-miniapp/src/api/academicApi.ts:175-176`: `Tuition.DueDate` là `DateOnly` (`YYYY-MM-DD`) nên `formatDateDdMmYyyy` và `startsWith(currentYearMonth)` -> **ĐÚNG**.
- `roxy-miniapp/src/pages/SchedulesPage.tsx:84-85, 457-459, 503-504, 558, 562, 623, 630-632`, `TodayPage.tsx:107, 269`: hiển thị `DateOnly` / `TimeOnly` -> **ĐÚNG**.
- `roxy-miniapp/src/pages/HomeworksPage.tsx:213, 238, 423, 590`: `isHomeworkOverdue` dùng `extractLocalYyyyMmDd` -> **ĐÚNG**.
- `roxy-miniapp/src/context/authContext.tsx:137-138`: `new Date(session.expiresAt)` đúng với `/Auth/login` hiện tại vì `TokenService` trả có `'Z'`.

---

## 3. Thứ tự ưu tiên sửa

1. **P0 — Backend (`RoxyAppBE`) chuẩn hóa JSON output cho `DateTime` UTC (giải quyết tận gốc cho cả Admin Web & Mini App)**:
   - Cấu hình `JsonConverter` trong `Program.cs` (hoặc `SpecifyKind(..., DateTimeKind.Utc)` thống nhất ở tầng DTO/DbContext) để mọi trường `DateTime` UTC đọc từ DB đều serialize **có hậu tố `'Z'`** (trừ các trường giờ VN tường minh như `MonthlyBillingSummaryDto.ExecutedAtVn` nếu giữ nguyên giờ VN thì nên đổi tên/format có `+07:00` hoặc trả UTC kèm `'Z'`).
2. **P1 — Web Admin (`roxy-admin`) sửa hàm dùng chung & logic nghiệp vụ sai**:
   - Tạo helper `parseUtcDate` (như `NotificationBell.jsx`) và cập nhật `utils/formatters.js` (`formatDateTime`, `formatDate` — chỉ gắn `'Z'` khi chuỗi có `'T'` và thiếu timezone, đồng thời ép `timeZone: 'Asia/Ho_Chi_Minh'`).
   - Sửa `Homeworks.jsx` (logic `getDueStatus`, `filteredHomeworks`, `handleOpenEditModal` đang lệch 7 giờ và làm sai dữ liệu khi edit/save).
   - Sửa `Attendance.jsx:373` và `Students.jsx:845` (bỏ hàm `formatDateTime` nội bộ, dùng helper chuẩn từ `utils/formatters.js`).
   - Sửa `ClassList.jsx:582` và `LeaveRequests.jsx:356` (thay `new Date().toISOString().split('T')[0]` bằng local date `YYYY-MM-DD`).
   - Sửa `Newsfeed.jsx:153` (dùng `parseUtcDate` trước khi sort).
3. **P2 — Zalo Mini App (`roxy-miniapp`) sửa các chỗ hiển thị `DateTime` chưa qua helper**:
   - `HomeworksPage.tsx:918` (`submittedAt` -> dùng `formatDateTimeLocalVn`).
   - `HomeworksPage.tsx:801` (`g.createdAt` -> chuyển sang giờ VN trước khi format ngày).
   - `HomeworksPage.tsx:643, 899` và `TodayPage.tsx:352` (`hw.dueDate` -> dùng helper chuyển UTC sang VN).
   - `academicApi.ts:314, 356, 419, 462, 477` (sort bằng `parseUtcDate(...).getTime()` thay vì `localeCompare`).
4. **P3 — Gia cố phòng thủ (Hardening)**:
   - Thêm `timeZone: 'Asia/Ho_Chi_Minh'` vào `formatDateTimeLocalVn` và `formatRelativeTimeVi` trong `roxy-miniapp/src/types/academic.ts`.
   - `roxy-miniapp/src/context/authContext.tsx:137-138`: dùng `parseUtcDate(session.expiresAt)`.
   - `roxy-admin/src/pages/Tuitions.jsx:1987-1998`: dùng `split('T')[0]` cho `DateOnly` `tuition.dueDate` thay vì `new Date(...)`.
