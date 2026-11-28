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
  modal,
  close,
  notify,
  formHtml,
  bindForm,
  dialogForm,
  pill,
  available,
  requestBadge,
  loanBadge,
  formatDate,
  bookCover,
  pager,
  today,
} from "./ui.js";
import { staffView, staffAction } from "./staff.js";
const main = $("#main");
let catalogPage = 1;
let featureIndex = 0;
let version = 0,
  afterLogin = "",
  catalogFilters = { q: "", category: "", availability: "" };
const route = () => location.hash.slice(1) || "catalog";
const navigate = (r) => {
  if (route() === r) refresh();
  else location.hash = r;
};
function header() {
  const u = state.user,
    r = route().split("/")[0];
  const links = [
    ["catalog", "Tra cứu sách", "shelf"],
    ...(u?.role === "librarian"
      ? [
          ["manage", "Quản lý thư viện", "book"],
          ["stats", "Thống kê", "chart"],
        ]
      : [["mine", "Sách của tôi", "bookmark"]]),
  ];
  $("#nav").innerHTML = links
    .map(
      ([v, t, i]) =>
        '<a href="#' +
        v +
        '" class="' +
        (r === v || (v === "catalog" && r === "book") ? "active" : "") +
        '">' +
        (i ? icon(i) + " " : "") +
        t +
        "</a>",
    )
    .join("");
  $("#account").innerHTML = u
    ? '<a class="btn" href="#profile">' +
      icon("user") +
      " " +
      esc(u.name) +
      '</a><button class="btn" data-act="logout" aria-label="Đăng xuất" title="Đăng xuất">' +
      icon("logout") +
      "</button>"
    : '<button class="link" data-act="register">Đăng ký</button><button class="btn primary" data-act="login">' +
      icon("user") +
      " Đăng nhập</button>";
}
function login(register = false) {
  const fields = register
    ? field(
        "code",
        "Mã sinh viên",
        "",
        "text",
        'required maxlength="32" autocomplete="username"',
      ) +
      field(
        "name",
        "Họ tên",
        "",
        "text",
        'required maxlength="100" autocomplete="name"',
      ) +
      field(
        "email",
        "Email",
        "",
        "email",
        'required maxlength="190" autocomplete="email"',
      ) +
      field("className", "Lớp (tùy chọn)", "", "text", 'maxlength="40"') +
      field(
        "password",
        "Mật khẩu",
        "",
        "password",
        'required minlength="8" maxlength="128" autocomplete="new-password"',
        true,
      )
    : field(
        "login",
        "Mã tài khoản hoặc email",
        "",
        "text",
        'required autocomplete="username"',
        true,
      ) +
      field(
        "password",
        "Mật khẩu",
        "",
        "password",
        'required maxlength="128" autocomplete="current-password"',
        true,
      );
  modal(
    register ? "Đăng ký bạn đọc" : "Đăng nhập",
    formHtml(fields, register ? "Tạo tài khoản" : "Đăng nhập") +
      '<p class="auth-note">' +
      (register
        ? "Đã có tài khoản? " + btn("Đăng nhập", "login", "", "link")
        : "Chưa có tài khoản? " +
          btn("Đăng ký bạn đọc", "register", "", "link")) +
      "</p>",
  );
  bindForm($("#modal form"), async (b) => {
    if (register) await api("/auth/register", { method: "POST", body: b });
    state.user = await api("/auth/login", {
      method: "POST",
      body: { login: register ? b.code : b.login, password: b.password },
    });
    close();
    notify(register ? "Đã tạo tài khoản bạn đọc." : "Đã đăng nhập.");
    const dest =
      afterLogin || (state.user.role === "librarian" ? "manage" : route());
    afterLogin = "";
    navigate(dest);
  });
}
function gated(profilePage = false) {
  main.innerHTML =
    '<section class="panel short"><h1 class="page-title">' +
    (profilePage ? "Hồ sơ cá nhân</h1><p>Đăng nhập để xem và cập nhật thông tin liên hệ." :
      "Sách của tôi</h1><p>Đăng nhập để xem yêu cầu và phiếu mượn của bạn.") + "</p>" +
    btn("Đăng nhập", "login", "", "primary") +
    "</section>";
}
const card = (b, index) => `
  <a class="book-card" href="#book/${b.id}">
    <div class="cover-stage shade${b.id % 8}">${bookCover(b, index < 4)}</div>
    <div class="card-body"><span class="category-tag">${esc(b.category)}</span>
      <h3>${esc(b.title)}</h3><p class="author">${esc(b.author)}</p>${available(b)}</div>
  </a>`;

