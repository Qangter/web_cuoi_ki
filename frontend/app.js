// Cách đọc: bắt đầu từ start() ở cuối tệp → refresh() chọn màn hình → hàm của màn hình đó.
// Ví dụ khi mượn sách: detail() hiện nút → action() xử lý nút → mine() hiện yêu cầu đã gửi.
// Các hàm nhập từ ui.js giúp tìm phần tử HTML, gọi máy chủ và tạo giao diện.
// Frontend chính của bạn đọc: điều hướng, danh mục, chi tiết, tài khoản và yêu cầu mượn.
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
// Đây là vùng nội dung được thay khi chuyển trang. $ tìm phần tử có id là main.
const main = $("#main");
let catalogPage = 1;
let featureIndex = 0;
let version = 0,
  afterLogin = "",
  catalogFilters = { q: "", category: "", availability: "" };
// Ví dụ URL có #book/12 thì bỏ dấu # để lấy "book/12". Không có hash thì mở danh mục.
// Đọc route hiện tại từ phần hash của URL.
const route = () => location.hash.slice(1) || "catalog";
// Nếu đổi hash, trình duyệt sẽ báo sự kiện hashchange ở cuối tệp. Nếu hash vẫn như cũ thì tự gọi refresh().
// Chuyển sang màn hình/route mới bằng cách thay đổi hash.
const navigate = (r) => {
  if (route() === r) refresh();
  else location.hash = r;
};
// Dựng thanh menu và khu vực tài khoản. u là người dùng hiện tại; khi chưa đăng nhập thì u là null.
// Dựng phần header theo trạng thái đăng nhập hiện tại.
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
// Dùng chung một hộp thoại: register là true thì tạo tài khoản, false thì đăng nhập.
// Dựng màn hình đăng nhập hoặc đăng ký.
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
  // Đoạn này chỉ chạy khi gửi form. b chứa các giá trị vừa nhập; await đợi máy chủ trả lời trước khi làm tiếp.
  // Nếu đang đăng ký, tạo tài khoản trước rồi dùng chính mã và mật khẩu đó để đăng nhập.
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
// Khách vẫn mở được đường dẫn trang cá nhân, nhưng chỉ thấy lời mời đăng nhập thay cho dữ liệu.
// Kiểm tra quyền truy cập các màn hình cần đăng nhập.
function gated(profilePage = false) {
  main.innerHTML =
    '<section class="panel short"><h1 class="page-title">' +
    (profilePage ? "Hồ sơ cá nhân</h1><p>Đăng nhập để xem và cập nhật thông tin liên hệ." :
      "Sách của tôi</h1><p>Đăng nhập để xem yêu cầu và phiếu mượn của bạn.") + "</p>" +
    btn("Đăng nhập", "login", "", "primary") +
    "</section>";
}
// b là dữ liệu của một cuốn sách. Hàm trả về HTML của một thẻ; bấm thẻ sẽ mở #book/<id>.
const card = (b, index) => `
  <a class="book-card" href="#book/${b.id}">
    <div class="cover-stage shade${b.id % 8}">${bookCover(b, index < 4)}</div>
    <div class="card-body"><span class="category-tag">${esc(b.category)}</span>
      <h3>${esc(b.title)}</h3><p class="author">${esc(b.author)}</p>${available(b)}</div>
  </a>`;

