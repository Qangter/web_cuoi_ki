// Các hàm tiện ích dùng chung cho truy vấn DOM, gọi API và dựng giao diện.
// Lấy phần tử đầu tiên khớp với CSS selector.
export const $ = (s, root = document) => root.querySelector(s);
// Escape dữ liệu trước khi chèn vào HTML để tránh XSS.
export const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (s) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        s
      ],
  );
const symbols = {
  left: "m14 6-6 6 6 6",
  right: "m10 6 6 6-6 6",
  chart: "M4 20h17 M7 16v-5 M12 16V6 M17 16V9",
  book: "M3 5q5-1 9 2 4-3 9-2v14q-5-1-9 2-4-3-9-2z M12 7v14",
  shelf: "M3 4h3v15H3z M9 4h3v15H9z M15 6l3-1 4 13-3 1z",
  search: "M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0",
  user: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21v-2a8 8 0 0 1 16 0v2",
  bookmark: "M6 3h12v18l-6-4-6 4z",
  tick: "M4 12l5 5L20 6",
  close: "M5 5l14 14 M19 5L5 19",
  plus: "M12 4v16 M4 12h16",
  leaf: "M4 19C1 8 9 3 21 3c0 11-5 17-15 15 M3 21 15 9",
  logout: "M9 4H4v16h5 M10 12h11 M17 8l4 4-4 4",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 6v6l4 3",
};
// Trả về HTML/icon tương ứng với tên biểu tượng.
export const icon = (k) =>
  '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="' +
  symbols[k] +
  '"/></svg>';
// Lấy ngày hiện tại, có thể cộng/trừ số ngày offset.
export const today = (offset = 0) =>
  new Date(Date.now() + (offset * 24 + 7) * 3600000).toISOString().slice(0, 10);


export const formatDate = (s) =>
  s ? String(s).slice(0, 10).split("-").reverse().join("/") : "—";


// State dùng chung của frontend: user hiện tại và danh sách thể loại.
export const state = { user: null, cats: [] };


// Gửi HTTP request đến backend, tự tạo query/body và chuẩn hóa lỗi response.
export async function api(path, { method = "GET", body, query } = {}) {
  const params = new URLSearchParams();
  for (const [key, val] of Object.entries(query || {}))
    if (val != null && val !== "") params.set(key, val);
  const res = await fetch("/api" + path + (params.size ? "?" + params : ""), {
    method,
    headers: method === "GET" ? {} : { "Content-Type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify(body || {}),
    cache: "no-store",
  });
  let data;
  try {
    data = await res.json();
  } catch {
    throw Error("Không đọc được phản hồi từ máy chủ.");
  }
  if (!res.ok) {
    const e = Error(data.message || "Thao tác chưa thành công.");
    e.status = res.status;
    throw e;
  }
  return data;
}


// Tạo HTML cho một input/form field.
export function field(
  name,
  label,
  value = "",
  type = "text",
  attrs = "required",
  wide = false,
) {
  return (
    '<label class="' +
    (wide ? "wide" : "") +
    '">' +
    esc(label) +
    '<input name="' +
    name +
    '" type="' +
    type +
    '" value="' +
    esc(value) +
    '" ' +
    attrs +
    "></label>"
  );
}


// Tạo các option cho thẻ select.
export const options = (items, chosen) =>
  items
    .map(
      ([value, label]) =>
        '<option value="' +
        esc(value) +
        '" ' +
        (String(value) === String(chosen) ? "selected" : "") +
        ">" +
        esc(label) +
        "</option>",
    )
    .join("");

export const categoryOptions = (chosen) =>
  options(
    state.cats.map((c) => [c.id, c.name]),
    chosen,
  );

// Dựng bảng HTML từ danh sách tiêu đề và các dòng dữ liệu.
export const table = (heads, rows, empty = "Chưa có dữ liệu.") =>
  rows.length
    ? '<div class="table-wrap"><table><thead><tr>' +
      heads.map((h) => '<th scope="col">' + esc(h) + "</th>").join("") +
      "</tr></thead><tbody>" +
      rows
        .map(
          (r) => "<tr>" + r.map((c) => "<td>" + c + "</td>").join("") + "</tr>",
        )
        .join("") +
      "</tbody></table></div>"
    : '<p class="empty">' + esc(empty) + "</p>";

// Tạo nút có data-action để app.js xử lý bằng event delegation.
export const btn = (label, act, id = "", style = "") =>
  '<button class="btn ' +
  style +
  '" type="button" data-act="' +
  act +
  '" data-id="' +
  esc(id) +
  '">' +
  esc(label) +
  "</button>";

// Mở modal và đưa nội dung HTML vào hộp thoại.
export function modal(title, body) {
  $("#dialog-content").innerHTML =
    '<div class="modal-head"><h2 id="modal-title">' +
    esc(title) +
    '</h2><button class="close" data-act="close" type="button" aria-label="Đóng">' +
    icon("close") +
    "</button></div>" +
    body;
  const d = $("#modal");
  d.setAttribute("aria-labelledby", "modal-title");
  if (!d.open) d.showModal();
}

// Đóng modal hiện tại.
export const close = () => $("#modal").close();

let timer;
// Hiển thị thông báo ngắn cho người dùng.
export function notify(s) {
  $("#notice").textContent = s;
  clearTimeout(timer);
  timer = setTimeout(() => ($("#notice").textContent = ""), 4000);
}


export const errorBox = '<div class="error wide" role="alert"></div>';


// Dựng HTML form từ mô tả field và tên action.
export function formHtml(fields, action) {
  return (
    '<form class="form-grid">' +
    fields +
    errorBox +
    '<div class="actions"><button class="btn primary" type="submit">' +
    esc(action) +
    "</button></div></form>"
  );
}


// Gắn submit handler cho form và chuyển dữ liệu form thành object.
export function bindForm(form, fn) {
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const b = ev.submitter || form.querySelector('[type="submit"]');
    if (b?.disabled) 
      return;
    if (b) 
      b.disabled = true;
    const error = form.querySelector(".error");
    if (error) error.textContent = "";
    try {
      await fn(Object.fromEntries(new FormData(form)), form);
    } catch (e) {
      if (error) error.textContent = e.message;
      else notify(e.message);
    } finally {
      if (b) b.disabled = false;
    }
  };
}


