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

---

# Batch 2 — Đo tràn bảng Admin (R6), Soi trang mới (Admin) & Tối ưu cột Học viên

- **Ngày kiểm thử:** 2026-12-04
- **Môi trường kiểm thử:** Chrome Headless (CDP) + Vite dev server (`roxy-admin` tại `http://localhost:5173`, mock API qua CDP Fetch, vai trò `SuperAdmin`).
- **Viewport kiểm tra:** `1440x900` và `1280x800`.

---

## Việc 1 — Đo tràn bảng admin (R6)

Đo `document.documentElement.scrollWidth` vs `clientWidth`, `<main>` `scrollWidth` vs `clientWidth`, và `scrollWidth` vs `clientWidth` của container bảng / vùng cuộn ngang (`.overflow-x-auto`, `table`, lưới lịch) trên toàn bộ 19 route của `roxy-admin`:

| Trang (Route) | 1440px: `doc` (`scroll/client`) | 1440px: Bảng / Vùng cuộn (`scroll/client`) | 1280px: `doc` (`scroll/client`) | 1280px: Bảng / Vùng cuộn (`scroll/client`) | Ghi nhận tràn / cắt / wrap & Hướng sửa đề xuất |
| --- | --- | --- | --- | --- | --- |
| Dashboard (`/`) | `1440/1440` | — | `1280/1280` | — | Không tràn. |
| Lịch học (`/schedules`) | `1440/1440` | Lưới tuần: `1322/1110` (**+212px**) | `1280/1280` | Lưới tuần: `1322/950` (**+372px**) | **Tràn ngang lưới 7 ngày:** Ở cả 1440px và 1280px, cột **Thứ Bảy** và **Chủ Nhật** bị đẩy ra ngoài vùng nhìn thấy (phải cuộn ngang). *Hướng sửa:* Giảm `min-w` mỗi cột ngày trong lưới tuần (`grid-cols-7`) hoặc bỏ `min-w` cứng để 7 cột co giãn vừa khít khung ở `>= 1280px`. |
| Học phí (`/tuitions`) | `1440/1440` | `1118/1118` (`ov: 0`) | `1280/1280` | `958/958` (`ov: 0`) | Không tràn. |
| Bài tập (`/homeworks`) | `1440/1440` | `1118/1118` (`ov: 0`) | `1280/1280` | `1032/958` (**+74px**) | **Tràn bảng ở 1280px (+74px)**; `thead th` bị wrap cao tới `91px`; nhãn bộ lọc `"Tất cả hạn nộp"` bị cắt (`92/87`). *Hướng sửa:* Giảm padding/min-width cột bảng và cho thanh filter `flex-wrap`. |
| Học viên (`/students`) | `1440/1440` | `1118/1118` (`ov: 0`) | `1280/1280` | `958/958` (`ov: 0`) | Không tràn ngang. Ở 1280px tiêu đề `th` hơi wrap 2 dòng (`h: 52px`). (Đã tối ưu cột `"Giới tính & Tuổi"` ở Việc 3). |
| Giáo viên (`/teachers`) | `1440/1440` | `1118/1118` (`ov: 0`) | `1280/1280` | `1007/958` (**+49px**) | **Tràn bảng ở 1280px (+49px)**; badge tên cơ sở dài (`"Cơ sở 1 - Bình Trưng Đông"`) bị cắt (`167/110`) ở cả 1440px và 1280px. *Hướng sửa:* Thu gọn padding cột hoặc cho phép badge cơ sở wrap gọn (`whitespace-normal` / `line-clamp-2`). |
| Lớp học (`/classes`) | `1440/1440` | `1118/1118` (`ov: 0`) | `1280/1280` | `958/958` (`ov: 0`) | Không tràn ngang; ở 1280px `th` wrap 2 dòng (`h: 52px`). |
| Điểm số (`/grades`) | `1440/1440` | `1118/1118` (`ov: 0`) | `1280/1280` | `958/958` (`ov: 0`) | Không tràn bảng; badge tên lớp dài (`"TTH-K12-Sáng T246"`) bị cắt (`126/110` @1440px, `126/92` @1280px). *Hướng sửa:* Nới `max-w` cột Lớp học hoặc cho xuống dòng. |
| Điểm danh (`/attendance`) | `1440/1440` | `1118/1118` (`ov: 0`) | `1280/1280` | `958/958` (`ov: 0`) | Không tràn. |
| Đơn xin nghỉ (`/leave-requests`) | `1440/1440` | `1118/1118` (`ov: 0`) | `1280/1280` | Bảng `958/958` (`ov: 0`); Filter `544/527` (**+17px**) | Bảng không tràn nhưng `th` wrap (`h: 56px`). Ở 1280px vùng filter bị tràn `+17px`, chữ `"Tất cả đối tượng"` (`102/86`) và `"Tất cả học viên"` (`92/86`) bị cắt. *Hướng sửa:* Cho nhóm filter `flex-wrap` hoặc giảm `min-w` select. |
| Ngày nghỉ lễ (`/holidays`) | `1440/1440` | `1118/1118` (`ov: 0`) | `1280/1280` | `958/958` (`ov: 0`) | Không tràn. |
| Chấm công giáo viên (`/teacher-attendances`) | `1440/1440` | `1118/1118` (`ov: 0`) | `1280/1280` | `958/958` (`ov: 0`) | Không tràn. |
| Đánh giá tháng (`/evaluations?classId=1`) | `1440/1440` | `1118/1118` (`ov: 0`) | `1280/1280` | `958/958` (`ov: 0`) | Không tràn. |
| Bảng tin (`/newsfeed`) | `1440/1440` | — | `1280/1280` | — | Không tràn. |
| Thanh toán (`/payments`) | `1440/1440` | `1118/1118` (`ov: 0`) | `1280/1280` | `958/958` (`ov: 0`) | Không tràn. |
| Khóa học (`/courses`) | `1440/1440` | `1118/1118` (`ov: 0`) | `1280/1280` | `958/958` (`ov: 0`) | Không tràn. |
| Tin nhắn (`/messages`) | `1440/1440` | — | `1280/1280` | — | Không tràn. |
| Quản lý chi nhánh (`/branches`) | `1440/1440` | — | `1280/1280` | — | Không tràn. |
| Chi tiết chi nhánh (`/branches/1`) | `1440/1440` | `1066/1066` (`ov: 0`) | `1280/1280` | `906/906` (`ov: 0`) | Không tràn. |

