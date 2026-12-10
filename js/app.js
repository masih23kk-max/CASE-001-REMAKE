(() => {
  const $ = (selector) => document.querySelector(selector);
  const form = $("#join-form");
  const note = $("#connection-note");
  const story = $("#story-panel");
  const howTo = $("#how-to-play");
  const toast = $("#toast");

  let supabaseClient = null;
  const config = window.CASE_CONFIG;

  if (config?.supabaseUrl && config?.publishableKey &&
      !config.supabaseUrl.includes("YOUR-PROJECT") &&
      !config.publishableKey.includes("REPLACE_ME") &&
      window.supabase?.createClient) {
    supabaseClient = window.supabase.createClient(config.supabaseUrl, config.publishableKey);
    note.textContent = "اتصال اولیه برقرار شده؛ ورود و ساخت اتاق پس از راه‌اندازی امن سرور فعال می‌شود.";
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => toast.classList.remove("show"), 3000);
  }

  howTo.addEventListener("click", () => {
    story.hidden = !story.hidden;
    howTo.querySelector("span").textContent = story.hidden ? "＋" : "−";
    if (!story.hidden) story.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const nickname = $("#nickname").value.trim();
    const roomCode = $("#room-code").value.trim().toUpperCase();
    if (nickname.length < 2) return showToast("نام بازیکن باید حداقل دو حرف داشته باشد.");
    if (!/^[A-Z0-9]{5,12}$/.test(roomCode)) return showToast("کد اتاق معتبر نیست.");
    if (!supabaseClient) {
      showToast("سرور نسخه جدید هنوز متصل نشده است؛ اطلاعات ورود ذخیره نشد.");
      return;
    }
    showToast("اتصال سرور آماده است؛ مرحله ورود پس از تکمیل سیاست‌های امنیتی فعال می‌شود.");
  });
})();