// Mở modal chứa form rồi kết nối form với callback xử lý.
export function dialogForm(title, fields, action, fn) {
  modal(title, formHtml(fields, action));
  bindForm($("#modal form"), fn);
}


export const pill = (s, cl = "") =>
  '<span class="status ' + cl + '">' + esc(s) + "</span>";


export const available = (b) =>
  b.available
    ? '<span class="status">' +
      icon("tick") +
      "Còn " +
      b.available +
      " bản</span>"
    : pill("Hết sách", "off");


export const requestBadge = (s) =>
  ({
    pending: pill("Chờ duyệt", "warn"),
    approved: pill("Đã duyệt"),
    rejected: pill("Từ chối", "off"),
    cancelled: pill("Đã hủy", "neutral"),
  })[s];


export function loanBadge(l) {
  return l.returned
    ? pill("Đã trả", "neutral")
    : l.due < today()
      ? pill("Quá hạn", "off")
      : pill("Đang mượn");
}


export function bookCover(book, eager = false) {
  const img = '<img alt="" loading="' + (eager ? "eager" : "lazy") + '" src="' + esc(book.cover) + '">';
  if (!book.cover.startsWith("/covers/series/")) return img;
  return '<span class="series-cover">' + img + '<span class="cover-type"><strong>' +
    esc(book.title) + '</strong><small>' + esc(book.author) + '</small></span></span>';
}


export function pager(data) {
  if (data.pages < 2) return "";
  const buttons = (label, target, disabled, glyph) => '<button class="btn" type="button" data-page="' + target +
    '" aria-label="' + label + '"' + (disabled ? " disabled" : "") + '>' + icon(glyph) + '</button>';
  const start = (data.page - 1) * data.limit + 1;
  return '<div class="pager"><span>' + start + '–' + Math.min(data.total, start + data.limit - 1) +
    ' trong ' + data.total + '</span><div>' +
    buttons("Trang trước", data.page - 1, data.page === 1, "left") +
    '<b>Trang ' + data.page + ' / ' + data.pages + '</b>' +
    buttons("Trang sau", data.page + 1, data.page === data.pages, "right") + '</div></div>';
}