---

## Việc 2 — Soi kỹ các trang mới chưa check giao diện (Admin)

Kiểm tra trực quan và đo DOM ở cả `1440px` và `1280px`:

1. **Ngày nghỉ lễ (`7B` — `/holidays`)**:
   - **Đạt:** Header, nút `"Tải lại"`, `"+ Thêm ngày nghỉ"`, bảng 6 cột (`TÊN KỲ NGHỈ`, `TỪ NGÀY`, `ĐẾN NGÀY`, `SỐ NGÀY`, `GHI CHÚ`, `THAO TÁC`) hiển thị rõ ràng, thẳng hàng, không tràn (`1118/1118` @1440px, `958/958` @1280px), không cắt chữ, không che nút.
2. **Chấm công giáo viên (`6B` — `/teacher-attendances`)**:
   - **Đạt:** Bộ lọc (`THÁNG`, `NĂM`, `CƠ SỞ`), 5 pill thống kê (`Giáo viên`, `Dạy chính`, `Dạy thay`, `Nghỉ`, `Chưa chấm`) và bảng 7 cột hiển thị cân đối, không tràn (`1118/1118` @1440px, `958/958` @1280px), không bị wrap/cắt chữ.
3. **Đánh giá tháng (`4B` — `/evaluations`)**:
   - **Đạt:** Cả trạng thái chưa chọn lớp và đã chọn lớp (`?classId=1&year=2026&month=12`) đều hiển thị gọn gàng; nút `"Xuất Excel"`, bộ lọc 3 cột, pill thống kê và bảng 5 cột vừa khít (`1118/1118` @1440px, `958/958` @1280px), không tràn hay che khuất.

---

## Việc 3 — Tối ưu cột "Giới tính & Tuổi" (`roxy-admin/src/pages/Students.jsx`)

- **Đã sửa duy nhất:** `roxy-admin/src/pages/Students.jsx`
  - Đổi tiêu đề cột thành `"Giới tính & Tuổi"`.
  - Bỏ ngày sinh ở ô dữ liệu bảng chính; giữ chip giới tính (`renderGenderChip`) và hiện tuổi dạng `"7 tuổi"` (bỏ ngoặc đơn từ `calculateAge`). Học viên chưa có ngày sinh chỉ hiện chip giới tính.
  - Giữ nguyên modal chi tiết học viên (vẫn hiện đủ ngày sinh + tuổi) và form tạo/sửa học viên (vẫn giữ ô nhập ngày sinh).
