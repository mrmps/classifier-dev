"use strict";
const root = document.documentElement,
  $ = (e, t = document) => t.querySelector(e),
  $$ = (e, t = document) => [...t.querySelectorAll(e)],
  reduced = matchMedia("(prefers-reduced-motion: reduce)");
(() => {
  const e = new URLSearchParams(location.search);
  root.dataset.accent = e.get("accent") || "blue";
})();
const toc = $("#dtoc"),
  toggle = $("#dside-toggle");
const search = $("#guide-search");
if (search) {
  const items = $$(".guide-group a").map((link) => ({
    link,
    title: link.textContent.toLowerCase(),
    group: $(".dside__group", link.closest(".guide-group")).textContent.toLowerCase(),
    text: link.hash ? $(link.hash).textContent.toLowerCase() : "",
  }));
  const filter = () => {
    const terms = search.value.trim().toLowerCase().split(/\s+/);
    let first, titleMatch, groupMatch;
    for (const item of items) {
      const inHeading = (term) => item.title.includes(term) || item.group.includes(term);
      item.link.parentElement.hidden = !terms.every((term) => inHeading(term) || item.text.includes(term));
      if (terms.every((term) => item.title.includes(term))) titleMatch ??= item.link;
      if (terms.every(inHeading)) groupMatch ??= item.link;
      if (!item.link.parentElement.hidden) first ??= item.link;
    }
    for (const group of $$(".guide-group")) {
      group.hidden = !group.querySelector("li:not([hidden])");
    }
    $("#guide-empty").hidden = !!first;
    return titleMatch || groupMatch || first;
  };
  search.addEventListener("input", filter);
  search.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && search.value.trim()) filter()?.click();
  });
  $("#dside-list").addEventListener("click", (event) => {
    if (!event.target.closest("a")) return;
    toggle.setAttribute("aria-expanded", "false");
    search.value = "";
    filter();
  });
  const closeOutside = (event) => {
    if (toggle.getAttribute("aria-expanded") === "true" && !event.target.closest(".dside"))
      toggle.setAttribute("aria-expanded", "false");
  };
  document.addEventListener("click", closeOutside);
  document.addEventListener("focusin", closeOutside);
  $(".dside").addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || search.value) return;
    toggle.setAttribute("aria-expanded", "false");
    toggle.focus();
  });
}
if (toc || search) {
  const sections = $$(".darticle section[id]");
  const links = search ? $$('.guide-group a[href^="#"]') : sections.map((section) => {
    const link = document.createElement("a");
    link.href = "#" + section.id;
    link.textContent = $("h2", section).textContent;
    return link;
  });
  toc?.replaceChildren(...links);
  let current;
  const updateToc = () => {
    const active = sections.findLast(
      (section) => section.getBoundingClientRect().top <= (search ? 140 : 108),
    ) ?? (search ? sections[0] : undefined);
    if (active === current) return;
    current = active;
    links.forEach((link) =>
      link.setAttribute("aria-current", String(link.hash === "#" + active?.id)),
    );
    if (search) {
      $("#dside-current").textContent = "Docs · " + $("h2", active).textContent;
      const sidebar = $(".dside");
      const link = $('.guide-group a[aria-current="true"]');
      if (!toggle.offsetHeight && !search.value && link && !sidebar.matches(":focus-within")) {
        const rect = link.getBoundingClientRect();
        if (rect.top < search.getBoundingClientRect().bottom || rect.bottom > innerHeight)
          sidebar.scrollTop += rect.top - innerHeight / 2;
      }
    }
  };
  updateToc();
  addEventListener("scroll", updateToc, { passive: true });
  addEventListener("resize", updateToc);
}
toggle?.addEventListener("click", () => {
  toggle.setAttribute(
    "aria-expanded",
    String(toggle.getAttribute("aria-expanded") !== "true"),
  );
});
document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-copy]");
  if (!button) return;
  const pre = button.closest(".codeblock").querySelector("pre").cloneNode(true);
  $$(".out", pre).forEach((line) => line.remove());
  try {
    await navigator.clipboard.writeText(pre.textContent.trim());
  } catch {
    return;
  }
  button.classList.add("is-copied");
  button.setAttribute("aria-label", "Copied");
  setTimeout(() => {
    button.classList.remove("is-copied");
    button.setAttribute("aria-label", "Copy");
  }, 1400);
});
const nav = $("#nav"),
  fill = () => {
    const e = Math.min(1, scrollY / 100),
      t = root.dataset.scheme === "dark" ? "0, 0, 0" : "255, 255, 255";
    nav.style.backgroundColor = `rgba(${t}, ${(e * 0.78).toFixed(3)})`;
    const a = `blur(${(e * 12).toFixed(1)}px)`;
    ((nav.style.backdropFilter = a), (nav.style.webkitBackdropFilter = a));
  };
