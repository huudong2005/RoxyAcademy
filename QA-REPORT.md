# QA-REPORT — Đợt sửa UI nhỏ (Batch 1)

- **Ngày kiểm thử:** 2026-12-04
- **Repo / Commit nền:** `cfa6bb5` (`8B`) + thay đổi working tree chưa commit trên 7 file (`Attendance.jsx`, `Evaluations.jsx`, `Grades.jsx`, `Holidays.jsx`, `LeaveRequests.jsx`, `HomeworksPage.tsx`, `TuitionsPage.tsx`).
- **Môi trường kiểm thử:** Chrome Headless (CDP) kết hợp Vite dev server (`roxy-admin` tại `http://localhost:5173`, `roxy-miniapp` tại `http://localhost:5174`, mock API qua CDP Fetch).
- **Kết luận chung:** **PASS (7/7 hạng mục đạt, không có lỗi chặn).**

---

## 1. Build & Lint

| Dự án | Lệnh kiểm tra | Kết quả | Ghi chú |
| --- | --- | --- | --- |
| `roxy-admin` | `npm run build` | **PASS** (exit code 0) | Build Vite thành công (120 modules, 342ms). |
| `roxy-admin` | `npm run lint` | **PASS** (exit code 0) | 0 lỗi ESLint. |
| `roxy-miniapp` | `npm run build` | **PASS** (exit code 0) | Build Vite thành công (597 modules, 4.51s). |
| `roxy-miniapp` | `npx tsc --noEmit` (thay thế `lint`) | **PASS** (exit code 0) | `roxy-miniapp/package.json` không có script `lint`, đã chạy `npx tsc --noEmit` thay thế và đạt 0 lỗi. |

---

## 2. Kiểm thử giao diện & tương tác trên trình duyệt thật (Chrome Headless)

| Mục | Phạm vi | Trạng thái | Kết quả kiểm tra chi tiết |
| --- | --- | --- | --- |
| **Mục 1** | Mini App — `roxy-miniapp/src/pages/HomeworksPage.tsx` (viewport `390x844`) | **PASS** | - Pill `"Quá hạn"` hiển thị đầy đủ (`left: 125.47px`, `right: 225.13px`, `width: 99.66px`, `viewportWidth: 390px`), `scrollWidth (98) === clientWidth (98)`, không bị cắt chữ ở mép phải.<br>- Click vào pill `"Quá hạn"` kích hoạt trạng thái lọc (`bg-teal`) và lọc đúng danh sách chỉ còn bài tập quá hạn (`Bài tập 1 - Quá hạn` hiển thị, `Bài tập 2 - Chưa nộp` bị ẩn). |
| **Mục 2** | Mini App — `roxy-miniapp/src/pages/TuitionsPage.tsx` (viewport `390x844`) | **PASS** | - Ở form xin nghỉ, ô `#leave-date-input` (`Ngày xin nghỉ`) cho phép gõ trực tiếp bằng bàn phím định dạng `dd/mm/yyyy` (`15122026` → `15/12/2026`), đồng thời đồng bộ đúng sang `input[type="date"]` (`2026-12-15`).<br>- Nút mở lịch (`input[type="date"][aria-label="Chọn ngày xin nghỉ trên lịch"]`, `43x40px`) hiển thị rõ, không bị che khuất (`elementFromPoint` trúng đúng control), bấm mở picker không lỗi. |
| **Mục 3** | Admin Web — `Holidays.jsx`, `Attendance.jsx`, `Grades.jsx`, `LeaveRequests.jsx` (viewport `1440x900` & `1280x800`) | **PASS** | - **`Holidays.jsx`**: Mở modal thêm ngày nghỉ, gõ nhanh `08122026` vào cả `startDate` và `endDate` → cả 2 ô nhận đúng giá trị ngày (`2026-08-12` theo locale trình duyệt), không tràn sang ô kia thành `0002`, `width: 256px`, nút lịch không bị che ở cả `1440px` và `1280px`.<br>- **`Attendance.jsx`**: Ô `type="date"` (`width: 356.2px` @1440px, `289.5px` @1280px) nút lịch không bị che.<br>- **`Grades.jsx`**: Cả ô lọc `filter-exam-date` (`262.5px` @1440px, `222.5px` @1280px) và ô trong modal `modal-exam-date` (`307px`) nút lịch không bị che.<br>- **`LeaveRequests.jsx`**: 2 ô lọc `"Từ ngày"` và `"Đến ngày"` (`148x36px`) nút lịch không bị che ở cả `1440px` và `1280px`. |
| **Mục 4** | Admin Web — `roxy-admin/src/pages/Evaluations.jsx` | **PASS** | - Mở deep-link `/evaluations?classId=1&year=2026&month=12&evaluationId=101` → modal chi tiết đánh giá mở đúng (`Đánh giá tháng 12/2026 - Nguyễn Minh An`) và URL tự xóa `evaluationId`, giữ `classId=1&year=2026&month=12`.<br>- Đóng modal → modal đóng, URL giữ nguyên `?classId=1&year=2026&month=12`.<br>- Bấm F5 reload → trang vẫn giữ đúng lớp/tháng (`Nguyễn Minh An` hiển thị), modal không tự mở lại. |
| **Kiểm tra thêm** | Chip `"Đóng một phần"` ở trang Học phí | **PASS** | - `roxy-admin/src/pages/Tuitions.jsx` không bị sửa đổi; `roxy-miniapp/src/pages/TuitionsPage.tsx` giữ nguyên chip `"Đóng một phần"` và hiển thị bình thường trên giao diện. |

---

## 3. Lỗi phát hiện

- Không phát hiện lỗi chặn hoặc lỗi UI nào trong phạm vi Đợt sửa UI nhỏ (Batch 1).