- **Build & Lint (`roxy-admin/`):** `npm run build` **PASS** (0 lỗi), `npm run lint` **PASS** (0 lỗi ESLint).
- **Xác minh trình duyệt (`1280x800`):** Header hiển thị `"GIỚI TÍNH & TUỔI"`, ô dữ liệu hiển thị `"NAM 7 tuổi"` và `"KHÁC"` (khi `dob = null`), bảng `958/958` (`ov: 0`).

---

## Việc 4 — Xác minh QA tổng hợp (Batch 2)

- **Ngày xác minh:** 2026-12-04
- **Phạm vi:** Kiểm tra build/lint/typecheck, đối chiếu số đo tràn bảng 3 trang (`Lịch học`, `Học phí`, `Bài tập`) trên Chrome Headless (CDP) ở `1440px` & `1280px`, xác minh Việc 3 (`Students.jsx`), và tổng hợp kết quả kiểm tra Mini App (`390x844`) từ `mobile` agent.

### 1. Build, Lint & Typecheck

| Dự án | Lệnh kiểm tra | Kết quả | Ghi chú |
| --- | --- | --- | --- |
| `roxy-admin` | `npm run build` | **PASS** (exit code 0) | Vite build thành công (120 modules, 345ms). |
| `roxy-admin` | `npm run lint` | **PASS** (exit code 0) | 0 lỗi ESLint. |
| `roxy-miniapp` | `npm run build` | **PASS** (exit code 0) | Vite build thành công (597 modules, 4.49s). |
| `roxy-miniapp` | `npx tsc --noEmit` | **PASS** (exit code 0) | 0 lỗi TypeScript. |

### 2. Đối chiếu phép đo tràn bảng Admin (`1440px` & `1280px`)

| Trang (Route) | Số đo `frontend` (`1440px` / `1280px`) | Số đo QA xác minh (`1440px` / `1280px`) | Đối chiếu |
| --- | --- | --- | --- |
| Lịch học (`/schedules`) | `1440`: `doc 1440/1440`, lưới `1322/1110` (**+212px**)<br>`1280`: `doc 1280/1280`, lưới `1322/950` (**+372px**) | `1440`: `doc 1440/1440`, lưới `1322/1110` (**+212px**)<br>`1280`: `doc 1280/1280`, lưới `1322/950` (**+372px**) | **Khớp hoàn toàn** (xác nhận lỗi tràn ngang lưới 7 ngày ở cả 1440px & 1280px). |
| Học phí (`/tuitions`) | `1440`: `doc 1440/1440`, bảng `1118/1118` (`ov: 0`)<br>`1280`: `doc 1280/1280`, bảng `958/958` (`ov: 0`) | `1440`: `doc 1440/1440`, bảng `1118/1118` (`ov: 0`)<br>`1280`: `doc 1280/1280`, bảng `968/958` (**+10px** với tên lớp dài) | **Khớp ở 1440px**; ở `1280px` với dữ liệu tên lớp dài có tràn nhẹ `+10px` trong container `.overflow-x-auto` (`doc` vẫn `1280/1280`). |
| Bài tập (`/homeworks`) | `1440`: `doc 1440/1440`, bảng `1118/1118` (`ov: 0`)<br>`1280`: `doc 1280/1280`, bảng `1032/958` (**+74px**), `th` cao `91px` | `1440`: `doc 1440/1440`, bảng `1118/1118` (`ov: 0`)<br>`1280`: `doc 1280/1280`, bảng `1045/958` (**+87px**), `th` cao `91px` | **Khớp hiện tượng tràn bảng ở 1280px** (chênh `+13px` do độ dài chuỗi dữ liệu mock). |

### 3. Xác minh Việc 3 — `roxy-admin/src/pages/Students.jsx` (`1440px` & `1280px`)

