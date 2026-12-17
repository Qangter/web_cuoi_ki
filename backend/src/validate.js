// Tập trung các lỗi nghiệp vụ có mã HTTP và các hàm kiểm tra dữ liệu đầu vào.
class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
// Ném lỗi có mã HTTP để error middleware trong server.js xử lý thống nhất.
function fail(status, message) {
  throw new Problem(status, message);
}
// Kiểm tra một giá trị dạng chuỗi, đồng thời giới hạn độ dài và trạng thái bắt buộc.
function str(value, label, max, required = true) {
  if (value == null && !required) return "";
  if (typeof value !== "string" || (required && !value.trim()))
    fail(400, "Vui lòng nhập " + label + ".");
  if (value.trim().length > max)
    fail(400, label + " vượt quá " + max + " ký tự.");
  return value.trim();
}
// Chuyển và kiểm tra giá trị số nguyên trong khoảng cho phép.
function integer(v, label, min = 1, max = 2147483647) {
  if (
    !["number", "string"].includes(typeof v) ||
    !/^\d+$/.test(String(v)) ||
    !Number.isSafeInteger(+v) ||
    +v < min ||
    +v > max
  )
    fail(400, label + " phải là số nguyên từ " + min + " đến " + max + ".");
  return +v;
}
// Kiểm tra ngày theo định dạng mà ứng dụng cho phép.
function date(v, label) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v))
    fail(400, label + " không hợp lệ.");
  const d = new Date(v + "T00:00:00Z");
  if (
    !Number.isFinite(+d) ||
    d.toISOString().slice(0, 10) !== v ||
    v < "1000-01-01"
  )
    fail(400, label + " không hợp lệ.");
  return v;
}
// Lấy ngày hiện tại theo múi giờ của hệ thống ứng dụng.
function today() {
  return new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
}
// Kiểm tra và chuẩn hóa địa chỉ email.
function email(v) {
  const s = str(v, "email", 190).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
    fail(400, "Địa chỉ email không hợp lệ.");
  return s;
}
// Kiểm tra mã định danh như mã sinh viên hoặc mã sách.
function code(v, label = "mã sinh viên") {
  const s = str(v, label, 32).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]*$/.test(s))
    fail(
      400,
      label + " chỉ gồm chữ không dấu, số, dấu gạch ngang hoặc gạch dưới.",
    );
  return s;
}
// Kiểm tra đường dẫn ảnh bìa sách.
function cover(v) {
  const s = str(v, "đường dẫn ảnh bìa", 600);
  if (/^\/covers\/(?:0[1-8]|series\/(?:0[1-9]|1[0-2]))\.webp$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.protocol === "https:" && !u.username && !u.password) return u.href;
  } catch {}
  fail(400, "Chọn bìa có sẵn hoặc nhập địa chỉ ảnh HTTPS.");
}
// Chỉ chấp nhận giá trị thuộc danh sách lựa chọn hợp lệ.
function allowed(v, choices, label) {
  if (!choices.includes(v)) fail(400, label + " không hợp lệ.");
  return v;
}
module.exports = {
  Problem,
  fail,
  str,
  integer,
  date,
  today,
  email,
  code,
  cover,
  allowed,
};
