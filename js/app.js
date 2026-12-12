(function () {
  const cfg = window.TREENET_CONFIG, data = window.TreenetData;
  const $ = (s) => document.querySelector(s);
  const form = $("#log-form"), status = $("#status");
  const nameI = $("#f-name"), msgI = $("#f-message"), fileI = $("#f-photo"), count = $("#count");
  const preview = $("#preview"), previewImg = $("#preview img"), submit = $("#submit"), notice = $("#notice");
  let photoBlob = null, cursor = null, loaded = false, busy = false;

  msgI.maxLength = cfg.limits.message; nameI.maxLength = cfg.limits.name;

  // ----- helpers
  const fmt = (iso) => {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  };
  function say(msg, kind) { status.textContent = msg || ""; status.className = "status " + (kind || ""); }

  // ----- the book
  const book = window.TreenetBook({
    stage: $("#stage"), view: $("#book3d"), prev: $("#prev"), next: $("#next"),
    pagerVisual: $("#pager-v"), pagerSr: $("#pager-s"), fmt: fmt,
    scrub: $("#scrub"), scrubTip: $("#scrub-tip"), scrubWrap: $("#scrub-wrap"),
    onNeedMore: () => load(), onRetry: () => { book.setTail("more"); load(); }
  });
  let total = 0;

  async function load() {
    if (busy) return; busy = true;
    try {
      const r = await data.list({ before: cursor, limit: cfg.pageSize });
      if (r.entries.length) cursor = r.entries[r.entries.length - 1].createdAt;
      total += r.entries.length; loaded = true;
      book.append(r.entries, r.more ? "more" : (total ? "end" : "empty"));
    } catch (err) {
      book.setTail("error");
    } finally { busy = false; }
  }

  // ----- not connected
  if (!data.ready) {
    notice.hidden = false;
    form.querySelectorAll("input,textarea,button").forEach((el) => (el.disabled = true));
    book.setTail("off");
  } else {
    if (data.devOnly) { $("#dev-banner").hidden = false; }
    load();
  }

  // ----- draft (survives dropped signal / reload)
  const DRAFT = "treenet-draft";
  try { const d = JSON.parse(localStorage.getItem(DRAFT) || "null"); if (d) { nameI.value = d.n || ""; msgI.value = d.m || ""; } } catch (e) {}
  const saveDraft = () => { try { localStorage.setItem(DRAFT, JSON.stringify({ n: nameI.value, m: msgI.value })); } catch (e) {} };
  const updCount = () => { count.textContent = msgI.value.length + " / " + cfg.limits.message; };
  msgI.addEventListener("input", () => { updCount(); saveDraft(); });
  nameI.addEventListener("input", saveDraft); updCount();

  // ----- photo
  fileI.addEventListener("change", async () => {
    const f = fileI.files && fileI.files[0]; if (!f) return clearPhoto();
    if (!/^image\//.test(f.type) && !/\.(heic|heif|jpe?g|png|webp)$/i.test(f.name)) { say("That doesn't look like a photo.", "err"); fileI.value = ""; return; }
    say("Shrinking your photo…");
    try {
      photoBlob = await window.TreenetImage.compress(f, cfg.image.maxEdge, cfg.image.quality);
      previewImg.src = URL.createObjectURL(photoBlob); preview.hidden = false;
      say("Photo ready (" + Math.max(1, Math.round(photoBlob.size / 1024)) + " KB).", "ok");
    } catch (e) { clearPhoto(); say(e.message || "Couldn't use that photo. Try another.", "err"); }
  });
  function clearPhoto() { photoBlob = null; fileI.value = ""; preview.hidden = true; previewImg.removeAttribute("src"); }
  $("#clear-photo").addEventListener("click", () => { clearPhoto(); say(""); });

  // ----- submit
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (form.elements["website"].value) { say("Thanks!", "ok"); form.reset(); return; } // honeypot: pretend success
    const name = nameI.value.trim().slice(0, cfg.limits.name), message = msgI.value.trim().slice(0, cfg.limits.message);
    if (!message && !photoBlob) { say("Write a few words or add a photo first.", "err"); return; }
    if (message.length > cfg.limits.message) { say("That's a bit long. Keep it under " + cfg.limits.message + " characters.", "err"); return; }
    submit.disabled = true; submit.textContent = "Adding…"; say(photoBlob ? "Uploading… slow signal is fine, hang tight." : "Saving…");
    try {
      const e = await data.create({ name, message, photo: photoBlob });
      total++; book.prepend(e);
      form.reset(); clearPhoto(); updCount(); try { localStorage.removeItem(DRAFT); } catch (x) {}
      say("You're in the logbook. Nice climb.", "ok");
      $("#book").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      say((err && err.name === "AbortError" ? "Connection timed out." : (err.message || "Something went wrong.")) + " Your words are saved here. Tap again to retry.", "err");
    } finally { submit.disabled = false; submit.textContent = "Sign the logbook"; }
  });
})();
