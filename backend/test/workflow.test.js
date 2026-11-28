const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const mysql = require("mysql2/promise");
const salt = randomBytes(8).toString("hex");
process.env.DB_NAME = "moc_test_" + salt;
process.env.LIBRARIAN_CODE = "TEST_ADMIN";
process.env.LIBRARIAN_PASSWORD = randomBytes(20).toString("hex");
process.env.SEED_BOOKS = "true";
process.env.SEED_DEMO = "false";
const { settings, pool, rows } = require("../src/db");
const { today } = require("../src/validate");
const setup = require("../scripts/setup");
const app = require("../src/server");
let http,
  url,
  admin,
  dbCreated = false;
const { database, ...endpoint } = settings;
async function request(path, method = "GET", body, cookie) {
  const res = await fetch(url + "/api" + path, {
    method,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(method === "GET" ? {} : { "Content-Type": "application/json" }),
    },
    body: method === "GET" ? undefined : JSON.stringify(body || {}),
  });
  return {
    status: res.status,
    data: await res.json(),
    cookie: res.headers.get("set-cookie")?.split(";")[0],
  };
}
async function ok(path, method, body, cookie) {
  const r = await request(path, method, body, cookie);
  assert.ok(r.status < 300, JSON.stringify(r));
  return r;
}
async function user(suffix) {
  const b = {
    code: "SV" + suffix,
    name: "Bạn đọc " + suffix,
    email: suffix + "@example.test",
    className: "D24",
    password: "ValidReader42",
    role: "librarian",
  };
  await ok("/auth/register", "POST", b);
  const r = await ok("/auth/login", "POST", {
    login: b.code,
    password: b.password,
  });
  assert.equal(r.data.role, "reader");
  return r.cookie;
}
before(async () => {
  const db = await mysql.createConnection(endpoint);
  try {
    await db.query(
      "CREATE DATABASE `" +
        database +
        "` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci",
    );
    dbCreated = true;
  } finally {
    await db.end();
  }
  await setup();
  http = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  url = "http://127.0.0.1:" + http.address().port;
  admin = (
    await ok("/auth/login", "POST", {
      login: process.env.LIBRARIAN_CODE,
      password: process.env.LIBRARIAN_PASSWORD,
    })
  ).cookie;
});
after(async () => {
  if (http) await new Promise((resolve) => http.close(resolve));
  await pool.end();
  if (dbCreated) {
    const db = await mysql.createConnection(endpoint);
    try {
      await db.query("DROP DATABASE `" + database + "`");
    } finally {
      await db.end();
    }
  }
});
test("Tài khoản, hồ sơ, tra cứu theo lớp, phân quyền và thu hồi phiên", async () => {
  const a = await user("account"),
    b = await user("other");
  assert.equal((await request("/readers", "GET", null, a)).status, 403);
  assert.equal((await request("/me/requests")).status, 401);
  const p = {
    name: "An Nguyễn",
    email: "an@example.test",
    className: "D25CV",
    phone: "0912345678",
    address: "Hà Nội",
    id: 999,
    role: "librarian",
  };
  const { data: me } = await ok("/me", "PATCH", p, a);
  assert.equal(me.role, "reader");
  assert.equal(me.name, p.name);
  assert.notEqual((await ok("/me", "GET", null, b)).data.id, me.id);
  assert.equal(
    (await ok("/readers?q=D25CV", "GET", null, admin)).data.length,
    1,
  );
  assert.equal(
    (
      await request("/auth/register", "POST", {
        ...p,
        code: "newcode",
        password: "ValidReader42",
      })
    ).status,
    409,
  );
  assert.notEqual(
    (await rows("SELECT passHash FROM users WHERE id=?", [me.id]))[0].passHash,
    "ValidReader42",
  );
  await ok("/auth/logout", "POST", {}, a);
  assert.equal((await request("/me/loans", "GET", null, a)).status, 401);
});
test("Thể loại, đầu sách, nhập kho và bộ lọc kết hợp", async () => {
  const cat = (await ok("/categories", "POST", { name: "Chuyên khảo" }, admin))
    .data.id;
  await ok("/categories/" + cat, "PATCH", { name: "Chuyên khảo mới" }, admin);
  const b = {
    code: "QA-01",
    title: "Mùa lá",
    author: "An Nhiên",
    publisher: "Mộc",
    categoryId: cat,
    pubYear: 2024,
    cover: "/covers/02.webp",
    quantity: 0,
  };
  const id = (await ok("/books", "POST", b, admin)).data.id;
  await ok("/books/" + id, "PUT", { ...b, title: "Mùa lá xanh" }, admin);
  assert.equal(
    (await request("/categories/" + cat, "DELETE", {}, admin)).status,
    409,
  );
  assert.equal(
    (
      await request(
        "/books/" + id + "/stock",
        "POST",
        { quantity: -1, received: today() },
        admin,
      )
    ).status,
    400,
  );
  await ok(
    "/books/" + id + "/stock",
    "POST",
    { quantity: 4, received: today() },
    admin,
  );
  const { data: book } = await ok("/books/" + id, "GET", null, admin);
  assert.deepEqual(
    [book.total, book.available, book.entries[0].quantity],
    [4, 4, 4],
  );
  assert.ok(book.entries[0].staff);
  assert.ok(!("entries" in (await ok("/books/" + id)).data));
  assert.equal(
    (
      await ok(
        "/books?" +
          new URLSearchParams({
            q: "An Nhiên",
            category: String(cat),
            availability: "available",
          }),
      )
    ).data[0].title,
    "Mùa lá xanh",
  );
  assert.equal(
    (
      await ok(
        "/books?" +
          new URLSearchParams({
            q: "An Nhiên",
            category: String(cat),
            availability: "out",
          }),
      )
    ).data.length,
    0,
  );
  const empty = (await ok("/categories", "POST", { name: "Trống" }, admin)).data
    .id;
  await ok("/categories/" + empty, "DELETE", {}, admin);
});
test("Chỉ một yêu cầu chờ mỗi đầu sách, hủy đúng chủ sở hữu, từ chối có lý do", async () => {
  const a = await user("cancel"),
    other = await user("foreign");
  const send = () => request("/requests", "POST", { bookId: 1 }, a);
  const pair = await Promise.all([send(), send()]);
  assert.deepEqual(pair.map((x) => x.status).sort(), [201, 409]);
  const id = pair.find((x) => x.status === 201).data.id;
  assert.equal(
    (await request("/requests/" + id + "/cancel", "PATCH", {}, other)).status,
    409,
  );
  assert.equal((await ok("/me/requests", "GET", null, other)).data.length, 0);
  await ok("/requests/" + id + "/cancel", "PATCH", {}, a);
  const next = (await send()).data.id;
  const decide = (reason) =>
    request(
      "/requests/" + next + "/decision",
      "PATCH",
      { status: "rejected", reason },
      admin,
    );
  assert.equal((await decide("")).status, 400);
  assert.equal((await decide("Sách cần kiểm kê")).status, 200);
  const [last] = (await ok("/me/requests", "GET", null, a)).data;
  assert.equal(last.reason, "Sách cần kiểm kê");
  assert.equal(
    (await request("/requests/" + next + "/cancel", "PATCH", {}, a)).status,
    409,
  );
});
test("Hai thủ thư duyệt bản cuối, trả đồng thời, tra phiếu và thống kê tháng", async () => {
  const a = await user("race1"),
    b = await user("race2");
  const book = (
    await ok(
      "/books",
      "POST",
      {
        code: "RACE",
        title: "Bản cuối cùng",
        author: "Tác giả",
        publisher: "Mộc",
        categoryId: 1,
        pubYear: 2024,
        cover: "/covers/01.webp",
        quantity: 1,
      },
      admin,
    )
  ).data.id;
  const ids = await Promise.all(
    [a, b].map((c) =>
      ok("/requests", "POST", { bookId: book }, c).then((r) => r.data.id),
    ),
  );
  assert.equal((await ok("/books/" + book)).data.available, 1);
  const approve = (id) =>
    request(
      "/requests/" + id + "/decision",
      "PATCH",
      { status: "approved", due: today() },
      admin,
    );
  const results = await Promise.all(ids.map(approve));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const winner = results.findIndex((r) => r.status === 200);
  assert.equal((await approve(ids[winner])).status, 409);
  assert.equal((await ok("/books/" + book)).data.available, 0);
  const [loan] = (await ok("/me/loans", "GET", null, [a, b][winner])).data;
  assert.equal(
    (await ok("/me/loans", "GET", null, [b, a][winner])).data.length,
    0,
  );
  const q = new URLSearchParams({
    reader: loan.readerCode,
    book: "RACE",
    from: today(),
    to: today(),
  });
  assert.equal((await ok("/loans?" + q, "GET", null, admin)).data.length, 1);
  assert.equal(
    (await ok("/loans?state=overdue", "GET", null, admin)).data.length,
    0,
  );
  // Chuyển riêng phiếu thử về hai ngày trước để kiểm tra bộ lọc quá hạn.
  await rows(
    "UPDATE loans SET borrowed=DATE_SUB(?,INTERVAL 2 DAY),due=DATE_SUB(?,INTERVAL 1 DAY) WHERE id=?",
    [today(), today(), loan.id],
  );
  assert.equal(
    (await ok("/loans?state=overdue", "GET", null, admin)).data[0].id,
    loan.id,
  );
  const month = (
    await rows("SELECT borrowed FROM loans WHERE id=?", [loan.id])
  )[0].borrowed.slice(0, 7);
  const stat = (await ok("/stats?month=" + month, "GET", null, admin)).data;
  assert.deepEqual(
    [stat.loans, stat.readers, stat.top[0].code],
    [1, 1, "RACE"],
  );
  const out = await Promise.all(
    [1, 2].map(() =>
      request("/loans/" + loan.id + "/return", "PATCH", {}, admin),
    ),
  );
  assert.deepEqual(out.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await ok("/books/" + book)).data.available, 1);
  assert.equal(
    (await ok("/loans?state=overdue", "GET", null, admin)).data.length,
    0,
  );
});