- **Trạng thái:** **PASS** (đạt toàn bộ 5/5 tiêu chí ở cả `1440px` và `1280px`, bảng `1118/1118` @1440px và `958/958` @1280px, `ov: 0`).
  - Tiêu đề cột là `"Giới tính & Tuổi"` (`GIỚI TÍNH & TUỔI`).
  - Ô dữ liệu bảng chính chỉ hiển thị chip giới tính + tuổi dạng `"X tuổi"` (ví dụ `"NAM 7 tuổi"`), không có ngoặc đơn và không còn ngày sinh.
  - Học viên chưa có ngày sinh (`dob = null`) chỉ hiển thị chip giới tính (`"KHÁC"`), không hiện tuổi.
  - Modal xem chi tiết học viên vẫn hiển thị đầy đủ ngày sinh + tuổi ở mục `"Ngày sinh"` (`15/05/2019` và `7 tuổi`).
  - Form tạo/sửa học viên vẫn giữ nguyên ô nhập ngày sinh `input[type="date"]`.

### 4. Kết quả kiểm tra Mini App (`390x844` — ghi nhận từ `mobile` agent)

- **Hộp mã QR học phí (`TuitionsPage` -> `Báo đã chuyển khoản`):** **PASS**
  - Ảnh `QR.jpg` load đầy đủ (`684x978` -> hiển thị `200x285.95px`), căn giữa, không cắt/tràn (`docScrollWidth: 390 === 390`).
  - Thông tin `Ngân hàng` (`MBBank`), `Chủ TK` (`CTY CP HOC VIEN ROXY`), `Số TK` (`899388686` + nút `Sao chép`) hiển thị đầy đủ; riêng dòng `Nội dung` có `truncate` (`160px > 149px`) nhưng nút `Sao chép` nằm gọn trong hàng `292px`.
- **5 tab chính (`/today`, `/schedules`, `/homeworks`, `/tuitions`, `/account`) & `BottomNavBar` (`390x63px`, 5 nút):** **PASS**
  - Không tràn ngang (`docScrollWidth: 390 === 390`), không lệch, không cắt chữ trên 5 tab.
  - *Ghi nhận nhỏ:* `AppHeader` rút gọn tên phụ huynh/học viên ở viewport `390px`, và các nút segmented ở `Lịch học` / `Tài khoản` wrap thành 2 dòng.

---

# Batch 3 — Xác minh sửa tràn bảng Admin (R6), Học phí & Đối chiếu điều tra (Việc 2–3–4)

- **Ngày kiểm thử:** 2026-12-04
- **Môi trường kiểm thử:** Chrome Headless (CDP) + Vite dev server (`roxy-admin` tại `http://127.0.0.1:5173`, `roxy-miniapp` tại `http://127.0.0.1:5174`, mock API qua CDP Fetch).
- **Kết luận chung:** **PASS (4/4 hạng mục đạt, không có lỗi chặn).**

---

## 1. Build, Lint & Typecheck

| Dự án | Lệnh kiểm tra | Kết quả | Ghi chú |
| --- | --- | --- | --- |
| `roxy-admin` | `npm run build` | **PASS** (exit code 0) | Vite build thành công (120 modules, 355ms). |
| `roxy-admin` | `npm run lint` | **PASS** (exit code 0) | 0 lỗi ESLint. |
| `roxy-miniapp` | `npm run build` | **PASS** (exit code 0) | Vite build thành công (597 modules, 3.37s). |
| `roxy-miniapp` | `npx tsc --noEmit` | **PASS** (exit code 0) | 0 lỗi TypeScript. |

---

## 2. Đo lại 5 trang R6 đã sửa + Học phí (`1440px` & `1280px`)

