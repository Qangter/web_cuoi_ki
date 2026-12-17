// Màn hình quản trị dành cho thủ thư: sách, thể loại, yêu cầu, lượt mượn và thống kê.
import {
  $,
  esc,
  icon,
  state,
  api,
  field,
  categoryOptions,
  options,
  table,
  btn,
  close,
  notify,
  bindForm,
  dialogForm,
  errorBox,
  available,
  requestBadge,
  loanBadge,
  formatDate,
  pager,
  today,
} from "./ui.js";
const tabs = [
  ["requests", "Duyệt yêu cầu"],
  ["loans", "Phiếu mượn"],
  ["books", "Đầu sách"],
  ["categories", "Thể loại"],
  ["readers", "Bạn đọc"],
];
const filters = {
  requests: { status: "pending" },
  loans: {},
  books: {},
  readers: {},
  stats: { month: today().slice(0, 7) },
};
// Tạo select dùng trong các form quản trị.
const select = (name, label, items, val) =>
  "<label>" +
  esc(label) +
  '<select name="' +
  name +
  '">' +
  options(items, val) +
  "</select></label>";
// Dựng khung form lọc dữ liệu cho màn hình quản trị.
function filterForm(content) {
  return (
    '<form class="filters" id="staff-filter">' +
    content +
    '<button class="btn primary" type="submit">' +
    icon("search") +
    " Tra cứu</button>" +
    errorBox +
    "</form>"
  );
}
// Dựng tiêu đề một khu vực và nút thao tác tùy chọn.
const section = (title, action = "") =>
  '<div class="section-head"><h2>' + esc(title) + "</h2>" + action + "</div>";
// Tạo liên kết đến chi tiết sách từ một dòng dữ liệu.
const rowLink = (b) =>
  '<a href="#book/' + b.id + '"><b>' + esc(b.title) + "</b></a>";