test("Thống kê chọn đúng tháng, đếm người duy nhất và giới hạn năm đầu sách", async () => {
  const a = await user("month1");
  const b = await user("month2");
  const readers = await Promise.all(
    [a, b].map((c) => ok("/me", "GET", null, c).then((r) => r.data.id)),
  );
  // Bộ dữ liệu lịch sử ở tháng riêng để kiểm tra cả hai biên của khoảng ngày.
  const records = [
    [1, 0, "2019-12-31"],
    [1, 0, "2020-01-01"],
    [1, 1, "2020-01-31"],
    [2, 0, "2020-01-01"],
    [3, 0, "2020-01-02"],
    [4, 0, "2020-01-03"],
    [5, 0, "2020-01-04"],
    [7, 0, "2020-01-05"],
    [3, 1, "2020-02-01"],
  ];
  for (const [book, person, day] of records) {
    const r = await rows(
      "INSERT INTO requests(readerId,bookId,status,requestedAt) VALUES(?,?,'approved',?)",
      [readers[person], book, day],
    );
    await rows(
      "INSERT INTO loans(requestId,borrowed,due,returned) VALUES(?,?,?,?)",
      [r.insertId, day, day, day],
    );
  }
  const s = (await ok("/stats?month=2020-01", "GET", null, admin)).data;
  assert.equal(s.loans, 7);
  assert.equal(s.readers, 2);
  assert.equal(s.top.length, 5);
  assert.equal(s.top[0].code, "LS001");
  assert.equal(s.top[0].count, 2);
  const empty = (await ok("/stats?month=2020-03", "GET", null, admin)).data;
  assert.deepEqual(empty, { loans: 0, readers: 0, top: [] });
});

