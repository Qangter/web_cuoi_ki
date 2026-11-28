const mysql = require("mysql2/promise");
const fs = require("node:fs");
const path = require("node:path");
const { settings, pool, rows, transaction } = require("../src/db");
const { hash } = require("../src/auth");
const { stock } = require("../src/catalog");
const { today, code, email, str } = require("../src/validate");
const { seedDemo } = require("./demo");

async function beginBatch(con, name) {
  const result = await rows("INSERT IGNORE INTO seed_batches(name) VALUES(?)", [name], con);
  return result.affectedRows === 1;
}
async function setup() {
  if (!/^[A-Za-z0-9_]{1,64}$/.test(settings.database))
    throw Error("Tên CSDL chỉ gồm chữ, số hoặc gạch dưới.");
  const { database, ...server } = settings;
  const root = await mysql.createConnection(server);
  try {
    await root.query(
      "CREATE DATABASE IF NOT EXISTS `" +
        database +
        "` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci",
    );
  } finally {
    await root.end();
  }
  const sql = fs.readFileSync(
    path.join(__dirname, "../database/schema.sql"),
    "utf8",
  );
  for (const statement of sql
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean))
    await pool.query(statement);
  await transaction(async (con) => {
    const adminCode = code(process.env.LIBRARIAN_CODE || "TT001", "mã thủ thư");
    let [admin] = await rows(
      "SELECT id,role FROM users WHERE code=?",
      [adminCode],
      con,
    );
    if (admin && admin.role !== "librarian")
      throw Error("Mã thủ thư đã thuộc một bạn đọc. Chọn mã khác trong .env.");
    if (!admin) {
      const password = process.env.LIBRARIAN_PASSWORD;
      if (!password || password.length < 10)
        throw Error(
          "Điền LIBRARIAN_PASSWORD từ 10 đến 128 ký tự vào .env rồi chạy lại.",
        );
      const r = await rows(
        "INSERT INTO users(code,name,email,role,passHash) VALUES(?,?,?,'librarian',?)",
        [
          adminCode,
          str(process.env.LIBRARIAN_NAME || "Thủ thư Mộc", "tên thủ thư", 100),
          email(process.env.LIBRARIAN_EMAIL || "thuthu@example.edu.vn"),
          await hash(password),
        ],
        con,
      );
      admin = { id: r.insertId };
    }
    if (process.env.SEED_BOOKS === "false") return;
    if (await beginBatch(con, "original-catalog-v1")) {
      const [count] = await rows("SELECT COUNT(*) n FROM books", [], con);
      if (!count.n) await originalCatalog(con, admin.id);
    }
    if (process.env.SEED_DEMO === "true" && await beginBatch(con, "demo-library-v1"))
      await seedDemo(con, admin.id);
  });
}
async function originalCatalog(con, adminId) {
  const examples = require("../database/sample-books.json");
  for (const [index, item] of examples.entries()) {
    const [bookCode, title, author, category, pubYear, qty, description] =
      item;
    await rows(
      "INSERT INTO categories(name) VALUES(?) ON DUPLICATE KEY UPDATE name=name",
      [category],
      con,
    );
    const [cat] = await rows(
      "SELECT id FROM categories WHERE name=?",
      [category],
      con,
    );
    const b = await rows(
      "INSERT INTO books(code,title,author,publisher,pubYear,categoryId,cover,description) VALUES(?,?,?,?,?,?,?,?)",
      [
        bookCode,
        title,
        author,
        "Tủ sách Mộc",
        pubYear,
        cat.id,
        "/covers/0" + (index + 1) + ".webp",
        description,
      ],
      con,
    );
    if (qty) await stock(con, b.insertId, qty, today(), adminId);
  }
}
if (require.main === module)
  setup()
    .then(() =>
      console.log("Đã khởi tạo thư viện. Chạy npm start để mở website."),
    )
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
module.exports = setup;