| Trang (Route) | `1440px`: `doc` (`scroll/client`) | `1440px`: Bảng / Lưới / Filter | `1280px`: `doc` (`scroll/client`) | `1280px`: Bảng / Lưới / Filter | Kết quả & Chi tiết xác minh |
| --- | --- | --- | --- | --- | --- |
| Lịch học (`/schedules`) | `1440/1440` | Lưới 7 cột: `1110/1110` (`ov: 0`) | `1280/1280` | Lưới 7 cột: `950/950` (`ov: 0`) | **PASS** — `THỨ BẢY` (`right: 1238` @1440, `1101` @1280) và `CHỦ NHẬT` (`right: 1398` @1440, `1238` @1280) nằm gọn trong khung (`wrapRight: 1398` @1440, `1238` @1280). |
| Bài tập (`/homeworks`) | `1440/1440` | Bảng: `1118/1118` (`ov: 0`), `thH: 40px` | `1280/1280` | Bảng: `958/958` (`ov: 0`), `thH: 56px` | **PASS** — `th` giảm từ `91px` xuống `56px` ở 1280px; nhãn `"Tất cả hạn nộp"` hiển thị đủ (`182/182` @1440, `134/134` @1280, không cắt). *(Ghi nhận nhỏ: nếu tên lớp cực dài như `"LCD-K08-Chiều T357-Nâng Cao"`, `.overflow-x-auto` cuộn nhẹ `1022/958` ở 1280px, `doc` vẫn `1280/1280`.)* |
| Giáo viên (`/teachers`) | `1440/1440` | Bảng: `1118/1118` (`ov: 0`), `thH: 37px` | `1280/1280` | Bảng: `958/958` (`ov: 0`), `thH: 54px` | **PASS** — Badge cơ sở `"Cơ sở 1 - Bình Trưng Đông"` wrap gọn 2 dòng (`140/140`, `h: 39px` @1440; `118/118`, `h: 39px` @1280), không bị cắt. |
| Điểm số (`/grades`) | `1440/1440` | Bảng: `1118/1118` (`ov: 0`), `thH: 41px` | `1280/1280` | Bảng: `958/958` (`ov: 0`), `thH: 41px` | **PASS** — Badge tên lớp `"TTH-K12-Sáng T246"` hiển thị đầy đủ (`174/174`, `h: 19px` @1440; `147/147`, `h: 19px` @1280), không bị cắt. |
| Đơn xin nghỉ (`/leave-requests`) | `1440/1440` | Bảng: `1118/1118` (`ov: 0`), `thH: 40px` | `1280/1280` | Bảng: `958/958` (`ov: 0`); Filter: `926/926` (`ov: 0`) | **PASS** — Nhóm filter `flex-wrap` không tràn (`926/926`); `"Tất cả đối tượng"` (`131/131` @1440, `140/140` @1280) và `"Tất cả học viên"` (`131/131` @1440, `140/140` @1280) không bị cắt. |
| Học phí (`/tuitions`) | `1440/1440` | Bảng: `1118/1118` (`ov: 0`), `thH: 35px` | `1280/1280` | Bảng: `958/958` (`ov: 0`), `thH: 35px` | **PASS** — Không tràn ngay cả khi có tên lớp dài (`"LCD-K08-Chiều T357-Nâng Cao - Cơ sở Bình Trưng Tây"`). |

---

## 3. Đối chiếu kết luận điều tra (Việc 2, Việc 3, Việc 4)

1. **Việc 2 (`.docx` -> `.jpg`): PASS — Không có lỗi đổi đuôi file.**
   - **Backend (`RoxyAppBE/RoxyAcademy.Api/Controllers/UploadsController.cs`, dòng 78, 109–118):** Giữ nguyên `ext = Path.GetExtension(file.FileName)?.ToLowerInvariant()` khi tạo `safeFileName = $"{Guid.NewGuid():N}{ext}"` và trả về `url`.
   - **File vật lý (`RoxyAppBE/RoxyAcademy.Api/wwwroot/uploads/general/`):** Đang lưu trữ 3 file `.docx` nguyên vẹn (`21324029909b4d07b8278aef962da74b.docx`, `6e2c9f14afe94d0aa2bf389ad2e73f72.docx`, `dad99f86878f4b449e460b2d3f0a400d.docx`).
   - **DOM thực tế:** Trên Admin `Homeworks.jsx` (danh sách, modal chi tiết, input modal sửa) và Mini App `HomeworksPage.tsx` (link `"Mở tài liệu đính kèm"` trong chi tiết bài tập), thẻ `<a href="...">` đều giữ nguyên đường dẫn đuôi `.docx`.

2. **Việc 3 (`14:00` vs `21:00`): PASS — Hiển thị đúng múi giờ VN (UTC+7).**
   - **Backend (`RoxyAppBE/RoxyAcademy.Api/Converters/UtcDateTimeJsonConverter.cs`):** Chuẩn hóa `DateTime` thành ISO-8601 UTC có hậu tố `Z` (`dueDate: "2026-12-06T14:00:00Z"` tương ứng `21:00` giờ Việt Nam).
   - **DOM thực tế:**
     - Admin `Homeworks.jsx`: Hiển thị `21:00` VN ở danh sách bài tập, modal chi tiết (`has2100InDetail: true`), và modal sửa (`input[type="datetime-local"]` = `"2026-12-06T21:00"`).
     - Mini App `HomeworksPage.tsx` (`390x844`): Chỉ hiển thị ngày VN `dd/MM/yyyy` (`"06/12/2026"`) ở cả danh sách và chi tiết bài tập, không hiển thị giờ `21:00`.

