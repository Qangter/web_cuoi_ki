# Thư viện Mộc

Ứng dụng quản lý thư viện và đăng ký mượn sách cho sinh viên. Giao diện HTML, CSS và JavaScript gọi REST API trên cùng máy chủ Express. MySQL lưu hồ sơ, phiên đăng nhập, danh mục, kho, yêu cầu và phiếu mượn.

## Chạy ứng dụng

Cần Node.js 22.9 trở lên và MySQL 8.0.16 trở lên. Với máy đang dùng dự án này, CSDL đã được nạp. Mở PowerShell từ thư mục chứa `package.json` và chạy:

```powershell
npm.cmd start
```

Mở [Thư viện Mộc trên máy](http://localhost:3000). Hai cửa sổ trình duyệt thường và ẩn danh cho phép dùng hai phiên đăng nhập riêng.

| Vai trò | Mã đăng nhập | Mật khẩu |
| --- | --- | --- |
| Thủ thư | `TT001` hoặc `LIBRARIAN_CODE` đã cấu hình | Giá trị `LIBRARIAN_PASSWORD` trong `.env` |
| Bạn đọc mẫu | `MOC-SV001`, `MOC-SV002` | Giá trị `DEMO_READER_PASSWORD` trong `.env`, mặc định của bộ mẫu là `MocBandoc!2026` |

Để cài trên **máy mới**, chạy các lệnh sau tại thư mục gốc:

```powershell
Copy-Item .env.example .env
npm.cmd ci
```

Điền thông tin kết nối MySQL và mật khẩu thủ thư từ 10 đến 128 ký tự vào `.env`. Nếu có khoảng trắng hoặc ký tự `#`, đặt giá trị trong dấu nháy kép. Tài khoản MySQL chạy setup cần quyền tạo CSDL, tạo bảng, đọc và ghi dữ liệu.

```powershell
npm.cmd run setup
npm.cmd start
```

`npm.cmd run dev` chạy máy chủ với chế độ tự khởi động lại khi sửa mã Node.js. `npm.cmd run start:api` chỉ khởi chạy REST API ở cổng `PORT`. Khi tách hai phần lên các máy chủ riêng, phục vụ thư mục `frontend/` bằng máy chủ tĩnh và chuyển tiếp `/api/*` đến Express trên cùng tên miền giao diện để dùng cookie phiên.

## Dữ liệu mẫu trong MySQL

Trên CSDL mới với cả hai tùy chọn seed bật, setup tạo 12 thể loại, 392 đầu sách, 4.962 bản, 519 lần nhập kho, 144 hồ sơ bạn đọc mẫu, 2.783 yêu cầu và 2.668 phiếu mượn. Tên tác giả, thông tin xuất bản và hồ sơ trong bộ mẫu dùng để thực hành. Bìa sách được lưu tại máy và hoạt động khi không có Internet.

Lịch mượn trải dài khoảng một năm tính đến ngày nạp. Mỗi đợt dữ liệu được ghi vào `seed_batches` trong cùng giao dịch với dữ liệu của đợt đó. Chạy lại setup sẽ giữ các thay đổi đã thực hiện trên giao diện. Nếu mã demo trùng với tài khoản hoặc sách đã có, MySQL hủy giao dịch tạo bộ mẫu để bảo toàn dữ liệu hiện có.

| Tình huống muốn thử | Thao tác |
| --- | --- |
| Hai người chờ một bản cuối | Tìm mã `MOC-384` trong danh mục. Ở màn hình duyệt, hai yêu cầu của `MOC-SV001` và `MOC-SV002` cùng chờ đầu sách này. Duyệt một yêu cầu rồi thử duyệt yêu cầu còn lại. |
| Trả sách quá hạn | Vào **Quản lý thư viện → Phiếu mượn**, chọn **Quá hạn**, bấm **Tra cứu**, rồi **Nhận trả**. Ban đầu có 48 phiếu quá hạn. |
| Xem hồ sơ mượn cá nhân | Đăng nhập `MOC-SV001`, mở **Sách của tôi** để xem yêu cầu chờ, đã duyệt, đã hủy, bị từ chối có lý do và phiếu mượn. |
| Tìm sách hết bản | Ở **Tra cứu sách**, chọn **Hết sách**. `KT001` chưa được nhập bản nào, còn `MOC-002` đã cho mượn hết. |
| Kiểm tra thống kê | Thủ thư vào **Thống kê**, chọn tháng hiện tại hoặc một tháng trong 11 tháng trước để so sánh lượt mượn, số người và năm sách đứng đầu. |

Trên CSDL mới, đặt `SEED_DEMO=false` để chỉ tạo tám đầu sách ban đầu. Đặt `SEED_BOOKS=false` để chỉ khởi tạo cấu trúc và thủ thư. Hai tùy chọn này không xóa dữ liệu đã nạp.

## Quy trình trình diễn

1. Mở danh mục ở cửa sổ bạn đọc, tìm theo tác giả, kết hợp thể loại và tình trạng. Mở một đầu sách để xem cả tổng số bản và số có thể mượn. Đăng ký tài khoản hoặc đăng nhập, gửi yêu cầu từ một đầu sách còn bản.
2. Vào **Sách của tôi** để xem yêu cầu đang chờ. Gửi lại cùng đầu sách để xem lý do bị từ chối. Có thể hủy rồi gửi yêu cầu mới. Số bản hiện còn giữ nguyên cho đến khi duyệt.
3. Ở cửa sổ thủ thư, mở **Quản lý thư viện → Duyệt yêu cầu**, chọn hạn trả và duyệt. Hạn trả gợi ý sau 14 ngày, cho phép sửa trên từng phiếu. Có thể từ chối một yêu cầu khác và nhập lý do.
4. Tải lại **Sách của tôi** ở cửa sổ bạn đọc để xem phiếu hoặc lý do từ chối. Thủ thư tra cứu **Phiếu mượn** theo tên/mã người đọc, đầu sách, khoảng ngày mượn hoặc tình trạng quá hạn. Chọn **Nhận trả** để hoàn một bản về kho.
5. Vào **Thống kê**, chọn tháng và bấm **Tra cứu**. Số lượt mượn và năm đầu sách đứng đầu được tính theo ngày lập phiếu. Mỗi bạn đọc chỉ được tính một lần trong số bạn đọc khác nhau của tháng. Khi bằng lượt mượn, danh sách xếp theo mã đầu sách.
6. Ở tab **Thể loại**, thử xóa thể loại đã có sách. Ở tab **Đầu sách**, thêm hoặc sửa sách, nhập thêm bản rồi mở tên sách để xem ngày nhập, số lượng và người thực hiện. Chọn **Bạn đọc** để tra theo mã, tên hoặc lớp. Bấm tên tài khoản ở thanh trên để cập nhật liên hệ.

Ngày nghiệp vụ theo giờ Việt Nam (UTC+7). Phiếu quá hạn khi chưa trả và hạn trả trước ngày hiện tại. Yêu cầu đang chờ không giữ chỗ. Nếu hết bản lúc duyệt, giao dịch được hoàn tác và thủ thư có thể nhập bổ sung hoặc từ chối kèm lý do.

## Cấu trúc mã nguồn

| Tệp | Trách nhiệm |
| --- | --- |
| server.js | Ghép frontend tĩnh và REST API cùng nguồn cho lệnh start |
| frontend/app.js, frontend/ui.js | Điều hướng, đăng nhập, hồ sơ, danh mục, các màn hình bạn đọc và thành phần giao diện |
| frontend/staff.js | Biểu mẫu quản trị, tra cứu chứng từ và thống kê |
| backend/src/server.js, backend/src/validate.js | Khởi động Express, quy tắc nhập liệu, lỗi JSON của API |
| backend/src/auth.js | Băm mật khẩu bằng scrypt và salt riêng, phiên cookie HttpOnly, kiểm tra vai trò và hồ sơ |
| backend/src/catalog.js | Thể loại, đầu sách, nhập kho và nhật ký nhập |
| backend/src/circulation.js | Yêu cầu, duyệt, lập phiếu, trả sách, quá hạn và thống kê |
| backend/src/db.js | Pool MySQL, truy vấn tham số hóa và giao dịch |
| backend/database/schema.sql | Bảng InnoDB, khóa ngoại, ràng buộc duy nhất và chỉ mục |
| backend/scripts/setup.js, backend/scripts/demo.js, backend/database/ | Khởi tạo dữ liệu và tài khoản thủ thư |
| backend/test/workflow.test.js | Kiểm thử tích hợp HTTP và MySQL |

Khi thêm trường vào bảng trên CSDL đã có dữ liệu, dùng lệnh ALTER TABLE phù hợp. Lệnh setup dùng CREATE TABLE IF NOT EXISTS để khởi tạo và không thay đổi cấu trúc bảng đã tồn tại.

## REST API chính

Các đường dẫn dưới đây có tiền tố /api. Các yêu cầu ghi gửi JSON và dùng cookie của phiên. API trả thông tin lỗi trong thuộc tính message. Các danh sách /books, /readers, /requests và /loans hỗ trợ page và limit (1–100). Khi có tham số phân trang, phản hồi gồm items, total, page, pages và limit. Khi bỏ cả hai, API trả về mảng như phiên bản ban đầu.

| Quyền | Phương thức và đường dẫn | Mục đích |
| --- | --- | --- |
| Công khai | POST /auth/register, POST /auth/login, POST /auth/logout | Tạo bạn đọc, tạo phiên, thu hồi phiên |
| Công khai | GET /categories, GET /books, GET /books/:id | Danh mục, bộ lọc q/category/availability và chi tiết |
| Chủ tài khoản | GET /me, PATCH /me | Lấy phiên hiện tại hoặc cập nhật hồ sơ của chính mình |
| Bạn đọc | POST /requests, PATCH /requests/:id/cancel | Gửi và hủy yêu cầu đang chờ của mình |
| Bạn đọc | GET /me/requests, GET /me/loans | Xem lịch sử cá nhân |
| Thủ thư | GET /readers?q= | Tìm theo mã sinh viên, tên hoặc lớp |
| Thủ thư | POST /categories, PATCH hoặc DELETE /categories/:id | Quản lý thể loại |
| Thủ thư | POST /books, PUT /books/:id, POST /books/:id/stock | Thêm, sửa đầu sách và nhập bổ sung |
| Thủ thư | GET /requests, PATCH /requests/:id/decision | Lọc trạng thái và xử lý yêu cầu |
| Thủ thư | GET /loans, PATCH /loans/:id/return | Tra cứu, lọc quá hạn và nhận trả |
| Thủ thư | GET /stats?month=YYYY-MM | Tổng lượt, bạn đọc khác nhau và top 5 |

## Kiểm thử

```bat
npm test
```

Bộ kiểm thử dùng thông số kết nối MySQL trong .env, tự tạo CSDL tạm có tên ngẫu nhiên bắt đầu bằng moc_test_, rồi xóa đúng CSDL tạm sau khi hoàn tất. Tài khoản chạy test cần quyền CREATE DATABASE và DROP cho CSDL thử nghiệm. Các ca kiểm tra gồm quyền truy cập, thu hồi phiên, cập nhật hồ sơ, quản lý kho, hủy và từ chối, duyệt đồng thời bản cuối, trả đồng thời một phiếu, lọc quá hạn và thống kê.

Nếu báo ECONNREFUSED, kiểm tra dịch vụ MySQL, DB_HOST và DB_PORT. Nếu báo Access denied, kiểm tra DB_USER, DB_PASSWORD và quyền tạo CSDL. Khi dùng cổng web khác, đổi PORT trong .env và mở đúng cổng đó. Khi triển khai sau reverse proxy HTTPS, đặt NODE_ENV=production và PUBLIC_ORIGIN bằng địa chỉ HTTPS của ứng dụng.
