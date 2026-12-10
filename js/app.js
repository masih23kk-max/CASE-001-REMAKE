(() => {
  const $ = (s) => document.querySelector(s);
  const form = $("#join-form"), note = $("#connection-note"), toast = $("#toast");
  const story = $("#story-panel"), howTo = $("#how-to-play"), gamePanel = $("#game-panel");
  const landing = [$(".intro"), $(".entry-card"), story, $(".feature-grid")];
  const config = window.CASE_CONFIG || {};
  const api = String(config.apiUrl || "").replace(/\/$/, "");
  let roomCode = "", playerId = localStorage.getItem("case001_player_id") || crypto.randomUUID();
  let poller = null, selectedSuspect = null;
  localStorage.setItem("case001_player_id", playerId);

  function message(text) {
    toast.textContent = text; toast.classList.add("show");
    clearTimeout(message.timer); message.timer = setTimeout(() => toast.classList.remove("show"), 3200);
  }
  function el(tag, cls, text) {
    const n = document.createElement(tag); if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text; return n;
  }
  async function call(path, options = {}) {
    if (!api || api.includes("YOUR-WORKER")) throw new Error("آدرس سرور هنوز تنظیم نشده است.");
    const response = await fetch(api + path, {
      ...options, headers: { "content-type": "application/json", ...(options.headers || {}) }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "ارتباط با سرور انجام نشد.");
    return data;
  }
  function showGame(show) {
    landing.forEach(n => { if (n) n.hidden = show; });
    gamePanel.hidden = !show;
  }
  function renderList(selector, items, emptyText, makeItem) {
    const list = $(selector); list.replaceChildren();
    if (!items.length) list.append(el("p", "empty-state", emptyText));
    items.forEach(item => list.append(makeItem(item)));
  }
  function render(state) {
    $("#game-title").textContent = state.title;
    $("#game-story").textContent = state.story || "";
    const phases = { waiting: "در انتظار شروع", investigation: "مرحله تحقیق", voting: "رأی‌گیری فعال", finished: "پرونده پایان‌یافته" };
    $("#game-phase").textContent = phases[state.status] || state.status;
    $("#player-count").textContent = (state.players || []).length + " نفر";
    renderList("#player-list", state.players || [], "هنوز بازیکنی وارد نشده است.", p => {
      const row = el("div", "player-chip"); row.append(el("span", "", p.nickname), el("small", "", p.id === playerId ? "شما" : "بازیکن")); return row;
    });
    $("#clue-count").textContent = (state.clues || []).length + " سرنخ";
    renderList("#clue-list", state.clues || [], "سرنخ‌ها با تصمیم مدیر منتشر می‌شوند.", clue => {
      const card = el("article", "clue-item"); card.append(el("b", "", clue.title), el("p", "", clue.text)); return card;
    });
    renderList("#announcement-list", state.announcements || [], "هنوز اطلاعیه‌ای ثبت نشده است.", item => {
      const card = el("article", "feed-item"); card.append(el("div", "", item.text), el("time", "", new Date(item.createdAt).toLocaleString("fa-IR"))); return card;
    });
    const suspects = $("#suspect-list"); suspects.replaceChildren(); selectedSuspect = null;
    (state.suspects || []).forEach(suspect => {
      const label = el("label", "suspect-option"), radio = document.createElement("input");
      radio.type = "radio"; radio.name = "case-suspect"; radio.value = suspect.id;
      radio.disabled = state.status !== "voting";
      radio.addEventListener("change", () => { selectedSuspect = suspect.id; $("#submit-vote").disabled = false; });
      const info = el("span"); info.append(el("b", "", suspect.name));
      if (suspect.description) info.append(el("small", "", suspect.description));
      label.append(radio, info); suspects.append(label);
    });
    $("#submit-vote").disabled = state.status !== "voting" || !state.suspects?.length;
    $("#vote-note").textContent = state.status === "voting" ? "یک مظنون را انتخاب و رأی خود را ثبت کنید." :
      state.status === "finished" ? "این پرونده به پایان رسیده است." : "رأی‌گیری هنوز فعال نشده است.";
  }
  async function refresh() {
    try { render(await call("/api/rooms/" + encodeURIComponent(roomCode) + "/state")); }
    catch (error) { message(error.message); }
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const nickname = $("#nickname").value.trim();
    roomCode = $("#room-code").value.trim().toUpperCase();
    if (nickname.length < 2) return message("نام بازیکن باید حداقل دو حرف داشته باشد.");
    if (!/^[A-Z0-9]{5,14}$/.test(roomCode)) return message("کد اتاق معتبر نیست.");
    const button = form.querySelector("button"); button.disabled = true;
    try {
      await call("/api/rooms/" + encodeURIComponent(roomCode) + "/join", { method: "POST", body: JSON.stringify({ nickname, playerId }) });
      sessionStorage.setItem("case001_room_code", roomCode);
      sessionStorage.setItem("case001_nickname", nickname);
      await refresh(); showGame(true);
      clearInterval(poller); poller = setInterval(refresh, 2500);
    } catch (error) { message(error.message); }
    finally { button.disabled = false; }
  });
  $("#submit-vote").addEventListener("click", async () => {
    if (!selectedSuspect) return;
    try {
      await call("/api/rooms/" + encodeURIComponent(roomCode) + "/vote", { method: "POST", body: JSON.stringify({ playerId, suspectId: selectedSuspect }) });
      $("#vote-note").textContent = "رأی شما ثبت شد."; message("رأی شما ثبت شد.");
    } catch (error) { message(error.message); }
  });
  $("#leave-room").addEventListener("click", () => {
    clearInterval(poller); poller = null; sessionStorage.removeItem("case001_room_code");
    showGame(false); message("از اتاق خارج شدید.");
  });
  howTo.addEventListener("click", () => {
    story.hidden = !story.hidden; howTo.querySelector("span").textContent = story.hidden ? "＋" : "−";
  });
  note.textContent = api && !api.includes("YOUR-WORKER") ? "سرور بازی آماده اتصال است؛ کد اتاق را وارد کنید." : "سرور بازی هنوز مستقر نشده است.";
  const saved = sessionStorage.getItem("case001_room_code"), savedName = sessionStorage.getItem("case001_nickname");
  if (saved && savedName && api && !api.includes("YOUR-WORKER")) {
    $("#nickname").value = savedName; $("#room-code").value = saved; form.requestSubmit();
  }
})();