function drawFeature(books) {
  const host = $("#featured");
  if (!books.length) return;
  featureIndex %= books.length;
  const b = books[featureIndex];
  host.innerHTML = `<div class="hero-copy">
    <div class="eyebrow">${icon("bookmark")} Thủ thư giới thiệu</div>
    <h1>${esc(b.title)}</h1>
    <p class="feature-author">${esc(b.author)} <span>·</span> ${esc(b.category)}</p>
    <p class="feature-description">${esc(b.description)}</p>
    <a href="#book/${b.id}" class="btn light">${icon("book")} Xem chi tiết</a>
  </div>
  <div class="feature-art" aria-hidden="true"><div class="feature-sun"></div>
    <div class="feature-volume">${bookCover(b, true)}</div></div>
  ${books.length > 1 ? `<div class="feature-controls">
    <button type="button" data-step="-1" aria-label="Sách giới thiệu trước">${icon("left")}</button>
    <span>${featureIndex + 1} / ${books.length}</span>
    <button type="button" data-step="1" aria-label="Sách giới thiệu sau">${icon("right")}</button></div>` : ""}`;
  host.onclick = (event) => {
    const button = event.target.closest("[data-step]");
    if (!button) return;
    featureIndex = (featureIndex + Number(button.dataset.step) + books.length) % books.length;
    drawFeature(books);
    host.querySelector('[data-step="' + button.dataset.step + '"]').focus({ preventScroll: true });
  };
}
async function catalog(v) {
  const [featured, cats, initial] = await Promise.all([
    api("/books", { query: { page: 1, limit: 5 } }),
    api("/categories"),
    api("/books", { query: { ...catalogFilters, page: catalogPage, limit: 12 } }),
  ]);
  if (v !== version) return;
  state.cats = cats;
  main.innerHTML = `${featured.items.length ? '<section id="featured" class="hero" aria-label="Sách giới thiệu"></section>' : ''}
    <section aria-labelledby="catalog-heading"><div class="section-head">
      <h2 id="catalog-heading">Tra cứu sách</h2><span class="count" id="count" role="status"></span></div>
    <form id="search" class="filters catalog-filters"><label class="searchbox">
      <span class="sr">Tên sách, mã sách hoặc tác giả</span>${icon("search")}
      <input type="search" name="q" maxlength="200" placeholder="Tìm tên sách, mã sách hoặc tác giả…" value="${esc(catalogFilters.q)}"></label>
      <label><span class="sr">Thể loại</span><select name="category"><option value="">Tất cả thể loại</option>
      ${categoryOptions(catalogFilters.category)}</select></label>
      <label><span class="sr">Tình trạng</span><select name="availability">${options([
        ["", "Mọi tình trạng"], ["available", "Còn sách"], ["out", "Hết sách"],
      ], catalogFilters.availability)}</select></label></form>
    <div id="shelf" class="shelf"></div><div id="catalog-pages"></div></section>`;
  drawFeature(featured.items);
  const form = $("#search");
  let serial = 0, timer;
  function show(data) {
    catalogPage = data.page;
    $("#shelf").innerHTML = data.items.length ? data.items.map(card).join("") :
      '<div class="empty">Không tìm thấy đầu sách phù hợp. ' + btn("Xóa bộ lọc", "reset") + "</div>";
    $("#count").textContent = data.total + " đầu sách";
    $("#catalog-pages").innerHTML = pager(data);
  }
  async function filter(page = 1, scroll = false) {
    if (v !== version) return;
    const n = ++serial;
    catalogFilters = Object.fromEntries(new FormData(form));
    try {
      const data = await api("/books", { query: { ...catalogFilters, page, limit: 12 } });
      if (v !== version || n !== serial) return;
      show(data);
      if (scroll) $("#catalog-heading").scrollIntoView({block: "start"});
    } catch (e) {
      if (v === version && n === serial) notify(e.message);
    }
  }
  form.oninput = (e) => {
    clearTimeout(timer);
    serial++;
    if (e.target.tagName === "SELECT") filter();
    else timer = setTimeout(() => filter(), 180);
  };
  form.onsubmit = (e) => { e.preventDefault(); clearTimeout(timer); filter(); };
  $("#catalog-pages").onclick = (e) => {
    const button = e.target.closest("[data-page]");
    if (button) { clearTimeout(timer); filter(Number(button.dataset.page), true); }
  };
  show(initial);
}
async function detail(v, id) {
  const b = await api("/books/" + id);
  if (v !== version) return;
  const staff = state.user?.role === "librarian";
  main.innerHTML =
    '<a class="btn" href="#catalog">' +
    icon("shelf") +
    ' Danh mục sách</a><article class="detail"><div class="large-cover">' +
    bookCover(b, true) +
    '</div><div><span class="category-tag">' +
    esc(b.category) +
    '</span><h1 class="page-title">' +
    esc(b.title) +
    '</h1><p class="author">' +
    esc(b.author) +
    "</p>" +
    available(b) +
    '<dl class="facts">' +
    [
      ["Mã đầu sách", b.code],
      ["Nhà xuất bản", b.publisher],
      ["Năm xuất bản", b.pubYear],
      ["Tổng số bản", b.total],
      ["Có thể mượn", b.available],
    ]
      .map(([k, value]) => "<dt>" + k + "</dt><dd>" + esc(value) + "</dd>")
      .join("") +
    "</dl><p>" +
    esc(b.description) +
    '</p><div class="actions">' +
    (staff
      ? btn("Sửa đầu sách", "edit-book", b.id) +
        btn("Nhập bổ sung", "stock", b.id, "primary")
      : '<button class="btn primary" data-act="borrow" data-id="' +
        b.id +
        '" ' +
        (!b.available ? "disabled" : "") +
        ">" +
        icon("bookmark") +
        " Đăng ký mượn</button>") +
    "</div></div></article>" +
    (staff
      ? '<section class="panel"><h2>Lịch sử nhập sách</h2>' +
        table(
          ["Ngày nhập", "Số bản", "Người thực hiện"],
          b.entries.map((e) => [
            formatDate(e.received),
            esc(e.quantity),
            esc(e.staff),
          ]),
          "Chưa có lần nhập sách.",
        ) +
        "</section>"
      : "");
}
async function mine(v) {
  if (!state.user) return gated();
  if (state.user.role === "librarian") {
    navigate("manage");
    return;
  }
  const [reqs, loans] = await Promise.all([
    api("/me/requests"),
    api("/me/loans"),
  ]);
  if (v !== version) return;
  main.innerHTML =
    '<h1 class="page-title">Sách của tôi</h1><section class="panel"><h2>Yêu cầu mượn</h2>' +
    table(
      ["Đầu sách", "Ngày gửi", "Trạng thái", "Lý do từ chối", "Thao tác"],
      reqs.map((r) => [
        esc(r.title),
        formatDate(r.requestedAt),
        requestBadge(r.status),
        esc(r.reason || "—"),
        r.status === "pending" ? btn("Hủy yêu cầu", "cancel", r.id) : "—",
      ]),
      "Bạn chưa gửi yêu cầu mượn sách.",
    ) +
    '</section><section class="panel"><h2>Phiếu mượn</h2>' +
    table(
      ["Đầu sách", "Ngày mượn", "Hạn trả", "Ngày trả", "Trạng thái"],
      loans.map((l) => [
        esc(l.title),
        formatDate(l.borrowed),
        formatDate(l.due),
        formatDate(l.returned),
        loanBadge(l),
      ]),
      "Bạn chưa có phiếu mượn.",
    ) +
    "</section>";
}
function profile() {
  const u = state.user;
  if (!u) return gated(true);
  main.innerHTML =
    '<h1 class="page-title">Hồ sơ cá nhân</h1><section class="panel short"><h2>' +
    esc(u.code) +
    "</h2><p>" +
    pill(u.role === "librarian" ? "Thủ thư" : "Bạn đọc") +
    "</p>" +
    formHtml(
      field("name", "Họ tên", u.name, "text", 'required maxlength="100"') +
        field("email", "Email", u.email, "email", 'required maxlength="190"') +
        field("className", "Lớp", u.className, "text", 'maxlength="40"') +
        field("phone", "Điện thoại", u.phone, "tel", 'maxlength="25"') +
        field("address", "Địa chỉ", u.address, "text", 'maxlength="220"', true),
      "Lưu hồ sơ",
    ) +
    "</section>";
  bindForm($("main form"), async (b) => {
    state.user = await api("/me", { method: "PATCH", body: b });
    header();
    notify("Đã cập nhật hồ sơ.");
  });
}
export async function refresh() {
  const v = ++version;
  const [page, id] = route().split("/");
  header();
  try {
    if (page === "catalog" || page === "main") await catalog(v);
    else if (page === "book" && /^\d+$/.test(id)) await detail(v, id);
    else if (page === "mine") await mine(v);
    else if (page === "profile") profile();
    else if (
      (page === "manage" || page === "stats") &&
      state.user?.role === "librarian"
    )
      await staffView(page, id, () => v === version);
    else
      main.innerHTML =
        '<section class="panel"><h1 class="page-title">Trang không khả dụng</h1><p>Kiểm tra đường dẫn hoặc quyền tài khoản.</p><a href="#catalog" class="btn">Về danh mục sách</a></section>';
  } catch (e) {
    if (v === version) {
      main.innerHTML =
        '<section class="panel"><h2>Chưa tải được dữ liệu</h2><p class="error">' +
        esc(e.message) +
        "</p>" +
        btn("Thử lại", "refresh") +
        "</section>";
      if (e.status === 401) {
        state.user = null;
        header();
      }
    }
  }
}
async function action(act, id) {
  if (act === "close") return close();
  if (act === "refresh") return refresh();
  if (act === "login" || act === "register") return login(act === "register");
  if (act === "logout") {
    await api("/auth/logout", { method: "POST" });
    state.user = null;
    afterLogin = "";
    navigate("catalog");
    notify("Đã đăng xuất.");
    return;
  }
  if (act === "reset") {
    catalogPage = 1;
    catalogFilters = { q: "", category: "", availability: "" };
    return refresh();
  }
  if (act === "borrow") {
    if (!state.user) {
      afterLogin = route();
      return login();
    }
    return dialogForm(
      "Đăng ký mượn sách",
      '<p class="wide">Gửi yêu cầu mượn <strong>' +
        esc($(".detail h1").textContent) +
        "</strong> cho thủ thư xét duyệt?</p>",
      "Gửi yêu cầu",
      async () => {
        await api("/requests", { method: "POST", body: { bookId: id } });
        close();
        notify("Đã gửi yêu cầu mượn sách.");
        navigate("mine");
      },
    );
  }
  if (act === "cancel")
    return dialogForm(
      "Hủy yêu cầu mượn",
      '<p class="wide">Bạn muốn hủy yêu cầu đang chờ duyệt này?</p>',
      "Xác nhận hủy",
      async () => {
        await api("/requests/" + id + "/cancel", { method: "PATCH" });
        close();
        notify("Đã hủy yêu cầu.");
        refresh();
      },
    );
  await staffAction(act, id, refresh);
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  try {
    await action(b.dataset.act, b.dataset.id);
  } catch (err) {
    notify(err.message);
  }
});
window.addEventListener("hashchange", () => {
  afterLogin = "";
  if ($("#modal").open) close();
  refresh();
  window.scrollTo(0, 0);
});
document.addEventListener(
  "error",
  (e) => {
    if (e.target.tagName === "IMG" && !e.target.src.endsWith("/covers/01.webp"))
      e.target.src = "/covers/01.webp";
  },
  true,
);
async function start() {
  try {
    state.user = await api("/me");
  } catch (e) {
    notify(e.message);
  }
  refresh();
}
start();