addEventListener("scroll", fill, { passive: !0 });
const menuBtn = $("#menu-btn"),
  menu = $("#menu"),
  closeMenu = () => {
    (menu.classList.remove("is-open"),
      menuBtn.setAttribute("aria-expanded", "false"),
      setTimeout(() => {
        menu.classList.contains("is-open") || (menu.hidden = !0);
      }, 220));
  };
(menuBtn.addEventListener("click", () => {
  if (menuBtn.getAttribute("aria-expanded") === "true") return closeMenu();
  ((menu.hidden = !1),
    requestAnimationFrame(() => menu.classList.add("is-open")),
    menuBtn.setAttribute("aria-expanded", "true"));
}),
  menu.addEventListener("click", (e) => {
    e.target.closest("a") && closeMenu();
  }));
const button = $("#scheme-btn");
function setScheme(e, t = !0) {
  if (
    ((root.dataset.scheme = e),
    button.setAttribute(
      "aria-label",
      e === "dark" ? "Switch to light" : "Switch to dark",
    ),
    t)
  )
    try {
      localStorage.setItem("signal:scheme", e);
    } catch {}
  (window.__scene?.setScheme?.(e), fill());
}
button.addEventListener("click", () =>
  setScheme(root.dataset.scheme === "dark" ? "light" : "dark"),
);
const rand = (e, t, a) => {
    const s = Math.sin(e * 127.1 + t * 311.7 + a * 74.7) * 43758.5453;
    return s - Math.floor(s);
  },
  band = $(".dband"),
  phone = () => innerWidth < 768;
function grid() {
  const e = innerWidth,
    t = e / 2,
    a = band.getBoundingClientRect(),
    s = a.top + scrollY,
    n = a.height,
    c = phone()
      ? [0, 16, e * 0.22, e * 0.4, e * 0.58, e * 0.78, e - 16, e]
      : [
          0,
          ...[-640, -560, -440, -190, 20, 220, 440, 560, 640].map((f) =>
            Math.min(e, Math.max(0, t + f)),
          ),
          e,
        ],
    h = (
      phone()
        ? [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1]
        : [0, 0, 0.48, 0.48, 0.48, 0.48, 0.48, 0.48, 0.48, 1, 1]
    ).map((f) => s + n * f);
  return { xs: c, ys: h };
}
let lastY = NaN,
  fresh = null,
  G = null;
const update = (e) => {
  G ?? (G = grid());
  const t = innerWidth,
    a = innerHeight,
    s = scrollY,
    n = !reduced.matches && e < 1.8,
    c = G.xs.length - 1,
    h = G.ys.length - 1,
    f = G.xs.map((i) => i / t),
    g = G.ys.map((i) => (i - s) / a),
    o = [],
    r = [],
    d = new Array(h).fill(0);
  let u = !1;
  for (let i = 0; i < h; i++)
    for (let l = 0; l < c; l++) {
      const x = i * c + l;
      if (rand(l, i, 21) > 0.6) continue;
      const m = f[l],
        y = f[l + 1],
        b = g[i],
        v = g[i + 1];
      if (v <= 0 || b >= 1 || v - b <= 0 || y - m <= 0) continue;
      const E = n
        ? Math.min(
            1,
            Math.max(
              0,
              (e - rand(l, 2, 13) * 0.5) / (0.3 + rand(l, 5, 13) * 0.5),
            ),
          )
        : 1;
      if ((E < 1 && (u = !0), r.push([m, b, y, v]), E <= 0)) continue;
      d[i] |= 1 << l;
      const w = 1 - Math.pow(1 - E, 3);
      o.push([m, b, m + (y - m) * w, v]);
    }
  const p = s !== lastY;
  return (
    (lastY = s),
    {
      sections: [
        {
          n: 0,
          kind: "band",
          first: !0,
          xs: f,
          ys: g,
          art: d,
          full: r,
          cells: o,
          dy: -s / a,
        },
      ],
      cells: o,
      plate: r,
      vortex: { x: 0.5, y: 0.5, scale: 1, grow: 0 },
      key: `${s.toFixed(1)}|${o.length}|${u ? e.toFixed(3) : ""}|${t}x${a}`,
      busy: p || u,
    }
  );
};
addEventListener("resize", () => {
  G = null;
});
const flags = new URLSearchParams(location.search),
  flagScheme = flags.get("scheme");
((flagScheme === "dark" || flagScheme === "light") &&
  (root.dataset.scheme = flagScheme),
  (window.__scene = {
    elements: { vortex: !1 },
    version: "site-hero",
    scheme: root.dataset.scheme,
    portrait: phone,
    frame: (e) => {
      const t = fresh ?? update(e);
      return ((fresh = null), t);
    },
    active: (e) => ((fresh = update(e)), fresh.cells.length > 0 || fresh.busy),
    busy: () => !!fresh?.busy,
    onSchemeKey: () => button.click(),
  }),
  setScheme(root.dataset.scheme, !1),
  window.WebGL2RenderingContext
    ? import("./scene/main.js")
    : root.classList.add("no-scene"));
