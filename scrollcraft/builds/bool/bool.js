/* BOOL · page-local choreography. Reads scroll, writes five custom properties
   and two clocks. The engine is mounted as shipped and never edited. */
(() => {
  const root = document.documentElement;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = (t) => t * t * (3 - 2 * t);
  const phone = matchMedia("(max-width: 1000px)");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const acts = $$("[data-split]");
  const hero = acts[0];

  /* Reduced motion: the pinned acts become plain one-screen sections before the
     engine sees them. No extra scroll, no scrubbed change, same content. */
  if (reduce) {
    root.classList.add("static");
    acts.forEach((el) => {
      el.setAttribute("data-sc-act", "flow");
      el.removeAttribute("data-sc-span");
      $$("[data-sc-cue]", el).forEach((c) => c.removeAttribute("data-sc-cue"));
      $$("[data-sc-count]", el).forEach((c) => { c.removeAttribute("data-sc-count"); c.removeAttribute("data-sc-count-at"); });
    });
  }
  ScrollCraft.mount(document.body);

  const dv = $("#dv"), burnClock = $("#burnClock"), clockBool = $("#clockBool");
  const pad = (n) => String(n).padStart(2, "0");
  /* data-split is a list of progress:position stops for the line in that act */
  const stops = (el) => ((phone.matches && el.dataset.splitM) || el.dataset.split).split(" ").map((k) => k.split(":").map(Number));
  const at = (k, p) => {
    if (p <= k[0][0]) return k[0][1];
    for (let i = 1; i < k.length; i++) {
      if (p <= k[i][0]) return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * smooth((p - k[i - 1][0]) / (k[i][0] - k[i - 1][0]));
    }
    return k[k.length - 1][1];
  };
  const BURN = 0.55;   // share of the hero's travel the cigarette lasts

  /* ---- the line, the burn and the clocks, all from one scroll read -------- */
  function read() {
    const vh = innerHeight, y = scrollY;
    const max = Math.max(root.scrollHeight - vh, 1);
    if (reduce) {
      const mid = y + vh / 2;
      let s = 0;
      for (const el of $$("main > section")) {
        if (mid < el.offsetTop) break;
        const st = (phone.matches && el.dataset.staticSplitM) || el.dataset.staticSplit;
        s = st !== undefined ? +st : (phone.matches ? 0 : 0.3);
      }
      return { s, burn: 0.4, out: 0, gone: clamp(y / (vh * 0.6)), mins: 60 * y / max, left: 300, end: y >= max - 2 };
    }
    let s = stops(hero)[0][1];
    for (const el of acts) {
      const top = el.offsetTop;
      if (y < top) break;
      s = at(stops(el), clamp((y - top) / Math.max(el.offsetHeight - vh, 1)));
    }
    const travel = Math.max(hero.offsetHeight - vh, 1);
    const hp = y / travel, burnY = BURN * travel;
    const burn = clamp(hp / BURN);
    const mins = y <= burnY ? 5 * burn : 5 + 55 * clamp((y - burnY) / Math.max(max - burnY, 1));
    return { s, burn, out: clamp((hp - BURN) / 0.12), gone: clamp((hp - 0.93) / 0.07), mins, left: Math.round(300 * (1 - burn)), end: y >= max - 2 };
  }

  let shown = null, raf = 0, lastCig = "", lastBool = "";
  function frame() {
    raf = 0;
    const t = read();
    if (shown === null || reduce) shown = t.s;
    else shown += (t.s - shown) * 0.22;
    if (Math.abs(t.s - shown) < 0.0004) shown = t.s; else raf = requestAnimationFrame(frame);

    const px = shown * root.clientWidth;
    root.style.setProperty("--split", px.toFixed(1) + "px");
    root.style.setProperty("--sf", shown.toFixed(4));
    root.style.setProperty("--burn", t.burn.toFixed(4));
    root.style.setProperty("--out", t.out.toFixed(4));
    root.style.setProperty("--gone", t.gone.toFixed(4));
    root.style.setProperty("--t60", (t.mins / 60).toFixed(4));
    root.classList.toggle("is-thin", px < 60);

    const cig = reduce ? "약 5분" : Math.floor(t.left / 60) + ":" + pad(t.left % 60);
    const bs = t.end ? 3600 : Math.min(3599, Math.floor(t.mins * 60));
    const bool = pad(Math.floor(bs / 60)) + ":" + pad(bs % 60);
    if (cig !== lastCig) burnClock.textContent = lastCig = cig;
    if (bool !== lastBool) clockBool.textContent = lastBool = bool;

    dv.setAttribute("data-sc-verify-state", Math.round(px) + "|" + cig + "|" + bool + "|" + t.out.toFixed(2));
    dv.setAttribute("data-sc-verify-hold", String(t.end));
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
  addEventListener("scroll", kick, { passive: true });
  addEventListener("resize", kick);
  addEventListener("load", kick);
  phone.addEventListener("change", () => { shown = null; kick(); });
  frame();

  /* ---- pointer depth on the hero planes. Additive, fine pointers only ---- */
  if (!reduce && matchMedia("(hover: hover) and (pointer: fine)").matches) {
    let tx = 0, ty = 0, cx = 0, cy = 0, pr = 0;
    const step = () => {
      cx += (tx - cx) * 0.08; cy += (ty - cy) * 0.08;
      hero.style.setProperty("--mx", cx.toFixed(3));
      hero.style.setProperty("--my", cy.toFixed(3));
      pr = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.002 ? requestAnimationFrame(step) : 0;
    };
    addEventListener("pointermove", (e) => {
      if (scrollY > hero.offsetHeight) return;
      tx = (e.clientX / innerWidth) * 2 - 1; ty = (e.clientY / innerHeight) * 2 - 1;
      if (!pr) pr = requestAnimationFrame(step);
    }, { passive: true });
  }

  /* ---- tabs (flavours, FAQ) ---------------------------------------------- */
  function tabs(list, onChange) {
    const btns = $$('[role="tab"]', list);
    const pick = (btn, focus) => {
      btns.forEach((b) => {
        const on = b === btn;
        b.setAttribute("aria-selected", String(on));
        b.tabIndex = on ? 0 : -1;
        $("#" + b.getAttribute("aria-controls")).hidden = !on;
      });
      if (focus) btn.focus();
      if (onChange) onChange(btn);
    };
    btns.forEach((b, i) => {
      b.addEventListener("click", () => pick(b));
      b.addEventListener("keydown", (e) => {
        const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!d) return;
        e.preventDefault();
        pick(btns[(i + d + btns.length) % btns.length], true);
      });
    });
  }

  /* ---- the choice carries into the close --------------------------------- */
  const picked = $("#picked"), closeTin = $("#closeTin");
  const key = { mint: "mint", berry: "berry", melon: "melon" };
  function announce(panel) {
    const mg = $("input:checked", panel).value;
    picked.textContent = "지금 고른 제품: " + panel.dataset.name + " " + mg + "mg. 전화로 말씀해 주세요.";
    picked.hidden = false;
    closeTin.src = "assets/tin-" + panel.id.replace("pan-", "") + "-" + mg + ".webp";
  }
  $$(".pan").forEach((panel) => {
    const flavor = key[panel.id.replace("pan-", "")];
    const tin = $("[data-tin]", panel);
    $$("input", panel).forEach((input) => input.addEventListener("change", () => {
      tin.src = "assets/tin-" + flavor + "-" + input.value + ".webp";
      tin.alt = "BOOL " + panel.dataset.name + " " + input.value + "mg 틴";
      announce(panel);
    }));
  });
  tabs($(".pick__tabs"), (btn) => announce($("#" + btn.getAttribute("aria-controls"))));
  tabs($(".faq__q"));

  /* ---- index: close on choose; land pinned acts where their copy is open -- */
  const menu = $(".dv__menu");
  const close = $("#contact");
  const openClose = () => scrollTo({ top: close.offsetTop + (close.offsetHeight - innerHeight) * 0.94, behavior: "instant" });
  $$('a[href^="#"]').forEach((a) => a.addEventListener("click", (e) => {
    menu.open = false;
    if (a.getAttribute("href") === "#contact") { e.preventDefault(); openClose(); }
  }));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && menu.open) { menu.open = false; $("summary", menu).focus(); } });
  close.addEventListener("focusin", () => {
    if (scrollY < close.offsetTop + (close.offsetHeight - innerHeight) * 0.8) openClose();
  });
})();