3. **Việc 4 (CORS `:2999`): PASS — Xác nhận `:2999` không có trong repo.**
   - Đã kiểm tra `RoxyAppBE/RoxyAcademy.Api/Program.cs` (dòng 29–48), `appsettings.json`, `appsettings.Development.json`, `Properties/launchSettings.json` và rà soát toàn bộ thư mục `RoxyAppBE/`: không có cấu hình `:2999` nào trong repo (`Program.cs` chỉ fallback 6 origin: `http://localhost:5173`, `http://localhost:3000`, `https://admin.roxy.edu.vn`, `https://roxy.edu.vn`, `https://h5.zdn.vn`, `zbrowser://h5.zdn.vn`).
   - Kết luận cũ của QA về `:2999` trong repo là sai; nếu origin `:2999` từng xuất hiện khi chạy thực tế thì có thể đến từ biến môi trường hoặc User Secrets ngoài repo (chưa kiểm chứng).


---

# QA-REPORT — Webhook Zalo `user.revoke.consent` (`POST /api/webhooks/zalo/revoke`)

- **Ngày kiểm thử:** 2026-12-07
- **Phạm vi:** `RoxyAppBE/RoxyAcademy.Api/Controllers/WebhooksController.cs` (`POST /api/webhooks/zalo/revoke`, `[AllowAnonymous]`).
- **Kết luận chung:** **PASS (Build Release 0 lỗi, 5/5 test case `curl` đạt, không lộ secret vào git).**

## 1. Build Release

- Lệnh: `dotnet build D:\Job\web-factory\projects\RoxyApp\RoxyAppBE\RoxyAcademy.Api\RoxyAcademy.Api.csproj -c Release --no-restore`
- Kết quả: **PASS** — `Build succeeded. 0 Error(s)` (chỉ có 1 warning cũ `CS9113` ở `StudentsController.cs`, không phát sinh warning/error ở `WebhooksController.cs`).

## 2. Kiểm thử API bằng `curl.exe`

- Chạy `RoxyAcademy.Api.dll` (bản Release) trên `http://127.0.0.1:5199` với cấu hình `Zalo__AppId` và `Zalo__AppSecret` truyền qua biến môi trường tạm của tiến trình kiểm thử.
- Công thức chữ ký xác thực: `mac = sha256(appId + rawBody + timestamp + appSecret)`, header `X-ZEvent-Signature: mac=<hex>`.

| STT | Test case | Input / Kịch bản | HTTP Status | Response & Kiểm tra DB | Kết quả |
| --- | --- | --- | --- | --- | --- |
| 1 | Sai chữ ký | `X-ZEvent-Signature: mac=0000...` | `401` | Trả 401 Unauthorized, không xử lý DB. | **PASS** |
| 2 | Đúng chữ ký, sai `appId` | `appId="1111111111111111111"` | `200` | `{"message":"ok"}` — bỏ qua sự kiện. | **PASS** |
| 3 | Đúng chữ ký, `userId` không tồn tại | `userId="non_existent_zalo_id_999"` | `200` | `{"message":"ok"}` — không lộ thông tin user. | **PASS** |
| 4 | Đúng chữ ký, `userId` có thật | Tạo user test tạm (`Id=25`, `ZaloId="qa_zalo_test_888777666"`, `IsActive=1`), gửi `user.revoke.consent` | `200` | `{"message":"ok"}`. DB cập nhật: `IsActive=0`, `ZaloId=NULL`, `PhoneNumber="del_25"`, `FullName="Người dùng đã xoá #25"` (giữ nguyên row & không xóa cứng). Đã dọn user test sau kiểm tra. | **PASS** |
| 5 | Gửi lặp lần 2 (idempotent) | Gửi lại nguyên payload của Case 4 | `200` | `{"message":"ok"}` — không phát sinh lỗi. | **PASS** |

## 3. Kiểm tra bảo mật & Git

- `WebhooksController.cs` đọc `Zalo:AppSecret` và `Zalo:AppId` từ `IConfiguration` (cùng nguồn `AuthController`), không hard-code secret.
- `appsettings.json` giữ nguyên `"AppId": ""`, `"AppSecret": ""`.
- Không tạo migration mới, không sửa endpoint nào khác.
