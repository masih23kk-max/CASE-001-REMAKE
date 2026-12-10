(() => {
  const $ = (selector) => document.querySelector(selector);
  const form = $("#join-form");
  const note = $("#connection-note");
  const story = $("#story-panel");
  const howTo = $("#how-to-play");
  const toast = $("#toast");
  const landing = [$(".intro"), $(".entry-card"), story, $(".feature-grid")];
  const gamePanel = $("#game-panel");

  let client = null;
  let activeRoomId = null;
  let activeNickname = "";
  let roomChannel = null;
  let selectedSuspect = null;
  let currentUserId = null;

  const config = window.CASE_CONFIG;
  if (config?.supabaseUrl && config?.publishableKey &&
      !config.supabaseUrl.includes("YOUR-PROJECT") &&
      !config.publishableKey.includes("REPLACE_ME") &&
      window.supabase?.createClient) {
    client = window.supabase.createClient(config.supabaseUrl, config.publishableKey);
    note.textContent = "اتصال سرور تنظیم شده است؛ کد اتاق و نام خود را وارد کنید.";
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => toast.classList.remove("show"), 3200);
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function setLandingVisible(visible) {
    landing.forEach((node) => { if (node) node.hidden = !visible; });
    gamePanel.hidden = visible;
  }

  async function ensureSession() {
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    if (sessionData.session) { currentUserId = sessionData.session.user.id; return sessionData.session; }
    const { data, error } = await client.auth.signInAnonymously();
    if (error) throw error;
    currentUserId = data.session.user.id;
    return data.session;
  }

  async function joinRoom(roomCode, nickname) {
    const { error: authError } = await ensureSession();
    if (authError) throw authError;
    const { data, error } = await client.rpc("join_case_room", {
      p_room_code: roomCode,
      p_nickname: nickname
    });
    if (error) throw error;
    const joined = Array.isArray(data) ? data[0] : data;
    if (!joined?.room_id) throw new Error("پاسخ سرور برای ورود به اتاق معتبر نیست.");
    activeRoomId = joined.room_id;
    activeNickname = nickname;
    sessionStorage.setItem("case001_room_code", roomCode);
    sessionStorage.setItem("case001_nickname", nickname);
    await openRoom();
  }

  function renderPlayers(players) {
    const list = $("#player-list");
    list.replaceChildren();
    $("#player-count").textContent = players.length + " نفر";
    if (!players.length) {
      list.append(element("p", "empty-state", "هنوز بازیکنی وارد نشده است."));
      return;
    }
    players.forEach((player) => {
      const chip = element("div", "player-chip");
      const name = element("span", "", player.nickname);
      const tag = element("small", "", player.user_id === currentUserId ? "شما" : "بازیکن");
      const dot = element("i", "online-dot");
      name.prepend(dot);
      chip.append(name, tag);
      list.append(chip);
    });
  }

  function renderClues(clues) {
    const list = $("#clue-list");
    list.replaceChildren();
    $("#clue-count").textContent = clues.length + " سرنخ";
    if (!clues.length) {
      list.append(element("p", "empty-state", "سرنخ‌ها با تصمیم مدیر منتشر می‌شوند."));
      return;
    }
    clues.forEach((clue) => {
      const card = element("article", "clue-item");
      card.append(element("b", "", clue.title), element("p", "", clue.body));
      list.append(card);
    });
  }

  function renderAnnouncements(items) {
    const list = $("#announcement-list");
    list.replaceChildren();
    if (!items.length) {
      list.append(element("p", "empty-state", "هنوز اطلاعیه‌ای ثبت نشده است."));
      return;
    }
    items.forEach((item) => {
      const card = element("article", "feed-item");
      card.append(element("div", "", item.body));
      const time = element("time", "", new Date(item.created_at).toLocaleString("fa-IR"));
      card.append(time);
      list.append(card);
    });
  }

  function renderSuspects(suspects, status) {
    const list = $("#suspect-list");
    list.replaceChildren();
    selectedSuspect = null;
    suspects.forEach((suspect) => {
      const label = element("label", "suspect-option");
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "case-suspect";
      radio.value = suspect.id;
      radio.disabled = status !== "voting";
      radio.addEventListener("change", () => {
        selectedSuspect = suspect.id;
        $("#submit-vote").disabled = false;
      });
      const textWrap = element("span");
      textWrap.append(element("b", "", suspect.name));
      if (suspect.description) textWrap.append(element("small", "", suspect.description));
      label.append(radio, textWrap);
      list.append(label);
    });
    $("#submit-vote").disabled = status !== "voting" || suspects.length === 0;
    $("#vote-note").textContent = status === "voting"
      ? "یک مظنون را انتخاب و رأی خود را ثبت کنید."
      : status === "finished" ? "این پرونده به پایان رسیده است." : "رأی‌گیری هنوز فعال نشده است.";
  }

  async function openRoom() {
    const [roomRes, playersRes, cluesRes, suspectsRes, announcementsRes] = await Promise.all([
      client.from("case_rooms").select("*").eq("id", activeRoomId).single(),
      client.from("case_players").select("user_id,nickname,joined_at").eq("room_id", activeRoomId).order("joined_at"),
      client.from("case_clues").select("id,title,body,display_order").eq("room_id", activeRoomId).eq("is_released", true).order("display_order"),
      client.from("case_suspects").select("id,name,description,display_order").eq("room_id", activeRoomId).order("display_order"),
      client.from("case_announcements").select("id,body,created_at").eq("room_id", activeRoomId).order("created_at", { ascending: false }).limit(30)
    ]);
    for (const result of [roomRes, playersRes, cluesRes, suspectsRes, announcementsRes]) {
      if (result.error) throw result.error;
    }
    const room = roomRes.data;
    $("#game-title").textContent = room.title;
    $("#game-story").textContent = room.story;
    const phases = { waiting: "در انتظار شروع", investigation: "مرحله تحقیق", voting: "رأی‌گیری فعال", finished: "پرونده پایان‌یافته" };
    $("#game-phase").textContent = phases[room.status] || room.status;
    renderPlayers(playersRes.data || []);
    renderClues(cluesRes.data || []);
    renderSuspects(suspectsRes.data || [], room.status);
    renderAnnouncements(announcementsRes.data || []);
    setLandingVisible(false);
    if (roomChannel) await client.removeChannel(roomChannel);
    roomChannel = client.channel("case-room-" + activeRoomId)
      .on("postgres_changes", { event: "*", schema: "public", table: "case_rooms", filter: "id=eq." + activeRoomId }, () => openRoom().catch((e) => showToast(e.message)))
      .on("postgres_changes", { event: "*", schema: "public", table: "case_players", filter: "room_id=eq." + activeRoomId }, () => refreshPlayers())
      .on("postgres_changes", { event: "*", schema: "public", table: "case_clues", filter: "room_id=eq." + activeRoomId }, () => refreshClues())
      .on("postgres_changes", { event: "*", schema: "public", table: "case_announcements", filter: "room_id=eq." + activeRoomId }, () => refreshAnnouncements())
      .subscribe();
  }

  async function refreshPlayers() {
    const { data, error } = await client.from("case_players").select("user_id,nickname,joined_at").eq("room_id", activeRoomId).order("joined_at");
    if (error) return showToast(error.message);
    renderPlayers(data || []);
  }
  async function refreshClues() {
    const { data, error } = await client.from("case_clues").select("id,title,body,display_order").eq("room_id", activeRoomId).eq("is_released", true).order("display_order");
    if (error) return showToast(error.message);
    renderClues(data || []);
  }
  async function refreshAnnouncements() {
    const { data, error } = await client.from("case_announcements").select("id,body,created_at").eq("room_id", activeRoomId).order("created_at", { ascending: false }).limit(30);
    if (error) return showToast(error.message);
    renderAnnouncements(data || []);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const nickname = $("#nickname").value.trim();
    const roomCode = $("#room-code").value.trim().toUpperCase();
    if (nickname.length < 2) return showToast("نام بازیکن باید حداقل دو حرف داشته باشد.");
    if (!/^[A-Z0-9]{5,12}$/.test(roomCode)) return showToast("کد اتاق معتبر نیست.");
    if (!client) return showToast("ابتدا اتصال پروژه جدید Supabase باید تنظیم شود.");
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      await joinRoom(roomCode, nickname);
    } catch (error) {
      showToast(error.message || "ورود به اتاق انجام نشد.");
    } finally {
      button.disabled = false;
    }
  });

  $("#submit-vote").addEventListener("click", async () => {
    if (!selectedSuspect || !activeRoomId) return;
    const button = $("#submit-vote");
    button.disabled = true;
    const { error } = await client.rpc("cast_case_vote", {
      p_room_id: activeRoomId,
      p_suspect_id: selectedSuspect
    });
    if (error) {
      showToast(error.message);
      button.disabled = false;
    } else {
      $("#vote-note").textContent = "رأی شما با موفقیت ثبت شد.";
      showToast("رأی شما ثبت شد.");
    }
  });

  $("#leave-room").addEventListener("click", async () => {
    if (roomChannel) await client.removeChannel(roomChannel);
    roomChannel = null;
    activeRoomId = null;
    sessionStorage.removeItem("case001_room_code");
    sessionStorage.removeItem("case001_nickname");
    setLandingVisible(true);
    showToast("از اتاق خارج شدید.");
  });

  howTo.addEventListener("click", () => {
    story.hidden = !story.hidden;
    howTo.querySelector("span").textContent = story.hidden ? "＋" : "−";
    if (!story.hidden) story.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });

  const savedCode = sessionStorage.getItem("case001_room_code");
  const savedNickname = sessionStorage.getItem("case001_nickname");
  if (savedCode && savedNickname && client) {
    $("#nickname").value = savedNickname;
    $("#room-code").value = savedCode;
    ensureSession().then(() => joinRoom(savedCode, savedNickname)).catch(() => {
      sessionStorage.removeItem("case001_room_code");
      sessionStorage.removeItem("case001_nickname");
    });
  }
})();
