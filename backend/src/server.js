// Điểm khởi tạo backend: cấu hình Express, middleware, route và xử lý lỗi.
const express = require("express");
const { pool } = require("./db");
const { identify, authRoutes } = require("./auth");
const { catalogRoutes } = require("./catalog");
const { circulationRoutes } = require("./circulation");
const { Problem, fail } = require("./validate");
const app = express();
// Không để lộ framework đang sử dụng qua HTTP header.
app.disable("x-powered-by");
// Thêm các HTTP security headers cho mọi response.
app.use((req, res, next) => {
  res
    .set("X-Content-Type-Options", "nosniff")
    .set("Referrer-Policy", "same-origin")
    .set(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: data:; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'self'",
    );
  next();
});
// Middleware chung cho API: chống cache, kiểm tra origin và JSON request.
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    if (
      req.headers.origin &&
      req.headers.origin !== req.protocol + "://" + req.get("host") &&
      req.headers.origin !== process.env.PUBLIC_ORIGIN
    )
      fail(403, "Nguồn gửi yêu cầu không hợp lệ.");
    if (!req.is("application/json"))
      fail(415, "Dữ liệu gửi lên phải ở dạng JSON.");
  }
  next();
});
// Parse JSON body và xác định người dùng từ cookie session.
app.use(
  "/api",
  express.json({ limit: "40kb" }),
  (req, res, next) => {
    req.body ??= {};
    next();
  },
  identify,
);
// Đăng ký các nhóm route của hệ thống.
authRoutes(app);
catalogRoutes(app);
circulationRoutes(app);
// Response mặc định cho API không tồn tại.
app.use("/api", (req, res) =>
  res.status(404).json({ message: "Không tìm thấy API." }),
);
// Chuyển các lỗi validate/database thành response JSON thống nhất.
app.use((err, req, res, next) => {
  if (err instanceof Problem)
    return res.status(err.status).json({ message: err.message });
  if (err.type === "entity.parse.failed" || err.type === "entity.too.large")
    return res
      .status(err.status)
      .json({ message: "JSON không hợp lệ hoặc vượt kích thước cho phép." });
  if (err.code === "ER_DUP_ENTRY") {
    const reason = err.sqlMessage?.includes("one_pending")
      ? "Bạn đã có yêu cầu chờ duyệt cho đầu sách này."
      : err.sqlMessage?.includes("email")
        ? "Email đã được sử dụng."
        : err.sqlMessage?.includes("name")
          ? "Tên thể loại đã tồn tại."
          : "Mã đã được sử dụng.";
    return res.status(409).json({ message: reason });
  }
  if (err.code === "ER_ROW_IS_REFERENCED_2")
    return res
      .status(409)
      .json({ message: "Thể loại đang có đầu sách, không thể xóa." });
  if (err.code === "ER_NO_REFERENCED_ROW_2")
    return res
      .status(400)
      .json({
        message: "Dữ liệu liên kết không còn tồn tại. Hãy tải lại trang.",
      });
  if (err.code === "ER_LOCK_DEADLOCK" || err.code === "ER_LOCK_WAIT_TIMEOUT")
    return res
      .status(409)
      .json({ message: "Dữ liệu đang được cập nhật. Vui lòng thử lại." });
  console.error(
    err.code || err.name,
    err instanceof TypeError ? err.stack : "",
  );
  res
    .status(500)
    .json({ message: "Máy chủ chưa thể hoàn tất thao tác. Vui lòng thử lại." });
});
// Kiểm tra database trước rồi mới mở cổng HTTP.
function listen(application) {
  pool
    .query("SELECT 1 FROM users LIMIT 1")
    .then(() => {
      const port = Number(process.env.PORT || 3000);
      application.listen(port, () =>
        console.log("Thư viện Mộc đang chạy tại http://localhost:" + port),
      );
    })
    .catch((err) => {
      console.error(
        "Không kết nối được CSDL. Kiểm tra .env và chạy npm run setup.",
        err.code,
      );
      process.exit(1);
    });
}
if (require.main === module) listen(app);
module.exports = app;
module.exports.listenWithDatabase = listen;
