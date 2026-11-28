const { randomBytes } = require("node:crypto");
const { rows } = require("../src/db");
const { hash } = require("../src/auth");
const { stock } = require("../src/catalog");
const { today } = require("../src/validate");
const series = require("../database/demo-series.json");

const editions = [
  ["Nhập môn", "Giới thiệu các khái niệm nền tảng và những câu hỏi thường gặp."],
  ["Chuyên đề", "Phân tích các chủ đề chuyên sâu qua những bài đọc có chú giải."],
  ["Sổ tay", "Tập hợp các ghi chú, bảng tra và tình huống để tham khảo nhanh."],
  ["Góc nhìn Việt Nam", "Khảo sát các trường hợp điển hình trong bối cảnh Việt Nam."],
];
const publishers = ["Tủ sách Mộc", "Học liệu Phương Nam", "Tri thức Sông Hồng", "Sách Bến Xanh"];
const familyNames = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Đặng", "Vũ", "Trương", "Đỗ", "Đinh", "Bùi", "Lý"];
const givenNames = ["Minh An", "Ngọc Linh", "Hà My", "Quang Huy", "Thu Hà", "Đức Anh", "Hải Yến", "Nhật Minh", "Gia Hân", "Tuấn Kiệt", "Thảo Nguyên", "Mai Chi"];
const reasons = ["Bản sách đang được tu sửa.", "Đầu sách đang được kiểm kê.", "Đã hết bản có thể giao tại thời điểm xét duyệt."];
const pad = (n) => String(n).padStart(3, "0");
function shift(day, offset) {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

async function createBooks(con, adminId, day) {
  const books = [];
  for (const [group, [category, ...topics]] of series.entries()) {
    await rows("INSERT INTO categories(name) VALUES(?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)", [category], con);
    const [cat] = await rows("SELECT id FROM categories WHERE name=?", [category], con);
    for (const [edition, [label, summary]] of editions.entries()) {
      for (const [index, topic] of topics.entries()) {
        const n = books.length;
        const title = topic + " – " + label;
        const author = familyNames[(group + index) % 12] + " " + givenNames[(group + edition + 3 * index) % 12];
        const { insertId } = await rows(
          "INSERT INTO books(code,title,author,publisher,pubYear,categoryId,cover,description) VALUES(?,?,?,?,?,?,?,?)",
          ["MOC-" + pad(n + 1), title, author, publishers[(group + edition) % publishers.length],
            Math.min(2016 + (n % 10), Number(day.slice(0, 4)) - 2), cat.id,
            "/covers/series/" + String(group + 1).padStart(2, "0") + ".webp", topic + ". " + summary], con);
        // Đầu sách cuối có đúng một bản để trình diễn hai yêu cầu cùng chờ duyệt.
        const onlyCopy = group === series.length - 1 && edition === editions.length - 1 && index === topics.length - 1;
        await stock(con, insertId, onlyCopy ? 1 : 6 + n % 12, shift(day, -400), adminId);
        if (!onlyCopy && n % 3 === 0) await stock(con, insertId, 2 + n % 5, shift(day, -60), adminId);
        books.push(insertId);
      }
    }
  }
  return books;
}
async function createReaders(con) {
  const readers = [];
  const demoPassword = process.env.DEMO_READER_PASSWORD;
  if (!demoPassword || demoPassword.length < 8 || demoPassword.length > 128)
    throw Error("Điền DEMO_READER_PASSWORD (8–128 ký tự) để tạo hai tài khoản bạn đọc thử.");
  for (const family of familyNames) {
    for (const given of givenNames) {
      const n = readers.length;
      const code = "MOC-SV" + pad(n + 1);
      const { insertId } = await rows(
        "INSERT INTO users(code,name,email,className,role,passHash) VALUES(?,?,?,?,'reader',?)",
        [code, family + " " + given, code.toLowerCase() + "@example.test",
          ["CNTT", "QTKD", "KT", "NNA", "SP", "TK"][n % 6] + (23 + Math.floor(n / 6) % 4),
          await hash(n < 2 ? demoPassword : randomBytes(24).toString("hex"))], con);
      readers.push(insertId);
    }
  }
  return readers;
}
async function seedDemo(con, adminId) {
  const day = today();
  const books = await createBooks(con, adminId, day);
  const readers = await createReaders(con);
  async function request(readerId, bookId, status, sent, decided, reason = null) {
    const staff = ["rejected", "approved"].includes(status) ? adminId : null;
    const { insertId } = await rows(
      "INSERT INTO requests(readerId,bookId,status,requestedAt,decidedAt,staffId,reason) VALUES(?,?,?,?,?,?,?)",
      [readerId, bookId, status, sent, decided, staff, reason], con);
    return insertId;
  }
  async function loan(readerId, bookId, borrowed, due, returned) {
    const id = await request(readerId, bookId, "approved", shift(borrowed, -1), borrowed);
    await rows("INSERT INTO loans(requestId,borrowed,due,returned,returnStaffId) VALUES(?,?,?,?,?)",
      [id, borrowed, due, returned, returned ? adminId : null], con);
    if (!returned) {
      const result = await rows("UPDATE books SET available=available-1 WHERE id=? AND available>0", [bookId], con);
      if (!result.affectedRows) throw Error("Kho sách mẫu đã hết bản.");
    }
  }
  // Mỗi ngày có sách phổ biến và nhiều sách luân phiên để thử thống kê theo tháng.
  for (let age = 364; age >= 2; age--) {
    const borrowed = shift(day, -age);
    for (let slot = 0; slot < 7; slot++) {
      const index = slot < 2 ? (age + slot * 5) % 14 : (age * 7 + slot * 23) % (books.length - 1);
      await loan(readers[(age * 9 + slot * 11) % readers.length], books[index],
        borrowed, shift(borrowed, 14), shift(borrowed, Math.min(age, 2 + slot)));
    }
  }
  for (const [i, reader] of readers.entries()) {
    const book = books[(i * 11) % (books.length - 1)];
    if (i % 3 === 0) await loan(reader, book, shift(day, -24), shift(day, -10), null);
    if (i % 2 === 0) await loan(reader, books[(i + 23) % books.length], day, shift(day, 14), null);
    if (i % 5 === 0) await request(reader, books[i + 1], "cancelled", shift(day, -3), shift(day, -2));
    if (i % 4 === 0) await request(reader, books[i + 2], "rejected", shift(day, -2), shift(day, -1), reasons[i % reasons.length]);
    if (i % 3 === 0) await request(reader, books[i + 3], "pending", day, null);
  }
  const lastBook = books[books.length - 1];
  for (const reader of readers.slice(0, 2)) await request(reader, lastBook, "pending", day, null);
  // Cho mượn hết một đầu sách để thử bộ lọc hết sách.
  const emptyBook = books[1];
  const [remaining] = await rows("SELECT available FROM books WHERE id=?", [emptyBook], con);
  for (const reader of readers.slice(0, remaining.available)) {
    await loan(reader, emptyBook, shift(day, -4), shift(day, 10), null);
  }
}
module.exports = { seedDemo };