test("Phân trang API tương thích với mảng cũ và giữ nguyên bộ lọc", async () => {
  for (const path of ["/books", "/readers", "/requests", "/loans"]) {
    const list = (await ok(path, "GET", null, admin)).data;
    const page = (await ok(path + "?page=2&limit=2", "GET", null, admin)).data;
    assert.equal(page.total, list.length);
    assert.deepEqual(page.items, list.slice(2 * (page.page - 1), 2 * page.page));
    assert.equal((await request(path + "?limit=101", "GET", null, admin)).status, 400);
  }
  const empty = (await ok("/books?q=absent-test-title&page=99&limit=12")).data;
  assert.deepEqual(empty, { total: 0, page: 1, pages: 1, limit: 12, items: [] });
});

test("Nạp bộ mẫu vào CSDL sẵn có, kiểm tra kho và chạy lại sau thao tác thật", async () => {
  process.env.SEED_DEMO = "true";
  process.env.DEMO_READER_PASSWORD = "TestReader!2026";
  await setup();
  const summary = async () => (await rows(`SELECT (SELECT COUNT(*) FROM users) users,
    (SELECT COUNT(*) FROM books) books, (SELECT COUNT(*) FROM stock_entries) entries,
    (SELECT COUNT(*) FROM requests) requests, (SELECT COUNT(*) FROM loans) loans`))[0];
  const login = await ok("/auth/login", "POST", {login: "MOC-SV001", password: process.env.DEMO_READER_PASSWORD});
  const { data: history } = await ok("/me/requests", "GET", null, login.cookie);
  assert.deepEqual(new Set(history.map(r => r.status)), new Set(["pending","approved","cancelled","rejected"]));
  const { data: lastCopy } = await ok("/books?q=MOC-384");
  assert.equal(lastCopy[0].available, 1);
  const pending = (await ok("/requests?status=pending", "GET", null, admin)).data.filter(r => r.bookCode === "MOC-384");
  assert.equal(pending.length, 2);
  const approve = (id) => request("/requests/" + id + "/decision", "PATCH", {status:"approved", due:today()}, admin);
  assert.equal((await approve(pending[0].id)).status, 200);
  assert.equal((await approve(pending[1].id)).status, 409);
  const first = await summary();
  await setup();
  assert.deepEqual(await summary(), first);
  assert.equal((await ok("/books?q=MOC-384")).data[0].available, 0);
  const badStock = await rows(`SELECT b.id FROM books b WHERE b.code LIKE 'MOC-%' AND
    (b.total <> (SELECT COALESCE(SUM(e.quantity),0) FROM stock_entries e WHERE e.bookId=b.id)
     OR b.total - b.available <> (SELECT COUNT(*) FROM loans l JOIN requests r ON r.id=l.requestId
       WHERE r.bookId=b.id AND l.returned IS NULL))`);
  assert.deepEqual(badStock, []);
});
