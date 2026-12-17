// Các API và nghiệp vụ mượn sách, duyệt yêu cầu, trả sách và thống kê.
const { rows, transaction, listRows } = require("./db");
const { role } = require("./auth");
const { fail, str, integer, date, today, allowed } = require("./validate");
// Middleware phân quyền dùng chung cho bạn đọc và thủ thư.
const reader = role("reader"),
  staff = role("librarian");
const requestList =
  "SELECT r.id,r.status,r.requestedAt,r.reason,b.title,b.code bookCode,b.available,u.code readerCode,u.name readerName FROM requests r JOIN users u ON u.id=r.readerId JOIN books b ON b.id=r.bookId";
const loanFrom =
  " FROM loans l JOIN requests r ON r.id=l.requestId JOIN users u ON u.id=r.readerId JOIN books b ON b.id=r.bookId";
const loanList =
  "SELECT l.id,l.borrowed,l.due,l.returned,b.title,b.code bookCode,u.name readerName,u.code readerCode" +
  loanFrom;
// Đăng ký các route thuộc quy trình lưu thông sách.
function circulationRoutes(app) {
  // Bạn đọc tạo yêu cầu mượn sách.
  app.post("/api/requests", reader, async (req, res) => {
    const id = integer(req.body.bookId, "Đầu sách");
    const entry = await transaction(async (con) => {
      const [book] = await rows(
        "SELECT available FROM books WHERE id=? FOR SHARE",
        [id],
        con,
      );
      if (!book) fail(404, "Không tìm thấy đầu sách.");
      if (!book.available) fail(409, "Đầu sách hiện đã hết bản có thể mượn.");
      return rows(
        "INSERT INTO requests(readerId,bookId,requestedAt) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 HOUR))",
        [req.user.id, id],
        con,
      );
    });
    res.status(201).json({ id: entry.insertId });
  });
  // Bạn đọc xem các yêu cầu mượn của mình.
  app.get("/api/me/requests", reader, async (req, res) =>
    res.json(
      await rows(requestList + " WHERE r.readerId=? ORDER BY r.id DESC", [
        req.user.id,
      ]),
    ),
  );
  // Bạn đọc xem các sách đang hoặc đã mượn.
  app.get("/api/me/loans", reader, async (req, res) =>
    res.json(
      await rows(loanList + " WHERE r.readerId=? ORDER BY l.id DESC", [
        req.user.id,
      ]),
    ),
  );
  // Thủ thư xem và lọc toàn bộ yêu cầu mượn.
  app.get("/api/requests", staff, async (req, res) => {
    const state = req.query.status;
    if (state)
      allowed(
        state,
        ["pending", "approved", "rejected", "cancelled"],
        "Trạng thái",
      );
    res.json(
      await listRows(
        requestList +
          (state ? " WHERE r.status=?" : ""),
        state ? [state] : [], "r.id DESC", req.query,
      ),
    );
  });
  // Bạn đọc hủy yêu cầu của chính mình.
  app.patch("/api/requests/:id/cancel", reader, async (req, res) => {
    const r = await rows(
      "UPDATE requests SET status='cancelled',decidedAt=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 HOUR) WHERE id=? AND readerId=? AND status='pending'",
      [integer(req.params.id, "Mã yêu cầu"), req.user.id],
    );
    if (!r.affectedRows)
      fail(409, "Chỉ có thể hủy yêu cầu của bạn khi đang chờ duyệt.");
    res.json({ ok: true });
  });
  // Thủ thư duyệt hoặc từ chối yêu cầu mượn.
  app.patch("/api/requests/:id/decision", staff, async (req, res) => {
    const id = integer(req.params.id, "Mã yêu cầu");
    const outcome = allowed(
      req.body.status,
      ["approved", "rejected"],
      "Quyết định",
    );
    const reason =
      outcome === "rejected"
        ? str(req.body.reason, "lý do từ chối", 500)
        : null;
    const borrowed = today(),
      due = outcome === "approved" ? date(req.body.due, "Hạn trả") : null;
    if (due && due < borrowed) fail(400, "Hạn trả phải từ ngày mượn trở đi.");
    await transaction(async (con) => {
      const [r] = await rows(
        "SELECT id,bookId,status FROM requests WHERE id=? FOR UPDATE",
        [id],
        con,
      );
      if (!r) fail(404, "Không tìm thấy yêu cầu.");
      if (r.status !== "pending")
        fail(409, "Yêu cầu đã được xử lý hoặc đã hủy.");
      if (outcome === "approved") {
        const updated = await rows(
          "UPDATE books SET available=available-1 WHERE id=? AND available>0",
          [r.bookId],
          con,
        );
        if (!updated.affectedRows)
          fail(409, "Đầu sách đã hết bản. Yêu cầu vẫn đang chờ duyệt.");
        await rows(
          "INSERT INTO loans(requestId,borrowed,due) VALUES(?,?,?)",
          [id, borrowed, due],
          con,
        );
      }
      await rows(
        "UPDATE requests SET status=?,staffId=?,reason=?,decidedAt=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 HOUR) WHERE id=?",
        [outcome, req.user.id, reason, id],
        con,
      );
    });
    res.json({ ok: true });
  });
  // Thủ thư xem danh sách lượt mượn.
  app.get("/api/loans", staff, async (req, res) => {
    const conditions = [],
      args = [];
    const readerQ = str(req.query.reader, "bạn đọc", 190, false),
      bookQ = str(req.query.book, "đầu sách", 200, false);
    if (readerQ) {
      conditions.push("(u.code LIKE ? OR u.name LIKE ?)");
      args.push("%" + readerQ + "%", "%" + readerQ + "%");
    }
    if (bookQ) {
      conditions.push("(b.code LIKE ? OR b.title LIKE ?)");
      args.push("%" + bookQ + "%", "%" + bookQ + "%");
    }
    if (req.query.from) {
      conditions.push("l.borrowed>=?");
      args.push(date(req.query.from, "Từ ngày"));
    }
    if (req.query.to) {
      conditions.push("l.borrowed<=?");
      args.push(date(req.query.to, "Đến ngày"));
    }
    if (req.query.from && req.query.to && req.query.from > req.query.to)
      fail(400, "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.");
    if (req.query.state) {
      allowed(req.query.state, ["overdue", "open", "returned"], "Tình trạng");
      if (req.query.state === "overdue") {
        conditions.push("l.returned IS NULL AND l.due<?");
        args.push(today());
      } else
        conditions.push(
          req.query.state === "open"
            ? "l.returned IS NULL"
            : "l.returned IS NOT NULL",
        );
    }
    res.json(
      await listRows(
        loanList +
          (conditions.length ? " WHERE " + conditions.join(" AND ") : ""),
        args, "l.id DESC", req.query,
      ),
    );
  });
  // Thủ thư xác nhận sách được trả và cập nhật kho.
  app.patch("/api/loans/:id/return", staff, async (req, res) => {
    const id = integer(req.params.id, "Mã phiếu");
    await transaction(async (con) => {
      const [loan] = await rows(
        "SELECT requestId,returned FROM loans WHERE id=? FOR UPDATE",
        [id],
        con,
      );
      if (!loan) fail(404, "Không tìm thấy phiếu mượn.");
      if (loan.returned) fail(409, "Phiếu này đã ghi nhận trả sách.");
      await rows(
        "UPDATE loans SET returned=?,returnStaffId=? WHERE id=?",
        [today(), req.user.id, id],
        con,
      );
      await rows(
        "UPDATE books b JOIN requests r ON r.bookId=b.id SET b.available=b.available+1 WHERE r.id=?",
        [loan.requestId],
        con,
      );
    });
    res.json({ ok: true });
  });
  // Trả về các số liệu thống kê cho màn hình quản trị.
  app.get("/api/stats", staff, async (req, res) => {
    const month = req.query.month;
    if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
      fail(400, "Chọn tháng thống kê hợp lệ.");
    const first = date(month + "-01", "Tháng");
    const period =
      " WHERE l.borrowed>=? AND l.borrowed<DATE_ADD(?, INTERVAL 1 MONTH)";
    const stats = await transaction(async (con) => {
      const [totals] = await rows(
        "SELECT COUNT(*) loans,COUNT(DISTINCT r.readerId) readers" +
          loanFrom +
          period,
        [first, first],
        con,
      );
      const top = await rows(
        "SELECT b.code,b.title,COUNT(*) count" +
          loanFrom +
          period +
          " GROUP BY b.id,b.code,b.title ORDER BY count DESC,b.code LIMIT 5",
        [first, first],
        con,
      );
      return { ...totals, top };
    });
    res.json(stats);
  });
}
module.exports = { circulationRoutes };
