// Xử lý mật khẩu, session, cookie, người dùng hiện tại và các API xác thực.
const {
  randomBytes,
  scrypt,
  timingSafeEqual,
  createHash,
} = require("node:crypto");
const derive = require("node:util").promisify(scrypt);
const { rows, listRows } = require("./db");
const { fail, str, code, email } = require("./validate");
const publicFields = "id, code, name, email, className, phone, address, role";
// Băm mật khẩu khi đăng ký; mật khẩu gốc không được lưu vào database.
async function hash(password) {
  if (
    typeof password !== "string" ||
    password.length < 8 ||
    password.length > 128
  )
    fail(400, "Mật khẩu cần từ 8 đến 128 ký tự.");
  const salt = randomBytes(16).toString("hex");
  const key = await derive(password, salt, 64);
  return salt + "." + key.toString("hex");
}
// Băm token session trước khi lưu hoặc tìm trong database.
const digest = (v) => createHash("sha256").update(v).digest("hex");
// Đọc token session từ cookie moc_session của request.
function cookieToken(req) {
  return (req.headers.cookie || "").match(
    /(?:^|;\s*)moc_session=([a-f0-9]{64})(?:;|$)/,
  )?.[1];
}

const opts = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
};


// Middleware xác định user từ cookie và gắn user vào req.user nếu session hợp lệ.
async function identify(req, res, next) {
  const token = cookieToken(req);
  if (token)
    [req.user] = await rows(
      "SELECT " +
        publicFields
          .split(", ")
          .map((s) => "u." + s)
          .join(", ") +
        " FROM sessions s JOIN users u ON u.id=s.userId WHERE s.tokenHash=? AND s.expiresAt>UTC_TIMESTAMP()",
      [digest(token)],
    );
  next();
}


// Chặn request nếu người dùng chưa đăng nhập.
function requireUser(req, res, next) {
  if (!req.user) fail(401, "Vui lòng đăng nhập để tiếp tục.");
  next();
}


// Middleware kiểm tra người dùng có đúng vai trò reader/librarian hay không.
function role(r) {
  return (req, res, next) => {
    requireUser(req, res, () => {
      if (req.user.role !== r)
        fail(403, "Tài khoản không có quyền thực hiện thao tác này.");
      next();
    });
  };
}


// Lấy và kiểm tra các trường thông tin hồ sơ người dùng.
function profile(b) {
  const phone = str(b.phone, "số điện thoại", 25, false);
  if (phone && !/^\+?[0-9][0-9 ().-]{6,23}$/.test(phone))
    fail(400, "Số điện thoại không hợp lệ.");
  return [
    str(b.name, "họ tên", 100),
    email(b.email),
    str(b.className, "lớp", 40, false),
    phone,
    str(b.address, "địa chỉ", 220, false),
  ];
}
// Đăng ký toàn bộ route liên quan đến tài khoản và xác thực.
function authRoutes(app) {
  // Tạo tài khoản bạn đọc mới.
  app.post("/api/auth/register", async (req, res) => {
    const p = profile(req.body),
      id = code(req.body.code),
      pass = await hash(req.body.password);
    await rows(
      "INSERT INTO users(name,email,className,phone,address,code,passHash) VALUES(?,?,?,?,?,?,?)",
      [...p, id, pass],
    );
    res.status(201).json({ message: "Đã tạo tài khoản bạn đọc." });
  });
  // Kiểm tra thông tin đăng nhập và tạo session mới.
  app.post("/api/auth/login", async (req, res) => {
    const key = str(req.body.login, "mã hoặc email", 190);
    const password = req.body.password;
    if (
      typeof password !== "string" ||
      password.length > 128 ||
      !password.length
    )
      fail(400, "Vui lòng nhập mật khẩu hợp lệ.");
    const [user] = await rows(
      "SELECT " +
        publicFields +
        ", passHash FROM users WHERE code=? OR email=?",
      [key, key],
    );
    const [salt, saved] = (
      user?.passHash || "00000000000000000000000000000000."
    ).split(".");
    const actual = await derive(password, salt, 64);
    if (!user || !timingSafeEqual(actual, Buffer.from(saved, "hex")))
      fail(401, "Mã đăng nhập hoặc mật khẩu chưa đúng.");
    const token = randomBytes(32).toString("hex"),
      old = cookieToken(req);
    if (old)
      await rows("DELETE FROM sessions WHERE tokenHash=?", [digest(old)]);
    await rows("DELETE FROM sessions WHERE expiresAt<=UTC_TIMESTAMP()");
    await rows(
      "INSERT INTO sessions VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 12 HOUR))",
      [digest(token), user.id],
    );
    res.cookie("moc_session", token, { ...opts, maxAge: 12 * 3600000 });
    delete user.passHash;
    res.json(user);
  });
  // Xóa session hiện tại ở database và xóa cookie phía trình duyệt.
  app.post("/api/auth/logout", async (req, res) => {
    const t = cookieToken(req);
    if (t) await rows("DELETE FROM sessions WHERE tokenHash=?", [digest(t)]);
    res.clearCookie("moc_session", opts).json({ message: "Đã đăng xuất." });
  });
  // Trả về user hiện tại nếu cookie session hợp lệ.
  app.get("/api/me", (req, res) => res.json(req.user || null));
  // Cập nhật thông tin cá nhân của user đang đăng nhập.
  app.patch("/api/me", requireUser, async (req, res) => {
    await rows(
      "UPDATE users SET name=?,email=?,className=?,phone=?,address=? WHERE id=?",
      [...profile(req.body), req.user.id],
    );
    res.json(
      (
        await rows("SELECT " + publicFields + " FROM users WHERE id=?", [
          req.user.id,
        ])
      )[0],
    );
  });
  // Cho thủ thư tìm kiếm danh sách bạn đọc.
  app.get("/api/readers", role("librarian"), async (req, res) => {
    const q = "%" + str(req.query.q, "từ khóa", 190, false) + "%";
    res.json(
      await listRows(
        "SELECT " +
          publicFields +
          " FROM users WHERE role='reader' AND (code LIKE ? OR name LIKE ? OR className LIKE ?)",
        [q, q, q], "name,id", req.query,
      ),
    );
  });
}
module.exports = { hash, identify, role, authRoutes };
