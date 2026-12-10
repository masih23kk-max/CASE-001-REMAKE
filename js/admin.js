(() => {
  const $ = (s) => document.querySelector(s);
  const toast = $("#admin-toast");
  let client = null;
  let currentUser = null;
  let activeRoom = null;

  const config = window.CASE_CONFIG;
  if (config?.supabaseUrl && config?.publishableKey &&
      !config.supabaseUrl.includes("YOUR-PROJECT") &&
      !config.publishableKey.includes("REPLACE_ME") &&
      window.supabase?.createClient) {
    client = window.supabase.createClient(config.supabaseUrl, config.publishableKey);
  }

  function notify(message) {
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => toast.classList.remove("show"), 3400);
  }
  function node(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function requireRoom() {
    if (!activeRoom) {
      notify("ابتدا یک اتاق را انتخاب یا ایجاد کنید.");
      return false;
    }
    return true;
  }
  function codeForRoom() {
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    return "ARIA" + String(bytes[0] % 10000).padStart(4, "0");
  }

  async function verifyAdmin() {
    const { data, error } = await client.auth.getUser();
    if (error) throw error;
    const user = data.user;
    if (!user || user.app_metadata?.role !== "case_admin") {
      await client.auth.signOut();
      throw new Error("این حساب مجوز مدیر ندارد. نقش باید در app_metadata با مقدار case_admin ثبت شده باشد.");
    }
    currentUser = user;
    $("#admin-login").hidden = true;
    $("#admin-dashboard").hidden = false;
    await loadRooms();
  }

  $("#admin-login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!client) return notify("فایل js/config.js و اتصال Supabase هنوز تنظیم نشده است.");
    const button = event.currentTarget.querySelector("button");
    button.disabled = true;
    try {
      const { error } = await client.auth.signInWithPassword({
        email: $("#admin-email").value.trim(),
        password: $("#admin-password").value
      });
      if (error) throw error;
      await verifyAdmin();
      notify("ورود مدیر موفق بود.");
    } catch (error) {
      notify(error.message || "ورود انجام نشد.");
    } finally {
      button.disabled = false;
    }
  });

  async function loadRooms() {
    const { data, error } = await client.from("case_rooms")
      .select("id,title,room_code,status,created_at")
      .order("created_at", { ascending: false });
    if (error) throw error;
    const select = $("#room-select");
    select.replaceChildren(node("option", "", "انتخاب اتاق"));
    (data || []).forEach((room) => {
      const option = node("option", "", room.title + " — " + room.room_code);
      option.value = room.id;
      select.append(option);
    });
    if (activeRoom && data?.some((room) => room.id === activeRoom.id)) {
      select.value = activeRoom.id;
      await chooseRoom(activeRoom.id);
    }
  }

  async function chooseRoom(id) {
    if (!id) {
      activeRoom = null;
      $("#selected-room").hidden = true;
      return;
    }
    const { data, error } = await client.from("case_rooms")
      .select("id,title,room_code,status,story").eq("id", id).single();
    if (error) throw error;
    activeRoom = data;
    const selected = $("#selected-room");
    selected.hidden = false;
    selected.replaceChildren(
      node("strong", "", data.room_code),
      node("span", "", data.title + " · وضعیت: " + data.status)
    );
    await refreshRoomData();
  }

  async function refreshRoomData() {
    if (!activeRoom) return;
    const [suspects, clues, announcements, players] = await Promise.all([
      client.from("case_suspects").select("*").eq("room_id", activeRoom.id).order("display_order"),
      client.from("case_clues").select("*").eq("room_id", activeRoom.id).order("display_order"),
      client.from("case_announcements").select("*").eq("room_id", activeRoom.id).order("created_at", { ascending: false }).limit(20),
      client.from("case_players").select("nickname,joined_at").eq("room_id", activeRoom.id).order("joined_at")
    ]);
    for (const result of [suspects, clues, announcements, players]) if (result.error) throw result.error;
    renderSuspects(suspects.data || []);
    renderClues(clues.data || []);
    renderAnnouncements(announcements.data || []);
    renderPlayers(players.data || []);
  }

  function renderSuspects(items) {
    const list = $("#admin-suspect-list");
    list.replaceChildren();
    if (!items.length) list.append(node("p", "empty-state", "هنوز مظنونی ثبت نشده است."));
    items.forEach((item) => {
      const row = node("div", "admin-list-item");
      row.append(node("b", "", item.display_order + ". " + item.name));
      if (item.description) row.append(node("p", "", item.description));
      list.append(row);
    });
  }

  function renderClues(items) {
    const list = $("#admin-clue-list");
    list.replaceChildren();
    if (!items.length) list.append(node("p", "empty-state", "هنوز سرنخی ثبت نشده است."));
    items.forEach((item) => {
      const row = node("div", "admin-list-item");
      row.append(node("b", "", item.display_order + ". " + item.title));
      row.append(node("p", "", item.body));
      const button = node("button", "", item.is_released ? "منتشر شده" : "انتشار سرنخ");
      button.disabled = item.is_released;
      button.addEventListener("click", () => releaseClue(item.id));
      row.append(button);
      list.append(row);
    });
  }

  function renderAnnouncements(items) {
    const list = $("#admin-announcement-list");
    list.replaceChildren();
    if (!items.length) list.append(node("p", "empty-state", "هنوز اطلاعیه‌ای منتشر نشده است."));
    items.forEach((item) => {
      const row = node("div", "admin-list-item");
      row.append(node("p", "", item.body));
      list.append(row);
    });
  }

  function renderPlayers(items) {
    const list = $("#admin-player-list");
    list.replaceChildren();
    if (!items.length) list.append(node("p", "empty-state", "هنوز بازیکنی وارد این اتاق نشده است."));
    items.forEach((item) => list.append(node("div", "admin-list-item", item.nickname)));
  }

  $("#room-select").addEventListener("change", async (event) => {
    try { await chooseRoom(event.target.value); }
    catch (error) { notify(error.message); }
  });

  $("#create-room-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentUser) return notify("ابتدا وارد پنل شوید.");
    const button = event.currentTarget.querySelector("button");
    button.disabled = true;
    try {
      let roomCode = codeForRoom();
      let result = await client.from("case_rooms").insert({
        room_code: roomCode,
        title: $("#new-room-title").value.trim(),
        story: $("#new-room-story").value.trim(),
        created_by: currentUser.id
      }).select("id,title,room_code,status,story").single();
      if (result.error?.code === "23505") {
        roomCode = codeForRoom();
        result = await client.from("case_rooms").insert({
          room_code: roomCode,
          title: $("#new-room-title").value.trim(),
          story: $("#new-room-story").value.trim(),
          created_by: currentUser.id
        }).select("id,title,room_code,status,story").single();
      }
      if (result.error) throw result.error;
      activeRoom = result.data;
      const box = $("#created-room");
      box.hidden = false;
      box.replaceChildren(node("span", "", "کد ورود بازیکنان"), node("strong", "", activeRoom.room_code));
      await loadRooms();
      $("#room-select").value = activeRoom.id;
      await chooseRoom(activeRoom.id);
      notify("اتاق جدید ساخته شد.");
    } catch (error) {
      notify(error.message || "ساخت اتاق انجام نشد.");
    } finally {
      button.disabled = false;
    }
  });

  $("#suspect-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!requireRoom()) return;
    try {
      const { count, error: countError } = await client.from("case_suspects")
        .select("*", { count: "exact", head: true }).eq("room_id", activeRoom.id);
      if (countError) throw countError;
      if (count >= 5) return notify("هر پرونده حداکثر پنج مظنون دارد.");
      const { error } = await client.from("case_suspects").insert({
        room_id: activeRoom.id,
        display_order: count + 1,
        name: $("#suspect-name").value.trim(),
        description: $("#suspect-description").value.trim()
      });
      if (error) throw error;
      event.currentTarget.reset();
      await refreshRoomData();
      notify("مظنون اضافه شد.");
    } catch (error) { notify(error.message); }
  });

  $("#clue-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!requireRoom()) return;
    try {
      const { count, error: countError } = await client.from("case_clues")
        .select("*", { count: "exact", head: true }).eq("room_id", activeRoom.id);
      if (countError) throw countError;
      const { error } = await client.from("case_clues").insert({
        room_id: activeRoom.id,
        display_order: count + 1,
        title: $("#clue-title").value.trim(),
        body: $("#clue-body").value.trim()
      });
      if (error) throw error;
      event.currentTarget.reset();
      await refreshRoomData();
      notify("سرنخ ذخیره شد و هنوز برای بازیکنان مخفی است.");
    } catch (error) { notify(error.message); }
  });

  async function releaseClue(id) {
    try {
      const { error } = await client.from("case_clues")
        .update({ is_released: true, released_at: new Date().toISOString() })
        .eq("id", id).eq("room_id", activeRoom.id);
      if (error) throw error;
      await refreshRoomData();
      notify("سرنخ برای بازیکنان منتشر شد.");
    } catch (error) { notify(error.message); }
  }

  $("#announcement-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!requireRoom()) return;
    try {
      const { error } = await client.from("case_announcements").insert({
        room_id: activeRoom.id,
        body: $("#announcement-body").value.trim(),
        created_by: currentUser.id
      });
      if (error) throw error;
      event.currentTarget.reset();
      await refreshRoomData();
      notify("اطلاعیه منتشر شد.");
    } catch (error) { notify(error.message); }
  });

  document.querySelectorAll("[data-phase]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!requireRoom()) return;
      const nextPhase = button.dataset.phase;
      try {
        const { error } = await client.from("case_rooms")
          .update({ status: nextPhase }).eq("id", activeRoom.id);
        if (error) throw error;
        activeRoom.status = nextPhase;
        $("#selected-room").lastChild.textContent = activeRoom.title + " · وضعیت: " + nextPhase;
        notify("مرحله پرونده تغییر کرد.");
      } catch (error) { notify(error.message); }
    });
  });

  $("#admin-logout").addEventListener("click", async () => {
    await client.auth.signOut();
    currentUser = null;
    activeRoom = null;
    $("#admin-dashboard").hidden = true;
    $("#admin-login").hidden = false;
    notify("از پنل خارج شدید.");
  });

  if (client) {
    client.auth.getSession().then(({ data, error }) => {
      if (error || !data.session) return;
      verifyAdmin().catch(() => {});
    });
  } else {
    $("#admin-login-form").querySelector("button").disabled = true;
    notify("ابتدا اتصال پروژه جدید Supabase را در js/config.js تنظیم کنید.");
  }
})();
