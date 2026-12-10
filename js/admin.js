(() => {
  const $ = s => document.querySelector(s), toast = $("#admin-toast");
  const api = String((window.CASE_CONFIG || {}).apiUrl || "").replace(/\/$/, "");
  let token = sessionStorage.getItem("case001_admin_token") || "", activeRoom = "";
  let rooms = JSON.parse(localStorage.getItem("case001_admin_rooms") || "[]"), poller = null;
  function notify(text) { toast.textContent = text; toast.classList.add("show"); clearTimeout(notify.timer); notify.timer = setTimeout(() => toast.classList.remove("show"), 3300); }
  function node(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
  async function call(path, options = {}, admin = true) {
    if (!api || api.includes("YOUR-WORKER")) throw new Error("آدرس سرور هنوز تنظیم نشده است.");
    const headers = { "content-type": "application/json", ...(options.headers || {}) };
    if (admin && token) headers.authorization = "Bearer " + token;
    const response = await fetch(api + path, { ...options, headers });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "درخواست انجام نشد.");
    return data;
  }
  function showDashboard(show) { $("#admin-login").hidden = show; $("#admin-dashboard").hidden = !show; }
  function renderRooms() {
    const select = $("#room-select"), previous = activeRoom;
    select.replaceChildren(node("option", "", "انتخاب اتاق"));
    rooms.forEach(room => { const option = node("option", "", room.title + " — " + room.roomCode); option.value = room.roomCode; select.append(option); });
    select.value = previous;
  }
  function renderList(selector, items, empty, make) {
    const list = $(selector); list.replaceChildren(); if (!items.length) list.append(node("p", "empty-state", empty));
    items.forEach(item => list.append(make(item)));
  }
  function render(state) {
    $("#selected-room").hidden = false;
    $("#selected-room").replaceChildren(node("strong", "", state.roomCode), node("span", "", state.title + " · " + state.status));
    renderList("#admin-suspect-list", state.suspects || [], "هنوز مظنونی ثبت نشده است.", item => {
      const row = node("div", "admin-list-item"); row.append(node("b", "", item.name));
      if (item.description) row.append(node("p", "", item.description)); return row;
    });
    renderList("#admin-clue-list", state.allClues || [], "هنوز سرنخی ثبت نشده است.", item => {
      const row = node("div", "admin-list-item"); row.append(node("b", "", item.title), node("p", "", item.text));
      const button = node("button", "", item.released ? "منتشر شده" : "انتشار سرنخ");
      button.disabled = item.released;
      button.addEventListener("click", () => action("/clues/" + item.id + "/release", {}));
      row.append(button); return row;
    });
    renderList("#admin-announcement-list", state.announcements || [], "هنوز اطلاعیه‌ای منتشر نشده است.", item => node("div", "admin-list-item", item.text));
    renderList("#admin-player-list", state.players || [], "هنوز بازیکنی وارد اتاق نشده است.", item => node("div", "admin-list-item", item.nickname));
  }
  async function refresh() {
    if (!activeRoom) return;
    try {
      const state = await call("/api/rooms/" + encodeURIComponent(activeRoom) + "/state", {}, false);
      // مدیر همه سرنخ‌ها را می‌بیند؛ مسیر مدیریت جداگانه، سرنخ‌های منتشرنشده را نیز برمی‌گرداند.
      const privateState = await call("/api/rooms/" + encodeURIComponent(activeRoom) + "/admin-state", { method: "POST", body: "{}" });
      render({ ...state, allClues: privateState.allClues || state.clues || [] });
    } catch (error) { notify(error.message); }
  }
  async function action(path, body) {
    if (!activeRoom) return notify("ابتدا یک اتاق انتخاب کنید.");
    try { await call("/api/rooms/" + encodeURIComponent(activeRoom) + path, { method: "POST", body: JSON.stringify(body) }); await refresh(); }
    catch (error) { notify(error.message); }
  }
  $("#admin-login-form").addEventListener("submit", async event => {
    event.preventDefault(); const button = event.currentTarget.querySelector("button"); button.disabled = true;
    try {
      const result = await call("/api/admin/login", { method: "POST", body: JSON.stringify({ password: $("#admin-password").value }) }, false);
      token = result.token; sessionStorage.setItem("case001_admin_token", token); showDashboard(true); renderRooms(); notify("ورود مدیر موفق بود.");
    } catch (error) { notify(error.message); }
    finally { button.disabled = false; }
  });
  $("#create-room-form").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const room = await call("/api/admin/rooms", { method: "POST", body: JSON.stringify({ title: $("#new-room-title").value.trim(), story: $("#new-room-story").value.trim() }) });
      rooms = [room, ...rooms.filter(item => item.roomCode !== room.roomCode)];
      localStorage.setItem("case001_admin_rooms", JSON.stringify(rooms)); activeRoom = room.roomCode;
      renderRooms(); $("#room-select").value = activeRoom;
      $("#created-room").hidden = false; $("#created-room").replaceChildren(node("span", "", "کد ورود بازیکنان"), node("strong", "", room.roomCode));
      await refresh(); clearInterval(poller); poller = setInterval(refresh, 3000); notify("اتاق ساخته شد.");
    } catch (error) { notify(error.message); }
  });
  $("#room-select").addEventListener("change", event => {
    activeRoom = event.target.value; clearInterval(poller);
    if (activeRoom) { refresh(); poller = setInterval(refresh, 3000); }
  });
  $("#suspect-form").addEventListener("submit", async event => {
    event.preventDefault(); await action("/suspects", { name: $("#suspect-name").value.trim(), description: $("#suspect-description").value.trim() }); event.currentTarget.reset();
  });
  $("#clue-form").addEventListener("submit", async event => {
    event.preventDefault(); await action("/clues", { title: $("#clue-title").value.trim(), text: $("#clue-body").value.trim() }); event.currentTarget.reset();
  });
  $("#announcement-form").addEventListener("submit", async event => {
    event.preventDefault(); await action("/announcements", { text: $("#announcement-body").value.trim() }); event.currentTarget.reset();
  });
  document.querySelectorAll("[data-phase]").forEach(button => button.addEventListener("click", () => action("/phase", { status: button.dataset.phase })));
  $("#admin-logout").addEventListener("click", () => {
    clearInterval(poller); token = ""; activeRoom = ""; sessionStorage.removeItem("case001_admin_token"); showDashboard(false); notify("از پنل خارج شدید.");
  });
  if (token) { showDashboard(true); renderRooms(); }
})();