// Banner chỉ hiển thị một cuốn trong danh sách đã tải. Bấm mũi tên đổi vị trí rồi vẽ lại, không gọi API.
// Hiển thị khu vực sách nổi bật trên trang danh mục.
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
// Trang tra cứu: tải cùng lúc sách cho banner, danh sách thể loại và tối đa 12 sách cho kệ hiện tại.
// Tải danh sách sách, thể loại và bộ lọc tìm kiếm.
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
    <form id="search" class="filters catalog-filters">
    
      <label class="searchbox">
        <span class="sr">Tên sách, mã sách hoặc tác giả</span>${icon("search")}
        <input type="search" name="q" maxlength="200" placeholder="Tìm tên sách, mã sách hoặc tác giả…" value="${esc(catalogFilters.q)}">
      </label>
        
      <label>
        <span class="sr">Thể loại</span>
        <select name="category"><option value="">Tất cả thể loại</option>
          ${categoryOptions(catalogFilters.category)}
        </select>
      </label>

      <label>
        <span class="sr">Tình trạng</span>
        <select name="availability">${options([
        ["", "Mọi tình trạng"], ["available", "Còn sách"], ["out", "Hết sách"],
      ], catalogFilters.availability)}
        </select>
      </label>
    </form>

    <div id="shelf" class="shelf"></div><div id="catalog-pages"></div></section>`;
  drawFeature(featured.items);
  const form = $("#search");
  let serial = 0, timer;
  // Chỉ cập nhật kệ sách, số kết quả và nút chuyển trang; không tạo lại ô tìm kiếm đang gõ.
  function show(data) {
    catalogPage = data.page;
    $("#shelf").innerHTML = data.items.length ? data.items.map(card).join("") :
      '<div class="empty">Không tìm thấy đầu sách phù hợp. ' + btn("Xóa bộ lọc", "reset") + "</div>";
    $("#count").textContent = data.total + " đầu sách";
    $("#catalog-pages").innerHTML = pager(data);
  }
  async function filter(page = 1, scroll = false) {
    if (v !== version) return;
    // Đánh số lần lọc: nếu kết quả cũ về sau kết quả mới, so sánh n với serial để bỏ qua nó.
    const n = ++serial;
    // Đọc form thành đối tượng, ví dụ { q: "Java", category: "", availability: "" }, để gửi lên máy chủ.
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
  // Gõ chữ thì chờ ngừng gõ 180 ms mới tìm, tránh gửi một yêu cầu cho từng phím. Chọn bộ lọc thì tìm ngay.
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
// Ví dụ #book/12: lấy sách có id 12. Bạn đọc thấy nút mượn; thủ thư thấy nút sửa và nhập thêm bản.
// Tải và hiển thị chi tiết một cuốn sách.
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
// “Sách của tôi” có hai bảng khác nhau: yêu cầu đã gửi để xét duyệt và phiếu ghi nhận việc mượn.
// Hiển thị yêu cầu mượn và lịch sử mượn của bạn đọc.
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
// Điền hồ sơ bằng dữ liệu người dùng đang có. Khi bấm Lưu mới gửi thay đổi rồi cập nhật tên trên menu.
// Dựng form xem và cập nhật hồ sơ cá nhân.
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
// Chọn màn hình cần vẽ. Ví dụ "book/12" được tách thành page = "book" và id = "12".
// Mỗi lần vẽ có một số version mới. Nếu đã chuyển trang trong lúc chờ API, v !== version và dữ liệu cũ bị bỏ qua.
// Tải lại thông tin user và render màn hình theo URL hiện tại.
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
// act cho biết cần làm gì; id cho biết làm với mục nào. Ví dụ: "borrow", "12" là đăng ký mượn sách số 12.
// Xử lý các thao tác chung từ nút có data-action.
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
      // Nhớ trang sách để quay lại sau đăng nhập. Chưa gửi yêu cầu mượn ở bước này.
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
        // Chỉ gửi khi người dùng xác nhận. Đây là yêu cầu chờ thủ thư duyệt, chưa phải phiếu mượn.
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
// Nghe click ở một chỗ, kể cả với nút vừa được tạo. closest tìm nút có data-act dù người dùng bấm vào icon bên trong.
// Event delegation: bắt click các nút động trong toàn bộ trang.
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  try {
    await action(b.dataset.act, b.dataset.id);
  } catch (err) {
    notify(err.message);
  }
});
// Khi phần sau dấu # đổi, đóng hộp thoại cũ rồi vẽ màn hình mới mà không tải lại toàn bộ trang web.
// Render lại khi người dùng chuyển route bằng hash.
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
// Điểm bắt đầu: hỏi máy chủ ai đang đăng nhập, sau đó hiển thị trang ứng với URL hiện tại.
// Điểm bắt đầu frontend khi trang được tải.
async function start() {
  try {
    state.user = await api("/me");
  } catch (e) {
    notify(e.message);
  }
  refresh();
}
start();