// Chọn các trường lọc tương ứng với loại dữ liệu đang quản lý.
function filterFields(name) {
  const f = filters[name];
  switch (name) {
    case "requests":
      return select(
        "status",
        "Trạng thái",
        [
          ["pending", "Chờ duyệt"],
          ["approved", "Đã duyệt"],
          ["rejected", "Từ chối"],
          ["cancelled", "Đã hủy"],
          ["", "Tất cả"],
        ],
        f.status,
      );
    case "loans":
      return (
        field(
          "reader",
          "Tên hoặc mã bạn đọc",
          f.reader,
          "search",
          'maxlength="190"',
        ) +
        field("book", "Tên hoặc mã sách", f.book, "search", 'maxlength="200"') +
        field("from", "Mượn từ ngày", f.from, "date", "") +
        field("to", "Đến ngày", f.to, "date", "") +
        select(
          "state",
          "Tình trạng",
          [
            ["", "Tất cả"],
            ["overdue", "Quá hạn"],
            ["open", "Chưa trả"],
            ["returned", "Đã trả"],
          ],
          f.state,
        )
      );
    case "books":
      return field(
        "q",
        "Tên, mã sách hoặc tác giả",
        f.q,
        "search",
        'maxlength="200"',
      );
    case "readers":
      return field(
        "q",
        "Mã sinh viên, họ tên hoặc lớp",
        f.q,
        "search",
        'maxlength="190"',
      );
    case "stats":
      return field("month", "Tháng thống kê", f.month, "month", "required");
  }
}
const pageByTab = {};
// Gọi API, dựng kết quả bảng và phân trang cho màn hình quản trị.
async function result(name, f, page = 1) {
  const query = { ...f, page, limit: 20 };
  if (name === "requests") {
    const pageData = await api("/requests", { query });
    const data = pageData.items;
    return table(
      ["Bạn đọc", "Đầu sách", "Ngày gửi", "Trạng thái", "Xử lý"],
      data.map((r) => [
        esc(r.readerName) + "<br><small>" + esc(r.readerCode) + "</small>",
        esc(r.title) + "<br><small>" + esc(r.bookCode) + "</small>",
        formatDate(r.requestedAt),
        requestBadge(r.status),
        r.status === "pending"
          ? btn("Duyệt", "approve", r.id, "primary") +
            btn("Từ chối", "reject", r.id)
          : esc(r.reason || "—"),
      ]),
      "Không có yêu cầu phù hợp.",
    ) + pager(pageData);
  }
  if (name === "loans") {
    const pageData = await api("/loans", { query });
    const data = pageData.items;
    return table(
      [
        "Phiếu",
        "Bạn đọc",
        "Đầu sách",
        "Ngày mượn",
        "Hạn trả",
        "Ngày trả",
        "Trạng thái",
        "Thao tác",
      ],
      data.map((l) => [
        "#" + l.id,
        esc(l.readerName) + "<br><small>" + esc(l.readerCode) + "</small>",
        esc(l.title),
        formatDate(l.borrowed),
        formatDate(l.due),
        formatDate(l.returned),
        loanBadge(l),
        l.returned ? "—" : btn("Nhận trả", "return", l.id),
      ]),
      "Không có phiếu mượn phù hợp.",
    ) + pager(pageData);
  }
  if (name === "books") {
    const pageData = await api("/books", { query });
    const data = pageData.items;
    return table(
      ["Mã sách", "Đầu sách", "Thể loại", "Tổng bản", "Hiện còn", "Thao tác"],
      data.map((b) => [
        esc(b.code),
        rowLink(b) + "<br><small>" + esc(b.author) + "</small>",
        esc(b.category),
        esc(b.total),
        available(b),
        btn("Sửa", "edit-book", b.id) + btn("Nhập bổ sung", "stock", b.id),
      ]),
    ) + pager(pageData);
  }
  if (name === "categories") {
    const cats = await api("/categories");
    state.cats = cats;
    return table(
      ["Thể loại", "Số đầu sách", "Thao tác"],
      cats.map((c) => [
        esc(c.name),
        esc(c.bookCount),
        btn("Sửa", "edit-cat", c.id) + btn("Xóa", "del-cat", c.id, "danger"),
      ]),
    );
  }
  if (name === "readers") {
    const pageData = await api("/readers", { query });
    const list = pageData.items;
    return table(
      ["Mã sinh viên", "Họ tên", "Lớp", "Email", "Điện thoại"],
      list.map((u) => [
        esc(u.code),
        esc(u.name),
        esc(u.className || "—"),
        esc(u.email),
        esc(u.phone || "—"),
      ]),
      "Không tìm thấy bạn đọc.",
    ) + pager(pageData);
  }
  const s = await api("/stats", { query: f });
  return (
    '<div class="metrics"><div class="panel"><span>Lượt mượn</span><b>' +
    esc(s.loans) +
    '</b></div><div class="panel"><span>Bạn đọc khác nhau đã mượn</span><b>' +
    esc(s.readers) +
    "</b></div></div><h2>Năm đầu sách được mượn nhiều nhất</h2>" +
    table(
      ["Hạng", "Mã sách", "Đầu sách", "Lượt mượn"],
      s.top.map((b, i) => [
        String(i + 1),
        esc(b.code),
        esc(b.title),
        '<span class="ranking"><meter min="0" max="' + esc(s.top[0].count) + '" value="' + esc(b.count) + '" aria-label="Lượt mượn"></meter> ' + esc(b.count) + "</span>",
      ]),
      "Chưa có lượt mượn trong tháng này.",
    )
  );
}
// Tải toàn bộ giao diện thủ thư theo tab hiện tại.
export async function staffView(page, tab, isCurrent) {
  const name =
    page === "stats"
      ? "stats"
      : tabs.some(([k]) => k === tab)
        ? tab
        : "requests";
  const title = page === "stats" ? "Thống kê theo tháng" : "Quản lý thư viện";
  const top =
    name === "books"
      ? btn("Thêm đầu sách", "new-book", "", "primary")
      : name === "categories"
        ? btn("Thêm thể loại", "new-cat", "", "primary")
        : "";
  const content = await result(name, filters[name], pageByTab[name] || 1);
  if (!isCurrent()) return;
  $("#main").innerHTML =
    '<h1 class="page-title">' +
    title +
    "</h1>" +
    (page === "manage"
      ? '<div class="tabs">' +
        tabs
          .map(
            ([k, t]) =>
              '<a href="#manage/' +
              k +
              '" class="' +
              (k === name ? "active" : "") +
              '">' +
              t +
              "</a>",
          )
          .join("") +
        "</div>"
      : "") +
    '<section class="panel">' +
    (page === "stats" ? "" : section(tabs.find((t) => t[0] === name)[1], top)) +
    (filters[name] ? filterForm(filterFields(name)) : "") +
    '<div id="staff-results">' +
    content +
    "</div></section>";
  const results = $("#staff-results");
  let serial = 0;
  async function update(filter, page, scroll = false) {
    const id = ++serial;
    const html = await result(name, filter, page);
    if (!isCurrent() || id !== serial) return;
    pageByTab[name] = page;
    filters[name] = filter;
    results.innerHTML = html;
    if (scroll) results.scrollIntoView({ block: "start" });
  }
  results.onclick = async (event) => {
    const button = event.target.closest("[data-page]");
    if (button) {
      try { await update(filters[name], Number(button.dataset.page), true); }
      catch (error) { notify(error.message); }
    }
  };
  const form = $("#staff-filter");
  if (form)
    bindForm(form, (b) => update(b, 1));
}
// Mở form thêm hoặc sửa thông tin sách.
async function bookForm(id, done) {
  const [book, cats] = await Promise.all([
    id
      ? api("/books/" + id)
      : Promise.resolve({
          pubYear: today().slice(0, 4),
          cover: "/covers/01.webp",
        }),
    api("/categories"),
  ]);
  state.cats = cats;
  if (!cats.length) {
    notify("Hãy thêm một thể loại trước khi tạo đầu sách.");
    return;
  }
  const b = book;
  const fields =
    field("code", "Mã đầu sách", b.code, "text", 'required maxlength="32"') +
    field("title", "Tên sách", b.title, "text", 'required maxlength="200"') +
    field("author", "Tác giả", b.author, "text", 'required maxlength="160"') +
    field(
      "publisher",
      "Nhà xuất bản",
      b.publisher,
      "text",
      'required maxlength="160"',
    ) +
    field(
      "pubYear",
      "Năm xuất bản",
      b.pubYear,
      "number",
      'required min="1" max="' + (Number(today().slice(0, 4)) + 1) + '"',
    ) +
    '<label>Thể loại<select name="categoryId" required>' +
    categoryOptions(b.categoryId) +
    "</select></label>" +
    field(
      "cover",
      "Ảnh bìa · chọn bìa mẫu hoặc nhập URL HTTPS",
      b.cover,
      "text",
      'required maxlength="600" list="covers"',
      true,
    ) +
    '<datalist id="covers">' +
    Array.from(
      { length: 8 },
      (_, i) =>
        '<option value="/covers/0' +
        (i + 1) +
        '.webp">Bìa mẫu ' +
        (i + 1) +
        "</option>",
    ).join("") +
    Array.from({length: 12}, (_, i) => '<option value="/covers/series/' + String(i + 1).padStart(2, "0") + '.webp">Bìa chuyên đề ' + (i + 1) + '</option>').join("") +
    "</datalist>" +
    (!id
      ? field(
          "quantity",
          "Số bản ban đầu",
          0,
          "number",
          'required min="0" max="100000"',
        )
      : "") +
    '<label class="wide">Giới thiệu sách<textarea name="description" maxlength="1800" rows="3">' +
    esc(b.description) +
    "</textarea></label>";
  dialogForm(
    id ? "Sửa đầu sách" : "Thêm đầu sách",
    fields,
    "Lưu đầu sách",
    async (data) => {
      await api("/books" + (id ? "/" + id : ""), {
        method: id ? "PUT" : "POST",
        body: data,
      });
      done("Đã lưu đầu sách.");
    },
  );
}
// Thực hiện thao tác quản trị được chọn và tải lại dữ liệu sau đó.
export async function staffAction(act, id, refresh) {
  if (state.user?.role !== "librarian") return;
  const done = (msg) => {
    close();
    notify(msg);
    refresh();
  };
  if (act === "new-book" || act === "edit-book") return bookForm(id, done);
  if (act === "new-cat" || act === "edit-cat") {
    const cat = state.cats.find((c) => String(c.id) === id);
    return dialogForm(
      id ? "Sửa thể loại" : "Thêm thể loại",
      field(
        "name",
        "Tên thể loại",
        cat?.name,
        "text",
        'required maxlength="100"',
        true,
      ),
      "Lưu thể loại",
      async (b) => {
        await api("/categories" + (id ? "/" + id : ""), {
          method: id ? "PATCH" : "POST",
          body: b,
        });
        done("Đã lưu thể loại.");
      },
    );
  }
  if (act === "del-cat")
    return dialogForm(
      "Xóa thể loại",
      '<p class="wide">Bạn muốn xóa thể loại <strong>' +
        esc(state.cats.find((c) => String(c.id) === id)?.name) +
        "</strong>?</p>",
      "Xóa thể loại",
      async () => {
        await api("/categories/" + id, { method: "DELETE" });
        done("Đã xóa thể loại.");
      },
    );
  if (act === "stock")
    return dialogForm(
      "Nhập sách bổ sung",
      field(
        "quantity",
        "Số bản nhập",
        1,
        "number",
        'required min="1" max="100000"',
      ) +
        field(
          "received",
          "Ngày nhập",
          today(),
          "date",
          'required max="' + today() + '"',
        ),
      "Ghi nhận nhập kho",
      async (b) => {
        await api("/books/" + id + "/stock", { method: "POST", body: b });
        done("Đã cập nhật kho sách.");
      },
    );
  if (act === "approve" || act === "reject") {
    const approve = act === "approve";
    return dialogForm(
      approve ? "Duyệt và lập phiếu mượn" : "Từ chối yêu cầu",
      approve
        ? field(
            "due",
            "Hạn trả",
            today(14),
            "date",
            'required min="' + today() + '"',
            true,
          )
        : '<label class="wide">Lý do từ chối<textarea name="reason" required maxlength="500" rows="3"></textarea></label>',
      approve ? "Duyệt yêu cầu" : "Gửi lý do từ chối",
      async (b) => {
        await api("/requests/" + id + "/decision", {
          method: "PATCH",
          body: { ...b, status: approve ? "approved" : "rejected" },
        });
        done(
          approve
            ? "Đã lập phiếu mượn và cập nhật kho."
            : "Đã gửi lý do từ chối.",
        );
      },
    );
  }
  if (act === "return")
    return dialogForm(
      "Ghi nhận trả sách",
      '<p class="wide">Xác nhận đã nhận lại sách của phiếu #' +
        esc(id) +
        "?</p>",
      "Xác nhận đã trả",
      async () => {
        await api("/loans/" + id + "/return", { method: "PATCH" });
        done("Đã trả sách và hoàn lại một bản vào kho.");
      },
    );
}
