// Lớp truy cập MySQL dùng Promise để các route có thể sử dụng async/await.
const mysql = require("mysql2/promise");
const { integer } = require("./validate");
const settings = {
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "thu_vien_moc",
  charset: "utf8mb4",
  dateStrings: true,
};
// Connection pool giúp tái sử dụng tối đa 10 kết nối database.
const pool = mysql.createPool({ ...settings, connectionLimit: 10 });
// Chạy một câu SQL với các tham số tách biệt để tránh nối chuỗi SQL trực tiếp.
async function rows(sql, values = [], conn = pool) {
  return (await conn.execute(sql, values))[0];
}
// Thực hiện nhiều thao tác trong một transaction; lỗi sẽ rollback toàn bộ.
async function transaction(fn) {
  const con = await pool.getConnection();
  try {
    await con.beginTransaction();
    const result = await fn(con);
    await con.commit();
    return result;
  } catch (error) {
    await con.rollback();
    throw error;
  } finally {
    con.release();
  }
}
// Lấy danh sách có sắp xếp và phân trang theo query từ URL.
async function listRows(sql, args, order, query) {
  if (query.page === undefined && query.limit === undefined)
    return rows(sql + " ORDER BY " + order, args);
  const requested = integer(query.page ?? 1, "Trang", 1);
  const limit = integer(query.limit ?? 20, "Số mục mỗi trang", 1, 100);
  return transaction(async (con) => {
    const [{ total }] = await rows("SELECT COUNT(*) total FROM (" + sql + ") records", args, con);
    const pages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(requested, pages);
    const offset = (page - 1) * limit;
    const items = await rows(sql + " ORDER BY " + order + " LIMIT " + limit + " OFFSET " + offset, args, con);
    return { items, total, page, pages, limit };
  });
}
module.exports = { pool, settings, rows, transaction, listRows };
