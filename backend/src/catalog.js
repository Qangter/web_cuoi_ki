// Các API quản lý thể loại, đầu sách và số lượng sách trong kho.
const { rows, transaction, listRows } = require("./db");
const { role } = require("./auth");
const {
  fail,
  str,
  integer,
  cover,
  code,
  date,
  today,
  allowed,
} = require("./validate");
const staff = role("librarian");
const bookSelect =
  "SELECT b.*, c.name category FROM books b JOIN categories c ON c.id=b.categoryId";
// Chuẩn hóa dữ liệu sách trước khi trả về frontend.
function fields(b) {
  return [
    code(b.code, "mã sách"),
    str(b.title, "tên sách", 200),
    str(b.author, "tác giả", 160),
    str(b.publisher, "nhà xuất bản", 160),
    integer(b.pubYear, "Năm xuất bản", 1, Number(today().slice(0, 4)) + 1),
    integer(b.categoryId, "Thể loại"),
    cover(b.cover),
    str(b.description, "mô tả", 1800, false),
  ];
}
// Cập nhật tồn kho và ghi nhận lần nhập sách của thủ thư.
async function stock(con, bookId, quantity, received, staffId) {
  await rows(
    "INSERT INTO stock_entries(bookId,quantity,received,staffId) VALUES(?,?,?,?)",
    [bookId, quantity, received, staffId],
    con,
  );
  await rows(
    "UPDATE books SET total=total+?,available=available+? WHERE id=?",
    [quantity, quantity, bookId],
    con,
  );
}
// Đăng ký các route danh mục sách và thể loại.
function catalogRoutes(app) {
  // Lấy danh sách thể loại.
  app.get("/api/categories", async (req, res) =>
    res.json(
      await rows(
        "SELECT c.id,c.name,COUNT(b.id) bookCount FROM categories c LEFT JOIN books b ON b.categoryId=c.id GROUP BY c.id ORDER BY c.name",
      ),
    ),
  );
  // Thêm thể loại; chỉ thủ thư được thực hiện.
  app.post("/api/categories", staff, async (req, res) => {
    const r = await rows("INSERT INTO categories(name) VALUES(?)", [
      str(req.body.name, "tên thể loại", 100),
    ]);
    res.status(201).json({ id: r.insertId });
  });
  // Sửa tên thể loại theo id.
  app.patch("/api/categories/:id", staff, async (req, res) => {
    const r = await rows("UPDATE categories SET name=? WHERE id=?", [
      str(req.body.name, "tên thể loại", 100),
      integer(req.params.id, "Mã thể loại"),
    ]);
    if (!r.affectedRows) fail(404, "Không tìm thấy thể loại.");
    res.json({ ok: true });
  });
  // Xóa thể loại nếu không còn sách tham chiếu.
  app.delete("/api/categories/:id", staff, async (req, res) => {
    const r = await rows("DELETE FROM categories WHERE id=?", [
      integer(req.params.id, "Mã thể loại"),
    ]);
    if (!r.affectedRows) fail(404, "Không tìm thấy thể loại.");
    res.json({ ok: true });
  });
  // Tìm kiếm và phân trang danh sách sách.
  app.get("/api/books", async (req, res) => {
    const conditions = [],
      values = [];
    const q = str(req.query.q, "từ khóa", 200, false);
    if (q) {
      conditions.push("(b.title LIKE ? OR b.author LIKE ? OR b.code LIKE ?)");
      values.push("%" + q + "%", "%" + q + "%", "%" + q + "%");
    }
    if (req.query.category) {
      conditions.push("b.categoryId=?");
      values.push(integer(req.query.category, "Thể loại"));
    }
    if (req.query.availability) {
      allowed(req.query.availability, ["available", "out"], "Tình trạng");
      conditions.push(
        req.query.availability === "out" ? "b.available=0" : "b.available>0",
      );
    }
    res.json(
      await listRows(
        bookSelect +
          (conditions.length ? " WHERE " + conditions.join(" AND ") : ""),
        values, "b.id", req.query,
      ),
    );
  });
  // Lấy thông tin chi tiết một đầu sách.
  app.get("/api/books/:id", async (req, res) => {
    const [b] = await rows(bookSelect + " WHERE b.id=?", [
      integer(req.params.id, "Mã đầu sách"),
    ]);
    if (!b) fail(404, "Không tìm thấy đầu sách.");
    if (req.user?.role === "librarian")
      b.entries = await rows(
        "SELECT e.id,e.quantity,e.received,u.name staff FROM stock_entries e JOIN users u ON u.id=e.staffId WHERE e.bookId=? ORDER BY e.received DESC,e.id DESC",
        [b.id],
      );
    res.json(b);
  });
  // Tạo đầu sách mới.
  app.post("/api/books", staff, async (req, res) => {
    const f = fields(req.body),
      qty = integer(req.body.quantity, "Số bản ban đầu", 0, 100000);
    const id = await transaction(async (con) => {
      const r = await rows(
        "INSERT INTO books(code,title,author,publisher,pubYear,categoryId,cover,description) VALUES(?,?,?,?,?,?,?,?)",
        f,
        con,
      );
      if (qty) await stock(con, r.insertId, qty, today(), req.user.id);
      return r.insertId;
    });
    res.status(201).json({ id });
  });
  // Cập nhật toàn bộ thông tin một đầu sách.
  app.put("/api/books/:id", staff, async (req, res) => {
    const r = await rows(
      "UPDATE books SET code=?,title=?,author=?,publisher=?,pubYear=?,categoryId=?,cover=?,description=? WHERE id=?",
      [...fields(req.body), integer(req.params.id, "Mã đầu sách")],
    );
    if (!r.affectedRows) fail(404, "Không tìm thấy đầu sách.");
    res.json({ ok: true });
  });
  // Nhập thêm số lượng cho một đầu sách.
  app.post("/api/books/:id/stock", staff, async (req, res) => {
    const id = integer(req.params.id, "Mã đầu sách"),
      qty = integer(req.body.quantity, "Số lượng", 1, 100000),
      d = date(req.body.received, "Ngày nhập");
    if (d > today()) fail(400, "Ngày nhập kho không được ở tương lai.");
    await transaction(async (con) => {
      const [b] = await rows(
        "SELECT id FROM books WHERE id=? FOR UPDATE",
        [id],
        con,
      );
      if (!b) fail(404, "Không tìm thấy đầu sách.");
      await stock(con, id, qty, d, req.user.id);
    });
    res.status(201).json({ ok: true });
  });
}
module.exports = { catalogRoutes, stock };
