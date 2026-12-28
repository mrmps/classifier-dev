"use strict";
((() => {
  "use strict";
  const c = (e, t = document) => t.querySelector(e),
    u = (e, t = document) => Array.from(t.querySelectorAll(e)),
    E = matchMedia("(prefers-reduced-motion: reduce)"),
    H = matchMedia("(hover: hover) and (pointer: fine)"),
    K = matchMedia("(max-width: 767px), (max-height: 520px) and (pointer: coarse)"),
    F = (e) => e.toLocaleString("en-US"),
    h = (e) =>
      String(e).replace(
        /[&<>"']/g,
        (t) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[t],
      ),
    A = (e, t) => `${F(e)} ${t}${e === 1 ? "" : "s"}`,
    re = (e) =>
      e < 1024
        ? `${e} B`
        : e < 1048576
          ? `${Math.max(1, Math.round(e / 1024))} KB`
          : `${(e / 1048576).toFixed(1)} MB`,
    Ce = (e) => `${(e / 1e3).toFixed(2)} s`,
    Y = location.origin,
    Z = {
      skill:
        document.body.dataset.agentPrompt ||
        "Set up the classifier.dev skill: run `npx skills add https://classifier.dev`, then read https://classifier.dev/skill.md and follow it all the way through.",
      api: "Set up the classifier.dev API in this project. Read https://classifier.dev/llms.txt, then add a small helper that POSTs inputs and labels to https://classifier.dev/v1/classify and returns each result's label and confidence. Free use needs no key; if CLASSIFIER_API_KEY is set, send it as a Bearer token.",
    },
    X = Z.skill,
    ye = (e, t) =>
      ({
        claude: "claude-cli://open?q=" + encodeURIComponent(t),
        codex: "codex://threads/new?prompt=" + encodeURIComponent(t),
        cursor: "cursor://anysphere.cursor-deeplink/prompt?text=" + encodeURIComponent(t),
        grok: "https://grok.com/?q=" + encodeURIComponent(t),
      })[e],
    $ = {
      point: 420,
      lift: 140,
      drag: 640,
      drop: 300,
      add: 520,
      char: 26,
      charFast: 11,
      enter: 90,
      between: 60,
      chip: 70,
      reveal: 240,
      settle: 160,
      press: 200,
      minCall: 450,
      maxCall: 1100,
      call: 650,
      fly: 460,
    },
    Se = { image: "photo", audio: "clip", video: "video" },
    j = (e) => Se[e] || "item",
    R = (e) => e === "image" || e === "audio" || e === "video",
    ve = 650 * 1024,
    ee = { lines: 20, chars: 3e3 },
    Ve = 1,
    le = ["#0A0A0A", "#555553", "#8F8F8D", "#BDBDBB", "#DCDCDA", "#ECECEA"],
    te = (e) => `var(--split-${Math.min(e, le.length - 1)})`,
    Pe =
      '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
    L =
      '<svg class="chev" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    ne =
      '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M7.6 2.4l2 2M2 10l.5-2.3 5.6-5.6a1 1 0 0 1 1.4 0l.4.4a1 1 0 0 1 0 1.4L4.3 9.5 2 10z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>',
    I = c("#sr-status"),
    Be = c("#sr-alert"),
    U = (e) => {
      ((I.textContent = ""),
        requestAnimationFrame(() => {
          I.textContent = e;
        }));
    },
    mn = (e) => {
      ((Be.textContent = ""),
        requestAnimationFrame(() => {
          Be.textContent = e;
        }));
    },
    wt = () => {
      window.ScrollTrigger && requestAnimationFrame(() => window.ScrollTrigger.refresh());
    },
    Ke = () => {
      window.__lenis && window.__lenis.stop();
    },
    Je = () => {
      window.__lenis && window.__lenis.start();
    },
    Ge = c("#toast");
  let Lt;
  function xt(e) {
    ((Ge.textContent = e),
      Ge.classList.add("is-on"),
      clearTimeout(Lt),
      (Lt = setTimeout(() => Ge.classList.remove("is-on"), 1800)));
  }
  async function hn(e) {
    try {
      return (await navigator.clipboard.writeText(e), !0);
    } catch {
      const t = Object.assign(document.createElement("textarea"), { value: e });
      ((t.style.cssText = "position:fixed;opacity:0;left:0;top:0"), document.body.appendChild(t), t.select());
      let n = !1;
      try {
        n = document.execCommand("copy");
      } catch {
        n = !1;
      }
      return (t.remove(), n);
    }
  }
  function gn(e) {
    (e.classList.add("is-copied"),
      clearTimeout(e._copied),
      (e._copied = setTimeout(() => e.classList.remove("is-copied"), 1600)));
  }
  async function ce(e, t, n) {
    (await hn(t)) ? (gn(e), U(n)) : xt("Copy failed. Select the text instead.");
  }
  (u("[data-prompt]").forEach((e) => {
    e.textContent = Z[e.dataset.prompt] || X;
  }),
    u("[data-deeplink]").forEach((e) => {
      ((e.href = ye(e.dataset.deeplink, Z[e.dataset.promptKind] || X)),
        e.dataset.deeplink === "grok" && ((e.target = "_blank"), (e.rel = "noopener")));
    }),
    document.addEventListener("click", (e) => {
      const t = e.target.closest("[data-copy-prompt], [data-copy-active], [data-copy-text], .codeblock .copy");
      if (t) {
        if (t.hasAttribute("data-copy-prompt"))
          return t.matches(".split-btn__main, .nav__cta--copy")
            ? (ce(t, X, "Setup prompt copied"), xn(t))
            : (xt("Copied. Paste it into your agent."), ce(t, X, "Setup prompt copied"));
        if (t.hasAttribute("data-copy-active"))
          return ce(t, qe[t.dataset.copyActive].panel().textContent.trim(), "Code copied");
        if (t.hasAttribute("data-copy-text")) return ce(t, t.dataset.copyText, "Copied");
        ce(t, t.parentElement.querySelector("pre").textContent.trim(), "Copied");
      }
    }));
  const p = c("#install-pop");
  {
    const e = c("#connect .install").cloneNode(!0);
    (e.removeAttribute("data-rise"),
      e.classList.add("install--pop"),
      u("[id]", e).forEach((t) => {
        t.id = `pop-${t.id}`;
      }),
      ["aria-controls", "aria-labelledby"].forEach((t) =>
        u(`[${t}]`, e).forEach((n) => n.setAttribute(t, `pop-${n.getAttribute(t)}`)),
      ),
      u("[data-tabs]", e).forEach((t) => {
        t.dataset.tabs += "-pop";
      }),
      c(".install-pop__body", p).append(e));
  }
  const y = c("#ctoast");
  {
    const e = c("#connect .install").cloneNode(!0);
    (e.removeAttribute("data-rise"),
      e.classList.add("install--pop", "install--toast"),
      u("[id]", e).forEach((t) => {
        t.id = `ct-${t.id}`;
      }),
      ["aria-controls", "aria-labelledby"].forEach((t) =>
        u(`[${t}]`, e).forEach((n) => n.setAttribute(t, `ct-${n.getAttribute(t)}`)),
      ),
      u("[data-tabs]", e).forEach((t) => {
        t.dataset.tabs += "-ct";
      }),
      c(".ctoast__body", y).append(e));
  }
  u("[data-deeplink]", y).forEach((e) => {
    ((e.href = ye(e.dataset.deeplink, X)),
      e.dataset.deeplink === "grok" && ((e.target = "_blank"), (e.rel = "noopener")));
  });
  const qe = {};
  function Fe(e) {
    Object.values(qe).forEach((t) => {
      e.contains(t.list) && t.glide(!0);
    });
  }
  function yn(e, t, n, s) {
    return new Promise((a) => {
      if (E.matches || !e.offsetParent) return ((t.hidden = !0), (n.hidden = !1), Fe(n), s && s(), a());
      e.style.height = e.offsetHeight + "px";
      const i = t.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: "ease-out" });
      i.onfinish = () => {
        ((t.hidden = !0),
          (n.hidden = !1),
          Fe(n),
          s && s(),
          (e.style.height = n.offsetHeight + "px"),
          n.animate(
            [
              { opacity: 0, transform: "translateY(4px)" },
              { opacity: 1, transform: "none" },
            ],
            { duration: 220, delay: 60, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "backwards" },
          ),
          setTimeout(() => {
            ((e.style.height = ""), a());
          }, 320));
      };
    });
  }
  function vn(e) {
    u("[data-tabs]", e).forEach((t) => {
      if (t._tabs) return;
      t._tabs = !0;
      const n = u(':scope > [role="tab"]', t),
        s = n.map((v) => document.getElementById(v.getAttribute("aria-controls"))),
        a = s[0].parentElement,
        i = t.getAttribute("aria-orientation") === "vertical";
      n.forEach((v) => {
        v.dataset.label = v.textContent.trim();
        const T = v.querySelector("span");
        T && (T.dataset.label = T.textContent.trim());
      });
      let r = Math.max(
          0,
          n.findIndex((v) => v.getAttribute("aria-selected") === "true"),
        ),
        d = r,
        g = !1;
      const w = (v) => {
          const T = n[d];
          (v && t.classList.add("no-glide"),
            t.style.setProperty("--gx", T.offsetLeft + "px"),
            t.style.setProperty("--gs", String(T.offsetWidth / 100)),
            v && requestAnimationFrame(() => requestAnimationFrame(() => t.classList.remove("no-glide"))));
        },
        f = (v, T = r) => t.dispatchEvent(new CustomEvent(v, { bubbles: !0, detail: { index: T, panel: s[T] } }));
      async function b(v, T) {
        if (
          ((d = v),
          n.forEach((_, C) => {
            (_.setAttribute("aria-selected", String(C === v)), (_.tabIndex = C === v ? 0 : -1));
          }),
          w(),
          T && n[v].focus(),
          t.scrollWidth > t.clientWidth &&
            t.scrollTo({ left: n[v].offsetLeft - 16, behavior: E.matches ? "auto" : "smooth" }),
          !g)
        ) {
          for (g = !0; r !== d;) {
            const _ = d;
            (await yn(a, s[r], s[_], () => f("tabs:show", _)), (r = _));
          }
          ((g = !1), f("tabs:change"));
        }
      }
      (n.forEach((v, T) =>
        v.addEventListener("click", () => {
          if (T === d && !g) return f("tabs:reselect");
          b(T);
        }),
      ),
        t.addEventListener("keydown", (v) => {
          const T = i
            ? { ArrowDown: 1, ArrowUp: -1, ArrowRight: 1, ArrowLeft: -1, Home: "first", End: "last" }
            : { ArrowRight: 1, ArrowLeft: -1, Home: "first", End: "last" };
          if (!(v.key in T)) return;
          v.preventDefault();
          const _ = T[v.key],
            C = _ === "first" ? 0 : _ === "last" ? n.length - 1 : (d + _ + n.length) % n.length;
          b(C, !0);
        }),
        (qe[t.dataset.tabs] = { list: t, glide: w, panel: () => s[d] }));
    });
  }
  vn(document);
  const Qe = () => Object.values(qe).forEach((e) => e.glide(!0));
  (addEventListener("resize", Qe), (document.fonts ? document.fonts.ready : Promise.resolve()).then(Qe), Qe());
  function je(e) {
    if (!(!e.open || e.classList.contains("is-closing"))) {
      if (E.matches) {
        e.close();
        return;
      }
      (e.classList.add("is-closing"),
        clearTimeout(e._closeT),
        (e._closeT = setTimeout(() => {
          (e.classList.remove("is-closing"), e.open && e.close());
        }, 160)));
    }
  }
  function Et(e) {
    (e.addEventListener("cancel", (t) => {
      (t.preventDefault(), je(e));
    }),
      e.addEventListener("pointerdown", (t) => {
        e._down = t.target;
      }),
      e.addEventListener("click", (t) => {
        ((t.target === e && e._down === e) || t.target.closest("[data-close]")) && je(e);
      }));
  }
  const $t = [],
    Ze = () => $t.forEach((e) => e(!0));
  u("[data-split]").forEach((e) => {
    const t = c(".split-btn__main", e),
      n = c(".split-btn__more", e),
      s = c(".menu-pop", e);
    let a;
    const i = () => s.classList.contains("is-open"),
      r = (f) => H.matches && f.pointerType === "mouse";
    function d() {
      if (i() || p.open) return;
      (Ze(), (s.hidden = !1));
      const f = e.getBoundingClientRect();
      (s.classList.toggle("is-up", innerHeight - f.bottom < s.offsetHeight + 24 && f.top > s.offsetHeight + 84),
        requestAnimationFrame(() => s.classList.add("is-open")));
    }
    function g(f) {
      if ((clearTimeout(a), !!i())) {
        if (s.contains(document.activeElement)) {
          if (!f) return;
          t.focus({ preventScroll: !0 });
        }
        (s.classList.remove("is-open"),
          setTimeout(() => {
            i() || (s.hidden = !0);
          }, 200));
      }
    }
    $t.push(g);
    const w = (f, b) => {
      (clearTimeout(a), (a = setTimeout(f, b)));
    };
    (s.addEventListener("click", (f) => {
      (f.target.closest("a") && g(!0), f.target.closest("[data-install]") && (g(!0), En(n, f.detail === 0)));
    }),
      document.addEventListener("pointerdown", (f) => {
        i() && !e.contains(f.target) && g(!0);
      }),
      s.addEventListener("focusout", (f) => {
        !s.contains(f.relatedTarget) && !s.matches(":hover") && !t.matches(":hover") && g(!0);
      }),
      n.addEventListener("click", () => {
        if (i()) {
          (g(!0), n.setAttribute("aria-expanded", "false"));
          return;
        }
        (d(),
          n.setAttribute("aria-expanded", "true"),
          n.matches(":focus-visible") && requestAnimationFrame(() => c("a, button", s)?.focus()));
      }));
  });
  let N = null;
  function kt(e, t) {
    const n = e.closest(".split-btn").getBoundingClientRect();
    p.style.maxHeight = "";
    const s = p.offsetWidth,
      a = p.offsetHeight + 8,
      i = Math.max(16, (innerWidth - s) / 2),
      r = innerHeight - n.bottom - 16,
      d = n.top - 76,
      g = t - (n.bottom + scrollY) - 16;
    let w = !1,
      f = 0;
    a > r && (g >= a ? (f = a - r) : ((w = !0), a > d && (f = -Math.min(a - d, scrollY))));
    const b = w ? d - f : r + f;
    p.style.maxHeight = a > b ? `${Math.max(240, b - 8)}px` : "";
    const v = p.offsetHeight;
    return (
      p.classList.toggle("is-up", w),
      (p.style.left = `${Math.round(i + scrollX)}px`),
      (p.style.top = `${Math.round((w ? n.top - 8 - v : n.bottom + 8) + scrollY)}px`),
      (p.style.transformOrigin = `${Math.round(n.right - i - 28)}px ${w ? "100%" : "0"}`),
      f
    );
  }
  const bn = c(".install-pop__title", p),
    wn = 9e3,
    et = c(".ctoast__more", y),
    Ln = c(".ctoast__reveal", y);
  let de;
  function De() {
    (clearTimeout(de),
      y.classList.remove("is-timing"),
      !(
        y.hidden ||
        y.classList.contains("is-more") ||
        y.matches(":hover") ||
        y.contains(document.activeElement)
      ) && (y.offsetWidth, y.classList.add("is-timing"), (de = setTimeout(() => Oe(!1), wn))));
  }
  function tt(e) {
    (y.classList.toggle("is-more", e),
      et.setAttribute("aria-expanded", String(e)),
      Ln.classList.toggle("is-open", e),
      (c("span", et).textContent = e ? "Fewer options" : "More options"),
      e ? (clearTimeout(de), y.classList.remove("is-timing"), Fe(y)) : De());
  }
  function xn(e) {
    (B(!1), (y._trigger = e), clearTimeout(y._hideT), tt(!1));
    const t = !y.hidden && y.classList.contains("is-on");
    ((y.hidden = !1),
      t &&
        !E.matches &&
        y.animate(
          [
            { transform: "translateY(0) scale(1)" },
            { transform: "translateY(-3px) scale(1.01)" },
            { transform: "none" },
          ],
          { duration: 260, easing: "ease-out" },
        ),
      requestAnimationFrame(() => {
        (y.classList.add("is-on"), De());
      }));
  }
  function Oe(e) {
    if (y.hidden) return;
    (clearTimeout(de), y.classList.remove("is-on", "is-timing"));
    const t = y._trigger;
    (e && t && y.contains(document.activeElement) && t.focus({ preventScroll: !0 }),
      clearTimeout(y._hideT),
      (y._hideT = setTimeout(
        () => {
          y.classList.contains("is-on") || ((y.hidden = !0), tt(!1));
        },
        E.matches ? 0 : 200,
      )));
  }
  (et.addEventListener("click", () => tt(!y.classList.contains("is-more"))),
    y.addEventListener("click", (e) => {
      e.target.closest("[data-ct-close]")
        ? Oe(!0)
        : e.target.closest("[data-deeplink]") && setTimeout(() => Oe(!1), 0);
    }),
    y.addEventListener("keydown", (e) => {
      e.key === "Escape" && (e.stopPropagation(), Oe(!0));
    }),
    y.addEventListener("pointerenter", () => {
      (clearTimeout(de), y.classList.remove("is-timing"));
    }),
    y.addEventListener("pointerleave", () => setTimeout(De, 0)),
    y.addEventListener("focusin", () => {
      (clearTimeout(de), y.classList.remove("is-timing"));
    }),
    y.addEventListener("focusout", (e) => {
      y.contains(e.relatedTarget) || setTimeout(De, 0);
    }));
  function En(e, t, n = {}) {
    if (p.open && !p.classList.contains("is-closing")) {
      const i = N === e;
      if ((B(i), i)) return;
    }
    ((N = e),
      e.setAttribute("aria-expanded", "true"),
      p.classList.remove("is-closing"),
      p.classList.toggle("is-copied", !!n.copied),
      (bn.textContent = n.copied ? "Setup prompt copied" : "Install classifier.dev"));
    const s = K.matches || !!n.copied;
    if ((p.classList.toggle("is-sheet", s), clearTimeout(p._closeT), p.open && p.close(), s))
      (p.showModal(), document.documentElement.classList.add("is-locked"), Ke());
    else {
      const i = document.body.scrollHeight;
      ((p.style.visibility = "hidden"), (p.style.display = "flex"));
      const r = kt(e, i);
      ((p.style.display = ""), (p.style.visibility = ""));
      const d = scrollY;
      (p.setAttribute("open", ""),
        r &&
          (window.__lenis
            ? window.__lenis.scrollTo(d + r, { duration: 0.45 })
            : scrollTo({ top: d + r, behavior: E.matches ? "auto" : "smooth" })));
    }
    Fe(p);
    const a = c(t ? '[role="tab"][aria-selected="true"]' : ".install-pop__title", p);
    (a && a.focus({ preventScroll: !0 }), document.addEventListener("pointerdown", _t, !0));
  }
  function B(e) {
    if (!p.open || p.classList.contains("is-closing")) return;
    const t = N;
    ((N = null),
      t && t.setAttribute("aria-expanded", "false"),
      document.removeEventListener("pointerdown", _t, !0),
      document.documentElement.classList.remove("is-locked"),
      Je());
    const n = p.classList.contains("is-sheet");
    ((p._refocus = e && n ? t : null), je(p), e && t && !n && t.focus({ preventScroll: !0 }));
  }
  p.addEventListener("close", () => {
    p._refocus && (p._refocus.focus({ preventScroll: !0 }), (p._refocus = null));
  });
  function _t(e) {
    if (N && N.contains(e.target)) return;
    const t = p.getBoundingClientRect();
    (e.clientX >= t.left && e.clientX <= t.right && e.clientY >= t.top && e.clientY <= t.bottom) || B(!1);
  }
  p.addEventListener("cancel", (e) => {
    (e.preventDefault(), B(!0));
  });
  const $n =
      'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select, [tabindex]:not([tabindex="-1"])',
    Tt = (e) => u($n, e).filter((t) => t.getClientRects().length && getComputedStyle(t).visibility !== "hidden");
  function kn(e) {
    const t = Tt(document).filter((s) => !p.contains(s)),
      n = t[t.indexOf(e) + 1];
    n && n.focus();
  }
  (p.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      (e.preventDefault(), e.stopPropagation(), B(!0));
      return;
    }
    if (e.key !== "Tab" || p.classList.contains("is-sheet")) return;
    const t = Tt(p);
    if (!t.length) return;
    const n = document.activeElement;
    if (e.shiftKey && (n === t[0] || !t.includes(n))) (e.preventDefault(), B(!0));
    else if (!e.shiftKey && n === t[t.length - 1]) {
      e.preventDefault();
      const s = N;
      (B(!1), s && kn(s));
    }
  }),
    p.addEventListener("click", (e) => {
      e.target.closest("[data-close]") ? B(!0) : e.target.closest("[data-deeplink]") && setTimeout(() => B(!1), 0);
    }),
    K.addEventListener("change", () => B(!1)),
    addEventListener("resize", () => {
      if (p.open && !p.classList.contains("is-sheet") && N) {
        p.style.display = "none";
        const e = document.body.scrollHeight;
        ((p.style.display = ""), kt(N, e));
      }
    }),
    document.addEventListener("focusin", (e) => {
      !p.open ||
        p.classList.contains("is-sheet") ||
        p.classList.contains("is-closing") ||
        p.contains(e.target) ||
        e.target === N ||
        B(!1);
    }));
  const He = c("#nav"),
    At = () => {
      const e = Math.min(1, scrollY / 100),
        t = `blur(${(e * 14).toFixed(1)}px)`;
      ((He.style.backdropFilter = t), (He.style.webkitBackdropFilter = t));
      const n = document.documentElement.dataset.scheme === "dark" ? "0, 0, 0" : "255, 255, 255";
      He.style.backgroundColor = `rgba(${n}, ${(e * 0.78).toFixed(3)})`;
    };
  (addEventListener("scroll", At, { passive: !0 }),
    At(),
    new IntersectionObserver(
      ([e]) => He.classList.toggle("nav--cta", !e.isIntersecting && e.boundingClientRect.top < 100),
      { rootMargin: "-64px 0px 0px 0px" },
    ).observe(c(".hero__ctas")));
  const ue = c("#menu-btn"),
    D = c("#menu"),
    _n = () => {
      (clearTimeout(D._t),
        (D.hidden = !1),
        requestAnimationFrame(() => D.classList.add("is-open")),
        ue.setAttribute("aria-expanded", "true"));
    },
    be = (e) => {
      D.hidden ||
        (D.classList.remove("is-open"),
        ue.setAttribute("aria-expanded", "false"),
        clearTimeout(D._t),
        (D._t = setTimeout(() => {
          D.classList.contains("is-open") || (D.hidden = !0);
        }, 220)),
        e && ue.focus());
    };
  (ue.addEventListener("click", () => (ue.getAttribute("aria-expanded") === "true" ? be() : _n())),
    D.addEventListener("click", (e) => {
      e.target.closest("a") && be();
    }),
    document.addEventListener("keydown", (e) => {
      e.key === "Escape" && (p.open && B(!0), be(!0), Ze());
    }),
    document.addEventListener("pointerdown", (e) => {
      !D.hidden && !D.contains(e.target) && !ue.contains(e.target) && be();
    }),
    matchMedia("(min-width: 768px)").addEventListener("change", (e) => {
      e.matches && be();
    }),
    document.querySelectorAll(".input--video video").forEach((e) => {
      const t = e.closest(".input");
      (t.addEventListener("pointerenter", () => {
        E.matches || e.play().catch(() => {});
      }),
        t.addEventListener("pointerleave", () => {
          e.pause();
        }),
        !H.matches &&
          !E.matches &&
          new IntersectionObserver(
            ([n]) => {
              n.isIntersecting ? e.play().catch(() => {}) : e.pause();
            },
            { threshold: 0.6 },
          ).observe(e));
    }),
    u(".qa__q").forEach((e) =>
      e.addEventListener("click", () => {
        const t = e.closest(".qa"),
          n = !t.classList.contains("is-open");
        (n &&
          u(".qa.is-open").forEach((s) => {
            s !== t &&
              (s.classList.remove("is-open"), s.querySelector(".qa__q").setAttribute("aria-expanded", "false"));
          }),
          t.classList.toggle("is-open", n),
          e.setAttribute("aria-expanded", String(n)));
      }),
    ));
  function Tn(e, t) {
    return new Promise((n) => {
      if (E.matches || !e.offsetParent) return (t(), n());
      const s = e.offsetHeight;
      ((e.style.height = s + "px"), (e.style.overflow = "hidden"));
      const a = e.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 140,
        easing: "ease-out",
        fill: "forwards",
      });
      a.onfinish = () => {
        (t(), (e.style.height = "auto"));
        const i = e.offsetHeight;
        ((e.style.height = i + "px"),
          a.cancel(),
          e.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 220,
            delay: 60,
            easing: "cubic-bezier(0.2, 0, 0, 1)",
            fill: "backwards",
          }));
        const r = e.animate([{ height: s + "px" }, { height: i + "px" }], {
          duration: 320,
          easing: "cubic-bezier(0.2, 0, 0, 1)",
        });
        r.onfinish = () => {
          ((e.style.height = ""), (e.style.overflow = ""), n());
        };
      };
    });
  }
  const An = (e, t = 80) => {
      E.matches ||
        u(".bars__bar", e).forEach((n, s) =>
          n.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], {
            duration: 560,
            delay: t + s * 40,
            easing: "cubic-bezier(0.16, 1, 0.3, 1)",
            fill: "backwards",
          }),
        );
    },
    Mt = {
      news: {
        title: "Accuracy",
        body: "Accuracy of sorting news headlines into 4 topics.",
        label: "AG News accuracy",
        pct: !0,
        rows: [
          ["classifier.dev", "Fast mode", 87.7, !0],
          ["qwen3.7-flash", "reasoning LLM", 87.5],
          ["ling-3.0-flash", "fast LLM", 82],
          ["granite-4.0-h-micro", "small LLM", 63.2],
        ],
      },
      emotion: {
        title: "Accuracy",
        body: "Accuracy of sorting messages into 6 emotions, which blur into each other.",
        label: "Emotion accuracy",
        pct: !0,
        rows: [
          ["classifier.dev", "Fast mode", 60.5, !0],
          ["ling-3.0-flash", "fast LLM", 57],
          ["granite-4.0-h-micro", "small LLM", 52.5],
        ],
      },
      multi: {
        title: "F1 score",
        body: "How well it finds every label that fits each item, across 7 hand-written tasks with 12 to 50 labels.",
        label: "Multi-label F1 score",
        pct: !1,
        rows: [
          ["classifier.dev", "multi-label mode", 0.887, !0],
          ["ling-3.0-flash", "fast LLM", 0.799],
          ["mercury-2.5", "LLM", 0.797],
          ["granite-4.0-h-micro", "small LLM", 0.546],
        ],
      },
    };
  function Mn(e) {
    const t = Mt[e],
      n = (a) => (t.pct ? `${a.toFixed(1)}%` : a.toFixed(3)),
      s = (a) => (t.pct ? a / 100 : a);
    return `<p class="cell__body">${h(t.body)}</p>
      <div class="bars" role="img" aria-label="${h(t.label)}: ${h(t.rows.map((a) => `${a[0]} ${n(a[2])}`).join(", "))}">${t.rows.map((a) => `<div class="bars__row${a[3] ? " is-us" : ""}"><span class="bars__name">${h(a[0])}<small>${h(a[1])}</small></span><span class="bars__track"><span class="bars__bar" style="--v:${s(a[2])}"></span></span><span class="bars__num">${n(a[2])}</span></div>`).join("")}</div>`;
  }
  for (const chart of u("[data-trace-chart]")) {
    const buttons = u("button", chart);
    for (const button of buttons) {
      button.dataset.label = button.textContent.trim();
      button.addEventListener("click", () => {
        for (const item of buttons) {
          item.setAttribute("aria-pressed", String(item === button));
          document.getElementById(item.getAttribute("aria-controls")).hidden = item !== button;
        }
      });
    }
  }
  const Ct = c("[data-bench-set]"),
    Re = c("[data-bench-swap]"),
    Cn = c("[data-bench-title]");
  if (Ct && Re) {
    const e = u("button", Ct);
    e.forEach((a) => {
      a.dataset.label = a.textContent.trim();
    });
    let t = "news",
      n = "news",
      s = !1;
    e.forEach((a) =>
      a.addEventListener("click", async () => {
        if (((n = a.dataset.set), e.forEach((i) => i.setAttribute("aria-pressed", String(i === a))), !s)) {
          for (s = !0; t !== n;) {
            const i = n;
            (await Tn(Re, () => {
              ((Re.innerHTML = Mn(i)), (Cn.textContent = Mt[i].title), An(Re));
            }),
              (t = i));
          }
          ((s = !1), wt());
        }
      }),
    );
  }
  const o = {
      form: c("#composer"),
      top: c(".composer__top"),
      text: c("#text"),
      ph: c("#ph"),
      slot: c("#att-slot"),
      meta: c("#meta"),
      count: c("#count"),
      instrAdd: c("#instr-add"),
      instrReveal: c("#instr-reveal"),
      instr: c("#instr"),
      instrX: c("#instr-x"),
      labelsReveal: c("#labels-reveal"),
      labels: c("#labels"),
      input: c("#label-input"),
      classify: c("#classify"),
      hint: c("#hint"),
      file: c("#file"),
      logWrap: c("#log-wrap"),
      log: c("#log"),
    },
    l = {
      labels: [],
      att: null,
      instrOpen: !1,
      ex: null,
      busy: !1,
      seq: null,
      token: 0,
      runs: [],
      nextId: 1,
      preview: 0,
      skipAt: -1e9,
    },
    se = Symbol("skip");
  let M = null;
  let attachmentVersion = 0;
  const fe = (e) =>
      e
        .split(/\r?\n/)
        .map((t) => t.trim())
        .filter(Boolean),
    nt = () => (l.att ? l.att.items : fe(o.text.value)),
    we = () => (l.instrOpen ? o.instr.value.trim() : ""),
    St = (e) => e.length > ee.chars || fe(e).length > ee.lines,
    Le = () => JSON.stringify([attachmentVersion, nt().slice(0, 1e3), l.labels, we()]),
    Sn = c("#hint-wrap");
  function k(e, t) {
    ((o.hint.textContent = e || ""), Sn.classList.toggle("is-open", !!e), e && !t && U(e));
  }
  function ie() {
    ((o.text.style.height = "auto"), (o.text.style.height = Math.min(240, o.text.scrollHeight) + "px"));
  }
  function S() {
    const e = l.preview || nt().length,
      t = e > 0;
    (o.form.classList.toggle("has-input", t),
      (o.count.textContent = t ? (e > 1e3 ? `First 1,000 of ${F(e)} items` : l.att ? "" : A(e, "item")) : ""),
      (o.instrAdd.hidden = l.instrOpen),
      o.instrAdd.setAttribute("aria-expanded", String(l.instrOpen)),
      (o.meta.hidden = !t || (l.instrOpen && !o.count.textContent)),
      o.instrReveal.classList.toggle("is-open", l.instrOpen && t),
      o.labelsReveal.classList.toggle("is-open", t),
      (o.ph.hidden = !!l.att || o.text.value.length > 0),
      o.classify.setAttribute("aria-disabled", String(l.busy || !(t && l.labels.length >= 2))),
      (c("#label-sets").hidden = !t || l.labels.length > 0),
      Ie());
  }
  const pe = (e) =>
      `<svg class="ph__ico" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${e}</svg>`,
    st = [
      ["Paste any text, one item per line", pe('<path d="M3 4h10M3 8h10M3 12h6"/>')],
      [
        "Drop in a photo",
        pe(
          '<rect x="2" y="3" width="12" height="10" rx="2"/><circle cx="6" cy="6.5" r="1.2"/><path d="M2.5 11.5l3.5-3 2.5 2 2-1.5 3 2.5"/>',
        ),
      ],
      ["Drop in a voicemail", pe('<path d="M2.5 7v2M5 5v6M7.5 3v10M10 5.5v5M12.5 7v2"/>')],
      [
        "Paste a CSV",
        pe('<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M2 6.5h12M2 10h12M6.5 3v10"/>'),
      ],
      [
        "Drop in a screen recording",
        pe('<rect x="2" y="3" width="12" height="10" rx="2"/><path d="M6.5 6v4l3.5-2z" fill="currentColor"/>'),
      ],
      [
        "Paste log lines",
        pe('<rect x="2" y="3" width="12" height="10" rx="2"/><path d="M5 6.5l2 1.5-2 1.5M8.5 10h2.5"/>'),
      ],
    ],
    Pt = ([e, t]) => `${t}<span>${e}</span>`;
  let it = 0;
  c(".ph__line", o.ph).innerHTML = Pt(st[0]);
  let xe = null,
    Bt = !0;
  function Ie() {
    const e = !E.matches && Bt && !o.ph.hidden && document.activeElement !== o.text;
    (e && !xe && (xe = setInterval(Pn, 2600)), !e && xe && (clearInterval(xe), (xe = null)));
  }
  function Pn() {
    if (document.hidden) return;
    const e = u(".ph__line", o.ph),
      t = e[e.length - 1];
    (e.slice(0, -1).forEach((s) => s.remove()), (it = (it + 1) % st.length));
    const n = document.createElement("span");
    ((n.className = "ph__line"),
      (n.innerHTML = Pt(st[it])),
      o.ph.append(n),
      (t.animate(
        [
          { transform: "none", opacity: 1 },
          { transform: "translateY(-24px)", opacity: 0 },
        ],
        { duration: 240, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" },
      ).onfinish = () => t.remove()),
      n.animate(
        [
          { transform: "translateY(24px)", opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 380, delay: 80, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" },
      ));
  }
  (new IntersectionObserver(([e]) => {
    ((Bt = e.isIntersecting), Ie());
  }).observe(o.form),
    o.text.addEventListener("focus", Ie),
    o.text.addEventListener("blur", Ie));
  function ae(e, t = {}) {
    attachmentVersion++;
    ((l.att = e),
      (l.ex = e.ex || null),
      e.ex || u(".file").forEach((r) => r.classList.remove("is-active")),
      (o.text.value = ""),
      ie(),
      (o.text.hidden = !0));
    const n = e.items.length,
      s = A(n, j(e.kind)),
      a = R(e.kind) ? (e.ex ? s : re(e.bytes)) : `${s}, ${re(e.bytes)}`;
    ((o.slot.innerHTML = `<div class="att${t.adding ? " is-adding" : ""}"><button type="button" class="att__main" aria-haspopup="dialog" aria-label="Preview ${h(e.name)}, ${s}">${jt(e, "att__icon")}<span class="att__text"><span class="att__name">${h(e.name)}</span><span class="att__meta"><span class="att__adding">Adding\u2026</span><span class="att__done">${a}</span></span></span></button><button type="button" class="x" aria-label="Remove ${h(e.name)}">${Pe}</button></div>`),
      (o.slot.hidden = !1));
    const i = c(".att", o.slot);
    return (
      c(".att__main", i).addEventListener("click", (r) => qn(e, r.currentTarget)),
      c(".x", i).addEventListener("click", () => {
        (qt(!0), U(`Removed ${e.name}.`));
      }),
      t.animate &&
        !E.matches &&
        i.animate(
          [
            { opacity: 0, transform: "scale(0.96)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 240, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
        ),
      (o.ph.hidden = !0),
      t.sync !== !1 && S(),
      i
    );
  }
  function qt(e) {
    attachmentVersion++;
    ((l.att = null),
      (l.ex = null),
      u(".file").forEach((t) => t.classList.remove("is-active")),
      (o.slot.hidden = !0),
      (o.slot.innerHTML = ""),
      (o.text.hidden = !1),
      S(),
      e && o.text.focus());
  }
  const Ft = (e, t = "Pasted text") => ({
      name: t,
      text: e,
      items: fe(e),
      bytes: new Blob([e]).size,
      kind: "text",
    }),
    at = (e) => ({
      name: e.file,
      text: e.raw || "",
      items: e.items,
      bytes: e.raw ? new Blob([e.raw]).size : 0,
      ex: e,
      kind: e.kind || "text",
      media: e.media || null,
    }),
    ot = (e, t, n) => {
      const s = e.length,
        a = t / s;
      return `<svg width="${t}" height="${n}" viewBox="0 0 ${t} ${n}" aria-hidden="true">${e
        .map((i, r) => {
          const d = Math.max(2, i * n);
          return `<rect x="${(r * a).toFixed(1)}" y="${((n - d) / 2).toFixed(1)}" width="${Math.max(1, a - 1.5).toFixed(1)}" height="${d.toFixed(1)}" rx="0.75"/>`;
        })
        .join("")}</svg>`;
    },
    Bn = [0.3, 0.6, 0.9, 0.5, 1, 0.7, 0.4, 0.8, 0.55, 0.3];
  function jt(e, t) {
    const n = e.media;
    return e.kind === "image" && n
      ? `<span class="${t} ${t}--image" aria-hidden="true">${n
          .slice(0, 3)
          .map((s) => `<img src="${h(s.thumb || s.src)}" alt="">`)
          .join("")}</span>`
      : e.kind === "video" && n
        ? `<span class="${t} ${t}--video" aria-hidden="true">${n[0].poster ? `<img src="${h(n[0].poster)}" alt="">` : ""}<i></i></span>`
        : e.kind === "audio"
          ? `<span class="${t} ${t}--audio" aria-hidden="true">${ot(Bn, 18, 12)}</span>`
          : `<span class="${t}" aria-hidden="true"></span>`;
  }
  const J = c("#preview");
  Et(J);
  function qn(e, t) {
    if (e.ex) return bt(e.ex, t);
    if (R(e.kind)) return bt({ file: e.name, kind: e.kind, items: e.items, media: e.media, own: !0 }, t);
    ((c("#preview-name").textContent = e.name),
      (c("#preview-meta").textContent = `${A(e.items.length, "item")}, ${re(e.bytes)}`));
    const n = e.text.split(`
`),
      s = c("#preview-body");
    ((s.textContent =
      n.length > 2e3
        ? `${n.slice(0, 2e3).join(`
`)}

${F(n.length - 2e3)} more lines`
        : e.text),
      (J._opener = t),
      J.open || J.showModal(),
      (s.scrollTop = 0),
      Ke());
  }
  J.addEventListener("close", () => {
    (Je(), J._opener && document.contains(J._opener) && J._opener.focus());
  });
  function Dt(e) {
    const t = document.createElement("span");
    t.className = "chip";
    const n = document.createElement("span");
    ((n.className = "chip__t"), (n.textContent = e), t.append(n));
    const s = document.createElement("button");
    return (
      (s.type = "button"),
      (s.className = "x"),
      s.setAttribute("aria-label", `Remove label ${e}`),
      (s.innerHTML = Pe),
      s.addEventListener("click", () => {
        (Ot(e), o.input.focus());
      }),
      t.append(s),
      (t.dataset.label = e),
      t
    );
  }
  function Ne(e) {
    const t = e.trim().replace(/\s+/g, " ");
    if (!t) return !1;
    if (l.labels.some((s) => s.toLowerCase() === t.toLowerCase())) return "dup";
    if (l.labels.length >= 100) return "max";
    const n = l.labels.findIndex((s) => s.toLowerCase() === "none of these");
    return (
      n >= 0 && t.toLowerCase() !== "none of these"
        ? (l.labels.splice(n, 0, t), o.labels.insertBefore(Dt(t), u(".chip", o.labels)[n]))
        : (l.labels.push(t), o.labels.insertBefore(Dt(t), o.input)),
      (o.input.placeholder = l.labels.length > 1 ? "Add a label" : "Add a label, e.g. billing"),
      S(),
      !0
    );
  }
  function ze(e) {
    let t = !1;
    const n = [];
    let s = !1;
    (e.split(/[,\n]/).forEach((a) => {
      const i = Ne(a);
      i === !0 ? (t = !0) : i === "dup" ? n.push(a.trim()) : i === "max" && (s = !0);
    }),
      s ? k("One call takes up to 100 labels.") : n.length ? k(`Already added: ${n.join(", ")}.`) : t && k(""),
      t && l.ex && !It() && (l.ex = null));
  }
  function Ot(e) {
    l.labels = l.labels.filter((n) => n !== e);
    const t = u(".chip", o.labels).find((n) => n.dataset.label === e);
    (t && t.remove(),
      (o.input.placeholder = l.labels.length > 1 ? "Add a label" : "Add a label, e.g. billing"),
      S());
  }
  function Ee(e) {
    (u(".chip", o.labels).forEach((t) => t.remove()), (l.labels = []), e.forEach(Ne), S());
  }
  c("#label-sets").addEventListener("click", (e) => {
    const t = e.target.closest("[data-set]");
    t && (Ee(t.dataset.set.split(",")), o.classify.focus());
  });
  const rt = (e) => e.isComposing || e.keyCode === 229;
  (o.input.addEventListener("keydown", (e) => {
    if (!rt(e))
      if (e.key === "Enter" || e.key === ",") {
        e.preventDefault();
        const t = o.input.value.trim();
        t ? (ze(t), (o.input.value = "")) : e.key === "Enter" && We();
      } else e.key === "Backspace" && !o.input.value && l.labels.length && Ot(l.labels[l.labels.length - 1]);
  }),
    o.input.addEventListener("paste", (e) => {
      const t = (e.clipboardData || window.clipboardData).getData("text");
      /[,\n]/.test(t) && (e.preventDefault(), ze(t));
    }),
    o.input.addEventListener("blur", () => {
      if (l.seq) return;
      const e = o.input.value.trim();
      e && (ze(e), (o.input.value = ""));
    }),
    o.labels.addEventListener("click", (e) => {
      e.target === o.labels && o.input.focus();
    }),
    o.instrAdd.addEventListener("click", () => {
      ((l.instrOpen = !0), S(), requestAnimationFrame(() => o.instr.focus()));
    }),
    o.instrX.addEventListener("click", () => {
      ((l.instrOpen = !1), (o.instr.value = ""), S(), requestAnimationFrame(() => o.instrAdd.focus()));
    }),
    o.instr.addEventListener("keydown", (e) => {
      e.key === "Enter" && !rt(e) && (e.preventDefault(), We());
    }),
    o.text.addEventListener("input", () => {
      (S(), ie(), o.hint.textContent && k(""));
    }),
    o.text.addEventListener("keydown", (e) => {
      e.key === "Enter" && (e.metaKey || e.ctrlKey) && !rt(e) && (e.preventDefault(), We());
    }),
    o.text.addEventListener("paste", (e) => {
      const t = (e.clipboardData || window.clipboardData).getData("text");
      if (!t) return;
      me();
      const n = o.text.value,
        s = n.slice(0, o.text.selectionStart) + t + n.slice(o.text.selectionEnd);
      St(s) &&
        (e.preventDefault(),
        ae(Ft(s), { animate: !0 }),
        k(""),
        U(`Pasted ${A(fe(s).length, "item")}. Add labels next.`),
        requestAnimationFrame(() => o.input.focus()));
    }),
    o.form.addEventListener("submit", (e) => {
      (e.preventDefault(), We());
    }));
  const Ht = (e) => !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
  (addEventListener("dragover", (e) => {
    Ht(e) && e.preventDefault();
  }),
    addEventListener("drop", (e) => {
      Ht(e) && !o.form.contains(e.target) && e.preventDefault();
    }),
    o.form.addEventListener("dragover", (e) => {
      (e.preventDefault(), (e.dataTransfer.dropEffect = "copy"), q("drop"));
    }),
    o.form.addEventListener("dragleave", (e) => {
      o.form.contains(e.relatedTarget) || q(!1);
    }),
    o.form.addEventListener("drop", (e) => {
      (e.preventDefault(), q(!1));
      const t = e.dataTransfer.getData("text/x-classifier-example");
      if (t) return ge(t, null);
      const n = e.dataTransfer.files && e.dataTransfer.files[0];
      if (n) return Rt(n);
      const s = e.dataTransfer.getData("text/plain");
      s &&
        (me(),
        St(s)
          ? (ae(Ft(s, "Dropped text"), { animate: !0 }), requestAnimationFrame(() => o.input.focus()))
          : (l.att && qt(!1), (o.text.value = s), S(), ie()));
    }),
    c("#attach").addEventListener("click", () => o.file.click()),
    o.file.addEventListener("change", () => {
      (o.file.files[0] && Rt(o.file.files[0]), (o.file.value = ""));
    }));
  function Fn(e) {
    const t = [];
    let n = [],
      s = "",
      a = !1;
    for (let i = 0; i < e.length; i++) {
      const r = e[i];
      a
        ? r === '"' && e[i + 1] === '"'
          ? ((s += '"'), i++)
          : r === '"'
            ? (a = !1)
            : (s += r)
        : r === '"'
          ? (a = !0)
          : r === ","
            ? (n.push(s), (s = ""))
            : r ===
                  `
` || r === "\r"
              ? (r === "\r" &&
                  e[i + 1] ===
                    `
` &&
                  i++,
                n.push(s),
                t.push(n),
                (n = []),
                (s = ""))
              : (s += r);
    }
    return ((s || n.length) && (n.push(s), t.push(n)), t.filter((i) => i.some((r) => r.trim())));
  }
  function jn(e) {
    const t = Fn(e);
    if (t.length < 2) return [];
    const n = t.slice(1),
      s = Math.max(...t.map((r) => r.length));
    let a = 0,
      i = -1;
    for (let r = 0; r < s; r++) {
      const d = n.reduce((g, w) => g + (w[r] || "").length, 0);
      d > i && ((a = r), (i = d));
    }
    return n.map((r) => (r[a] || "").trim()).filter(Boolean);
  }
  function Rt(e) {
    me();
    const selection = ++attachmentVersion;
    const aliases = { "audio/x-wav": "audio/wav", "audio/x-m4a": "audio/mp4", "audio/mp3": "audio/mpeg" };
    if (aliases[e.type]) e = new File([e], e.name, { type: aliases[e.type] });
    const t = (/^(image|audio|video)\//.exec(e.type) || [])[1];
    if (t) {
      if (t === "image" && !/^image\/(png|jpeg|webp)$/.test(e.type))
        return k("Photos go in as PNG, JPEG or WebP.");
      if (t === "audio" && !/^audio\/(wav|mpeg|mp4|webm)$/.test(e.type))
        return k("Choose WAV, MP3, M4A or WebM audio.");
      if (t === "video" && !/^video\/(mp4|webm)$/.test(e.type))
        return k("Choose an MP4 or WebM video.");
      if (e.size > ve)
        return k(`${e.name} is over 650 KB, the most one request can carry. Try a smaller or shorter file.`);
      const s = URL.createObjectURL(e);
      (ae(
        {
          name: e.name,
          text: "",
          items: [e.name],
          bytes: e.size,
          kind: t,
          file: e,
          media: [{ src: s, thumb: s }],
        },
        { animate: !0 },
      ),
        k(""),
        U(`Attached ${e.name}. Add labels next.`),
        requestAnimationFrame(() => o.input.focus()));
      return;
    }
    if (!(/^text\//.test(e.type) || /json|csv/.test(e.type) || /\.(txt|csv|tsv|json|md|log)$/i.test(e.name)))
      return k("This demo takes .txt, .csv or .json files.");
    if (e.size > 2e6) return k("That file is over 2 MB. Paste the first 1,000 lines instead.");
    e.text()
      .then((s) => {
        if (selection !== attachmentVersion) return;
        if (s.includes("\0")) return k("That file isn't plain text. Try a .txt, .csv or .json file.");
        let a = fe(s);
        if (/\.json$/i.test(e.name))
          try {
            const i = JSON.parse(s);
            a = (Array.isArray(i) ? i : Object.values(i).find(Array.isArray) || [])
              .map((d) =>
                typeof d == "string"
                  ? d
                  : d && typeof d == "object"
                    ? Object.values(d)
                        .filter((g) => typeof g == "string")
                        .join(". ")
                    : "",
              )
              .filter(Boolean);
          } catch {}
        else /\.csv$/i.test(e.name) && (a = jn(s));
        if (!a.length) return k(`${e.name} has nothing to classify. Try a file with one item per line.`);
        (ae({ name: e.name, text: s, items: a, bytes: e.size }, { animate: !0 }),
          k(""),
          U(`Attached ${e.name}, ${A(a.length, "item")}. Add labels next.`),
          requestAnimationFrame(() => o.input.focus()));
      })
      .catch(() => selection === attachmentVersion && k("Couldn't read that file."));
  }
  function me() {
    l.seq && ((l.preview = 0), l.token++, l.seq.skip(), (l.seq = null), ft(), _e(), O(!1), $e());
  }
  function It() {
    const e = l.ex;
    return (
      !!e &&
      !!l.att &&
      l.att.ex === e &&
      l.labels.join(`
`) ===
        e.labels.join(`
`) &&
      we() === (e.instructions || "")
    );
  }
  function O(e) {
    ((l.busy = e),
      o.classify.classList.toggle("is-busy", e),
      e
        ? (o.classify.setAttribute("aria-label", "Classifying"), U("Classifying."))
        : o.classify.removeAttribute("aria-label"),
      S());
  }
  function $e(e = {}) {
    attachmentVersion++;
    ((o.top.style.height = ""),
      o.text.getAnimations().forEach((t) => t.cancel()),
      l.att && ((l.att = null), (o.slot.hidden = !0), (o.slot.innerHTML = ""), (o.text.hidden = !1)),
      (l.ex = null),
      u(".file").forEach((t) => t.classList.remove("is-active")),
      (o.text.value = ""),
      ie(),
      (o.input.value = ""),
      e.keepLabels || (Ee([]), (l.instrOpen = !1), (o.instr.value = "")),
      S());
  }
  async function We() {
    if (l.busy || performance.now() - l.skipAt < 500) return;
    const e = o.input.value.trim();
    e && (ze(e), (o.input.value = ""));
    const t = nt().slice(0, 1e3);
    if (!t.length) {
      (k("Paste some text first, one item per line."), o.text.focus());
      return;
    }
    if (l.labels.length < 2) {
      (k("Add at least two labels. Press Enter after each one."), o.input.focus());
      return;
    }
    if ((k(""), l.ex && It())) return an(l.ex, ++l.token);
    if (l.att && l.att.file && R(l.att.kind)) return On(l.att);
    if (l.att && R(l.att.kind)) {
      k(`This example replays a recorded call. Drop in your own ${j(l.att.kind)} to try new labels.`);
      return;
    }
    Hn(t);
  }
  const Dn = (e) =>
    new Promise((t, n) => {
      const s = new FileReader();
      ((s.onload = () => t(s.result)), (s.onerror = n), s.readAsDataURL(e));
    });
  async function On(e) {
    const instructions = we();
    const t = l.labels.slice(),
      n = Le();
    O(!0);
    const s = performance.now();
    M = new AbortController();
    const a = M;
    try {
      const i = await Dn(e.file),
        r = e.kind === "image",
        d = instructions || "Which label fits best?",
        g = {
          model: "gemini-decision-2",
          [r ? "images" : "media"]: [i],
          state: "",
          questions: {
            label: { type: "choice", instructions: d, criteria: Object.fromEntries(t.map((_) => [_, null])) },
          },
        },
        w = await fetch(`${Y}/v1/systemone`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(g),
          signal: a.signal,
        }),
        f = Math.round(performance.now() - s);
      if (!w.ok) {
        const _ = await w.json().catch(() => ({}));
        throw Object.assign(new Error(_.error || `classifier.dev answered ${w.status}`), {
          status: w.status,
          retry: w.headers.get("Retry-After"),
        });
      }
      const b = await w.json().catch(() => ({})),
        v = b.answers && b.answers.label;
      if (!v) throw new Error(b.error || "classifier.dev answered without a label. Try again.");
      if (M !== a) return;
      ((M = null), O(!1));
      const T = lt({
        name: e.name,
        kind: e.kind,
        att: e,
        items: e.items,
        meta: null,
        media: e.media,
        labels: t,
        instructions,
        abstained: v.abstained === true,
        results: [v.abstained ? [null, null] : [v.choice ?? null, v.confidence ?? null]],
        ms: f,
        ex: null,
      });
      await ct(T, n);
    } catch (i) {
      i.name !== "AbortError" && M === a && Nt(i);
    } finally {
      M === a && ((M = null), O(!1));
    }
  }
  async function Hn(e) {
    const t = l.labels.slice(),
      n = we(),
      s = l.att,
      a = Le();
    O(!0);
    const i = { inputs: e, labels: t, share_data: !1 };
    n && (i.instructions = n);
    const r = performance.now();
    M = new AbortController();
    const d = M;
    try {
      const g = await fetch(Y, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(i),
          signal: d.signal,
        }),
        w = Math.round(performance.now() - r);
      if (!g.ok) {
        const v = await g.json().catch(() => ({}));
        throw Object.assign(new Error(v.error || `classifier.dev answered ${g.status}`), {
          status: g.status,
          retry: g.headers.get("Retry-After"),
        });
      }
      let f;
      try {
        f = await g.json();
      } catch {
        throw new Error("classifier.dev sent a response this page couldn't read. Try again.");
      }
      if (!Array.isArray(f.results))
        throw new Error(f.error || "classifier.dev answered without any results. Try again.");
      if (M !== d) return;
      ((M = null), O(!1));
      const b = lt({
        name: s ? s.name : e[0],
        kind: s ? "file" : "text",
        att: s,
        items: e,
        meta: null,
        labels: t,
        instructions: n,
        results: f.results.map((v) => [v.label ?? null, v.confidence ?? null]),
        ms: w,
        ex: null,
      });
      await ct(b, a);
    } catch (g) {
      g.name !== "AbortError" && M === d && Nt(g);
    } finally {
      M === d && ((M = null), O(!1));
    }
  }
  function Rn(e) {
    const t = Number(e);
    if (e && Number.isFinite(t)) return ` Try again in ${A(Math.max(1, Math.round(t)), "second")}.`;
    const n = e ? Date.parse(e) : NaN;
    return Number.isNaN(n)
      ? " Try again in a minute."
      : ` Try again in ${A(Math.max(1, Math.round((n - Date.now()) / 1e3)), "second")}.`;
  }
  function Nt(e) {
    let t = e.message;
    (e.status === 429
      ? (t = `The free limit for this connection is used up for now.${Rn(e.retry)}`)
      : e instanceof TypeError
        ? (t = "Couldn't reach classifier.dev. Check your connection and try again.")
        : e.status >= 500 && (t = `classifier.dev had a problem answering (${e.status}). Try again in a moment.`),
      k(t, !0),
      mn(t));
  }
  function In(e, t) {
    const n = e.map((i) => (i / t) * 100),
      s = n.map(Math.floor);
    let a = Math.round(n.reduce((i, r) => i + r, 0)) - s.reduce((i, r) => i + r, 0);
    return (
      n
        .map((i, r) => [i - s[r], r])
        .sort((i, r) => r[0] - i[0])
        .forEach(([, i]) => {
          a > 0 && e[i] && ((s[i] += 1), (a -= 1));
        }),
      s.map((i, r) => (e[r] && i === 0 ? "<1%" : `${i}%`))
    );
  }
  function lt(e) {
    const t = e.labels.map((n) => e.results.filter((s) => s[0] === n).length);
    return { id: l.nextId++, ...e, counts: t, pcts: In(t, e.items.length) };
  }
  const zt = (e) =>
      lt({
        name: e.file,
        kind: e.kind || "file",
        att: at(e),
        items: e.items,
        meta: e.meta || null,
        media: e.media || null,
        labels: e.labels.slice(),
        instructions: e.instructions || "",
        results: e.rec.results,
        ms: e.rec.illustrative ? null : e.rec.ms,
        ex: e,
      }),
    Wt = (e) => {
      const t = e.closest(".run");
      return t && l.runs.find((n) => n.id === Number(t.dataset.run));
    };
  function Nn(e) {
    const t = e.items.length,
      n = e.labels,
      s = R(e.kind)
        ? jt({ kind: e.kind, media: e.media }, `run__icon run__icon--${e.kind}`)
        : `<span class="run__icon run__icon--${e.kind}" aria-hidden="true"></span>`,
      a = e.abstained ? "No answer" : n
        .map((i, r) => (e.counts[r] ? `${i} ${e.pcts[r]}` : ""))
        .filter(Boolean)
        .join(", ");
    return `<button type="button" class="run__card" aria-haspopup="dialog" aria-label="${h(`${e.name}, ${A(t, j(e.kind))}: ${a}. See every answer`)}">
        <span class="run__head">
          ${s}
          <span class="run__name">${h(e.name)}</span>
          <span class="run__meta">${e.abstained ? "No answer" : A(t, j(e.kind))}${e.ex?.rec.illustrative ? " \xB7 example scores" : e.ms == null ? "" : ` \xB7 ${Ce(e.ms)}`}</span>
          <span class="run__open">See all<svg class="i" aria-hidden="true"><use href="#i-arrow-up-right"/></svg></span>
        </span>
        <span class="parts" aria-hidden="true">${n.map((i, r) => (e.counts[r] ? `<span class="part" style="--n:${e.counts[r]};--c:${te(r)}" data-part="${r}"><i class="part__bar"></i><span class="part__name"></span></span>` : "")).join("")}</span>
        <span class="parts-legend" aria-hidden="true" hidden>${n.map((i, r) => (e.counts[r] ? `<span><i class="sw" style="--c:${te(r)}"></i><b>${h(i)}</b>${e.pcts[r]}</span>` : "")).join("")}</span>
      </button>`;
  }
  function Yt(e, t = {}) {
    l.runs.unshift(e);
    const n = document.createElement("li");
    ((n.className = "run is-open"),
      (n.dataset.run = e.id),
      (n.innerHTML = Nn(e)),
      t.hideHead && n.classList.add("is-landing"));
    const s = o.logWrap.hidden,
      a = s ? 0 : o.logWrap.offsetHeight;
    for (o.log.prepend(n), o.logWrap.hidden = !1, Ut(n); l.runs.length > Ve;) {
      const i = l.runs.pop(),
        r = o.log.querySelector(`[data-run="${i.id}"]`);
      r && r.remove();
    }
    if (!E.matches) {
      const i = o.logWrap,
        r = i.offsetHeight;
      ((i.style.overflow = "hidden"),
        (i.animate(
          [
            { height: `${a}px`, opacity: s ? 0 : 1 },
            { height: `${r}px`, opacity: 1 },
          ],
          { duration: 380, easing: "cubic-bezier(0.2, 0, 0, 1)" },
        ).onfinish = () => {
          i.style.overflow = "";
        }),
        s ||
          n.animate(
            [
              { opacity: 0, transform: "translateY(6px)" },
              { opacity: 1, transform: "none" },
            ],
            { duration: 320, delay: 60, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" },
          ),
        u(".part__bar", n).forEach((d, g) =>
          d.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], {
            duration: 560,
            delay: 180 + g * 60,
            easing: "cubic-bezier(0.16, 1, 0.3, 1)",
            fill: "backwards",
          }),
        ),
        u(".part__name, .parts-legend", n).forEach((d) =>
          d.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 300,
            delay: 420,
            easing: "ease-out",
            fill: "backwards",
          }),
        ));
    }
    return (U(e.abstained ? `${e.name}: No answer` : `${e.name}: ${A(e.items.length, j(e.kind))} sorted into ${e.labels.length} labels.`), wt(), n);
  }
  async function ct(e, t) {
    const n = l.token,
      a = Le() === t && l.att ? c(".att", o.slot) : null,
      i = Yt(e, { hideHead: !!a && !E.matches });
    (a &&
      !E.matches &&
      (await zn(a, c(".run__head", i)),
      i.classList.remove("is-landing"),
      u(".run__name, .run__meta, .run__time", i).forEach((r) =>
        r.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" }),
      )),
      n === l.token && Le() === t
        ? $e({ keepLabels: !e.ex })
        : a && document.contains(a) && (a.style.visibility = ""),
      n === l.token && Wn(i));
  }
  function zn(e, t) {
    return new Promise((n) => {
      const s = e.getBoundingClientRect(),
        a = c(".run__icon", t).getBoundingClientRect();
      if (!s.width || !a.width) return n();
      const i = e.cloneNode(!0);
      (i.classList.add("flyer", "flyer--att"),
        Object.assign(i.style, { width: `${s.width}px`, height: `${s.height}px` }),
        document.body.append(i),
        (e.style.visibility = "hidden"));
      const r = a.height / s.height,
        d = i.animate(
          [
            { transform: `translate(${s.left}px, ${s.top}px)` },
            { transform: `translate(${a.left - 7 * r}px, ${a.top}px) scale(${r})` },
          ],
          { duration: $.fly, easing: "cubic-bezier(0.5, 0, 0.15, 1)", fill: "forwards" },
        );
      ((d.onfinish = () => {
        (i.remove(), n());
      }),
        (d.oncancel = () => {
          (i.remove(), n());
        }));
    });
  }
  function Wn(e) {
    if (l.noScroll) return;
    const t = e.getBoundingClientRect();
    if (t.top < innerHeight - 160) return;
    const n = scrollY + t.top - innerHeight * 0.45;
    window.__lenis
      ? window.__lenis.scrollTo(n, { duration: 0.6 })
      : scrollTo({ top: n, behavior: E.matches ? "auto" : "smooth" });
  }
  const Xt = document.createElement("canvas").getContext("2d");
  function dt(e, t, n) {
    const s = getComputedStyle(t);
    return ((Xt.font = `${n || s.fontWeight} ${s.fontSize} ${s.fontFamily}`), Xt.measureText(e).width);
  }
  function Ut(e) {
    const t = Wt(e);
    if (!t || !e.classList.contains("is-open")) return;
    const n = u(".part", e),
      s = c(".parts-legend", e);
    if (!n.length || !s || !n[0].clientWidth) return;
    const a = n.every((i) => {
      const r = Number(i.dataset.part),
        d = c(".part__name", i);
      return dt(t.labels[r], d, 500) + 5 + dt(t.pcts[r], d) <= i.clientWidth - 4;
    });
    (n.forEach((i) => {
      const r = Number(i.dataset.part);
      c(".part__name", i).innerHTML = a ? `<b>${h(t.labels[r])}</b>${t.pcts[r]}` : "";
    }),
      (s.hidden = a),
      e.classList.toggle("has-legend", !a));
  }
  let Vt;
  (addEventListener("resize", () => {
    (clearTimeout(Vt), (Vt = setTimeout(() => u(".run.is-open", o.log).forEach(Ut), 120)));
  }),
    o.log.addEventListener("click", (e) => {
      const t = e.target.closest(".run__card"),
        n = t && Wt(t);
      n && Vn(n, null, t);
    }));
  function Yn(e) {
    (me(),
      l.token++,
      $e(),
      e.att
        ? ae(e.att, { animate: !0 })
        : ((o.text.value = e.items.join(`
`)),
          ie()),
      Ee(e.labels),
      (l.instrOpen = !!e.instructions),
      (o.instr.value = e.instructions || ""),
      e.ex && (l.ex = e.ex),
      S(),
      ie(),
      k(""));
    const t = o.form.getBoundingClientRect();
    if (t.top < 64 || t.bottom > innerHeight) {
      const n = Math.max(0, scrollY + t.top - 120);
      window.__lenis
        ? window.__lenis.scrollTo(n, { duration: 0.5 })
        : scrollTo({ top: n, behavior: E.matches ? "auto" : "smooth" });
    }
    (o.input.focus({ preventScroll: !0 }),
      U(`${e.name} is back in the box. Change the labels or text, then classify.`));
  }
  const z = c("#sheet"),
    Kt = c("#sheet-rows"),
    Ye = c("#sheet-tabs"),
    P = { run: null, filter: null };
  Et(z);
  const Xe = (e) => `${Math.floor(e / 60)}:${String(Math.round(e % 60)).padStart(2, "0")}`;
  function Xn(e, t) {
    const [n, s] = e.results[t],
      a = s == null || s < 0.7,
      i = e.media && e.media[t];
    let r = e.meta ? `<small>${h(e.meta[t])}</small>` : "",
      d = "";
    return (
      i &&
        e.kind === "image" &&
        ((d = `<img class="row__media" src="${h(i.thumb || i.src)}" alt="">`),
        (r = i.alt ? `<small>${h(i.alt)}</small>` : "")),
      i &&
        e.kind === "video" &&
        ((d = `<span class="row__media row__media--video">${i.poster ? `<img src="${h(i.poster)}" alt="">` : ""}</span>`),
        (r = i.dur ? `<small>${Xe(i.dur)}</small>` : "")),
      i &&
        e.kind === "audio" &&
        ((d = `<button type="button" class="play" data-play="${h(i.src)}" aria-label="Play ${h(e.items[t])}" aria-pressed="false"></button>`),
        (r = i.dur ? `<small>${Xe(i.dur)}</small>` : "")),
      `<li class="row${a ? " is-unsure" : ""}${d ? " row--media" : ""}">${d}<span class="row__text">${h(e.items[t])}${r}</span><span class="row__label"${n != null && e.labels.indexOf(n) > -1 ? ` style="--c:${te(e.labels.indexOf(n))}"` : ""}>${h(n ?? "no answer")}</span><span class="row__conf">${s == null ? "n/a" : `${Math.round(s * 100)}%`}</span></li>`
    );
  }
  function Un() {
    const e = P.run;
    ((Ye.innerHTML = [
      `<button type="button" data-filter="all" aria-pressed="${P.filter == null}">All <b>${F(e.items.length)}</b></button>`,
    ]
      .concat(
        e.labels.map((t, n) =>
          e.counts[n]
            ? `<button type="button" data-filter="${n}" aria-pressed="${P.filter === n}"><span class="sw" style="--c:${te(n)}"></span>${h(t)} <b>${F(e.counts[n])}</b></button>`
            : "",
        ),
      )
      .join("")),
      Jt());
  }
  function Jt() {
    const e = P.run;
    let t = e.results.map((n, s) => s);
    (P.filter != null && (t = t.filter((n) => e.results[n][0] === e.labels[P.filter])),
      (Kt.innerHTML = t.map((n) => Xn(e, n)).join("")),
      (Kt.scrollTop = 0),
      z.classList.toggle("is-filtered", P.filter != null),
      u("[data-filter]", Ye).forEach((n) =>
        n.setAttribute("aria-pressed", String(n.dataset.filter === (P.filter == null ? "all" : String(P.filter)))),
      ));
  }
  function Vn(e, t, n) {
    ((P.run = e),
      (P.filter = t),
      (c("#sheet-title").textContent = e.name),
      (c("#sheet-meta").textContent = e.ex?.rec.illustrative
        ? `${A(e.items.length, j(e.kind))}, example scores`
        : e.ms == null
          ? A(e.items.length, j(e.kind))
          : `${A(e.items.length, j(e.kind))} in ${Ce(e.ms)}`),
      Un(),
      (z._opener = n),
      z.open || z.showModal());
    const s = c('[aria-pressed="true"]', Ye);
    (s && s.scrollIntoView({ block: "nearest", inline: "nearest" }), Ke());
  }
  Ye.addEventListener("click", (e) => {
    const t = e.target.closest("[data-filter]");
    t && ((P.filter = t.dataset.filter === "all" ? null : Number(t.dataset.filter)), Jt());
  });
  function Kn(e) {
    if (R(e.kind)) {
      const n = {
        model: "gemini-decision-2",
        [e.kind === "image" ? "images" : "media"]: [
          `data:${e.kind === "image" ? "image/webp" : e.kind === "audio" ? "audio/mp4" : "video/mp4"};base64,...`,
        ],
        state: "",
        questions: {
          label: {
            type: "choice",
            instructions: e.instructions || "Which label fits best?",
            criteria: Object.fromEntries(e.labels.map((s) => [s, null])),
          },
        },
      };
      return `# One request per ${j(e.kind)}
curl https://classifier.dev/v1/systemone -H 'content-type: application/json' -d '${JSON.stringify(n, null, 2).replace(/'/g, "'\\''")}'`;
    }
    const t = { inputs: e.items, labels: e.labels };
    return (
      e.instructions && (t.instructions = e.instructions),
      (t.share_data = !1),
      `curl https://classifier.dev -d '${JSON.stringify(t, null, 2).replace(/'/g, "'\\''")}'`
    );
  }
  (c("#sheet-copy").addEventListener("click", (e) => ce(e.currentTarget, Kn(P.run), "API call copied")),
    c("#sheet-edit").addEventListener("click", () => {
      const e = P.run;
      ((z._opener = null), je(z), Yn(e));
    }),
    z.addEventListener("close", () => {
      Je();
      let e = z._opener;
      !e || !document.contains(e) || e.focus({ preventScroll: !0 });
    }));
  const ke = {};
  function Gt(e) {
    return (e.items || (e.items = fe(e.raw)), e);
  }
  function he(e) {
    return window.EX && window.EX[e]
      ? Promise.resolve(Gt(window.EX[e]))
      : (ke[e] ||
          (ke[e] = new Promise((t, n) => {
            const s = document.createElement("script");
            ((s.src = `/site/data/${e}.js`),
              (s.onload = () => {
                const a = window.EX && window.EX[e];
                if (a) return t(Gt(a));
                (delete ke[e], s.remove(), n(new Error(`Couldn't load the ${e} example.`)));
              }),
              (s.onerror = () => {
                (delete ke[e], n(new Error(`Couldn't load the ${e} example.`)));
              }),
              document.head.appendChild(s));
          })),
        ke[e]);
  }
  class Jn {
    constructor() {
      ((this.skipped = !1), (this.cancels = new Set()), (this.anims = new Set()));
    }
    wait(t) {
      return new Promise((n, s) => {
        if (this.skipped) return s(se);
        const a = setTimeout(() => {
            (this.cancels.delete(i), n());
          }, t),
          i = () => {
            (clearTimeout(a), s(se));
          };
        this.cancels.add(i);
      });
    }
    play(t) {
      return (
        this.anims.add(t),
        new Promise((n, s) => {
          if (this.skipped) return (t.cancel(), s(se));
          const a = () => s(se);
          (this.cancels.add(a),
            (t.onfinish = () => {
              (this.cancels.delete(a), this.anims.delete(t), n());
            }));
        })
      );
    }
    tween(t, n) {
      return new Promise((s, a) => {
        if (this.skipped) return a(se);
        const i = performance.now();
        let r;
        const d = () => {
          (cancelAnimationFrame(r), a(se));
        };
        this.cancels.add(d);
        const g = (w) => {
          const f = Math.min(1, (w - i) / t);
          (n(f), f < 1 ? (r = requestAnimationFrame(g)) : (this.cancels.delete(d), s()));
        };
        r = requestAnimationFrame(g);
      });
    }
    skip() {
      this.skipped ||
        ((this.skipped = !0),
        this.anims.forEach((t) => t.cancel()),
        this.cancels.forEach((t) => t()),
        this.cancels.clear());
    }
  }
  const W = document.createElement("span");
  ((W.className = "caret"), (W.hidden = !0), W.setAttribute("aria-hidden", "true"), o.form.append(W));
  function ut(e) {
    const t = o.form.getBoundingClientRect(),
      n = e.getBoundingClientRect(),
      s = Math.min(dt(e.value, e), e.clientWidth - 2);
    W.style.transform = `translate(${Math.round(n.left - t.left + s + 1)}px, ${Math.round(n.top - t.top + (n.height - 18) / 2)}px)`;
  }
  function _e() {
    ((W.hidden = !0), W.classList.remove("is-typing"));
  }
  async function Qt(e, t, n, s) {
    ((W.hidden = !1), W.classList.add("is-typing"), ut(e));
    for (let a = 1; a <= t.length; a++)
      ((e.value = t.slice(0, a)), (e.scrollLeft = e.scrollWidth), ut(e), await n.wait(s));
    W.classList.remove("is-typing");
  }
  const Zt = (e) => (e < 0.5 ? 4 * e * e * e : 1 - Math.pow(-2 * e + 2, 3) / 2);
  function ft() {
    (u(".flyer:not(.flyer--drag), .fcursor").forEach((e) => e.remove()),
      u(".file.is-lifted").forEach((e) => {
        (!m || m.btn !== e) && e.classList.remove("is-lifted");
      }),
      m || q(!1));
  }
  const Gn = c("#drop-cue");
  let en = "";
  function q(e, t) {
    const n = `${e}|${t || ""}`;
    n !== en &&
      ((en = n),
      o.form.classList.toggle("is-hint", e === "hint"),
      o.form.classList.toggle("is-drop", e === "drop"),
      e &&
        (c(".drop-cue__t", Gn).textContent =
          e === "hint" ? `Drag ${t} here` : t ? `Drop to add ${t}` : "Drop text, a photo, a clip or a video"));
  }
  const Te = (e) => c(".file__name", e).textContent,
    tn = (e, t, n) => {
      const s = n || o.form.getBoundingClientRect();
      return e >= s.left && e <= s.right && t >= s.top && t <= s.bottom;
    },
    pt = (e) => e && e.width > 0 && e.bottom > 0 && e.top < innerHeight;
  function mt(e, t, n) {
    const s = e.cloneNode(!0);
    return (
      s.classList.add("flyer", "flyer--thumb"),
      n && s.classList.add(n),
      s.removeAttribute("style"),
      Object.assign(s.style, {
        width: `${t.width}px`,
        height: `${t.height}px`,
        transform: `translate(${t.left}px, ${t.top}px)`,
      }),
      document.body.append(s),
      s
    );
  }
  async function nn(e, t, n) {
    t.style.visibility = "hidden";
    const s = c(".att__icon", t).getBoundingClientRect(),
      a = e.style.transform,
      i = parseFloat(e.style.width),
      r = parseFloat(e.style.height);
    try {
      await n.play(
        e.animate(
          [
            { transform: a },
            { transform: `translate(${s.left}px, ${s.top}px) scale(${s.width / i}, ${s.height / r})` },
          ],
          { duration: $.drop, easing: "cubic-bezier(0.5, 0, 0.15, 1)", fill: "forwards" },
        ),
      );
    } finally {
      (e.remove(), (t.style.visibility = ""));
    }
    t.animate([{ transform: "scale(0.96)" }, { transform: "none" }], {
      duration: 220,
      easing: "cubic-bezier(0.16, 1, 0.3, 1)",
    });
  }
  async function Qn(e, t, n) {
    const s = e && c(".thumb", e),
      a = s && s.getBoundingClientRect();
    if (!pt(a)) return !1;
    const i = mt(s, a);
    return (await nn(i, t, n), !0);
  }
  const Zn =
    '<svg width="20" height="22" viewBox="0 0 20 22" aria-hidden="true"><path d="M3 2l13 8.2-6 1.3-3.3 5.6z" fill="#0A0A0A" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  async function es(e, t) {
    const n = c(".thumb", e),
      s = n.getBoundingClientRect();
    if (!pt(s)) return null;
    const a = document.createElement("div");
    ((a.className = "fcursor"), (a.innerHTML = Zn), document.body.append(a));
    const i = (_, C) => {
        a.style.transform = `translate(${_}px, ${C}px)`;
      },
      r = s.width * 0.55,
      d = s.height * 0.55,
      g = s.left + r + 90,
      w = s.top + d + 70;
    (i(g, w),
      a.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out", fill: "backwards" }),
      await t.tween($.point, (_) => {
        const C = Zt(_);
        i(g + (s.left + r - g) * C, w + (s.top + d - w) * C);
      }));
    const f = mt(n, s);
    (e.classList.add("is-lifted"),
      q("hint", Te(e)),
      await t.tween($.lift, (_) => {
        f.style.transform = `translate(${s.left}px, ${s.top - 6 * _}px) scale(${1 + 0.06 * _})`;
      }));
    const b = o.form.getBoundingClientRect(),
      v = b.left + b.width / 2 - s.width / 2,
      T = b.top + Math.min(56, b.height / 2) - s.height / 2;
    return (
      await t.tween($.drag, (_) => {
        const C = Zt(_),
          fn = s.left + (v - s.left) * C,
          pn = s.top - 6 + (T - s.top + 6) * C - Math.sin(Math.PI * C) * 36;
        ((f.style.transform = `translate(${fn}px, ${pn}px) scale(1.06) rotate(${(-4 * Math.sin(Math.PI * C)).toFixed(2)}deg)`),
          i(fn + r, pn + d),
          C > 0.6 && q("drop", Te(e)));
      }),
      (a.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 240,
        delay: 120,
        easing: "ease-in",
        fill: "forwards",
      }).onfinish = () => a.remove()),
      f
    );
  }
  async function ts(e) {
    const t = o.form.getBoundingClientRect();
    if (t.top >= 64 && t.bottom <= innerHeight) return;
    const n = Math.max(0, scrollY + t.top - 120);
    (window.__lenis ? window.__lenis.scrollTo(n, { duration: 0.5 }) : scrollTo({ top: n, behavior: "smooth" }),
      await e.wait(540));
  }
  function sn(e, t) {
    ((l.preview = 0), ft(), t === l.token && (_e(), O(!1), Yt(zt(e)), $e()));
  }
  async function an(e, t, n) {
    const s = Le();
    (O(!0),
      await (n ? n.wait.bind(n) : (i) => new Promise((r) => setTimeout(r, i)))(
        e.rec.ms ? Math.min($.maxCall, Math.max($.minCall, e.rec.ms)) : $.call,
      ),
      t === l.token && (O(!1), await ct(zt(e), s)));
  }
  async function ge(e, t, n = {}) {
    (l.seq && l.seq.skip(), ft());
    const s = ++l.token,
      a = n.ghost || null,
      i = () => {
        a && a.remove();
      };
    let r;
    try {
      r = await he(e);
    } catch (f) {
      return (i(), k(f.message));
    }
    if (s !== l.token) return i();
    if ((Ze(), B(!1), Me(!1), M && (M.abort(), (M = null)), O(!1), k(""), E.matches || n.instant))
      return (i(), sn(r, s));
    const d = new Jn();
    l.seq = d;
    const g = (f) => {
        if (f.type === "keydown" && ["Shift", "Meta", "Control", "Alt"].includes(f.key)) return;
        const b = f.type === "pointerdown" || f.type === "touchstart";
        if (
          (f.type === "keydown" && (f.metaKey || f.ctrlKey) && f.key.toLowerCase() === "v") ||
          (b && f.target.closest && f.target.closest("#attach"))
        ) {
          me();
          return;
        }
        (b && f.target.closest && f.target.closest(".file, [data-try], .fwin")) ||
          ((l.skipAt = performance.now()), d.skip());
      },
      w = ["pointerdown", "keydown", "wheel", "touchstart"];
    setTimeout(() => w.forEach((f) => addEventListener(f, g, { capture: !0, passive: !0 })), 0);
    try {
      (!a && !n.auto && (await ts(d)),
        $e(),
        Ee([]),
        u(".file").forEach((b) => b.classList.toggle("is-active", b.dataset.ex === e)));
      const f = a || (n.auto && Ae() ? await es(t, d) : null);
      if (f) await nn(f, ae(at(r)), d);
      else {
        const b = ae(at(r), { adding: !0 });
        ((n.adding || !(await Qn(t, b, d))) &&
          (b.animate(
            [
              { opacity: 0, transform: "scale(0.96)" },
              { opacity: 1, transform: "none" },
            ],
            { duration: 240, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
          ),
          await d.wait($.add)),
          b.classList.remove("is-adding"));
      }
      (q(!1), gt.forEach((b) => b.classList.remove("is-lifted")), await d.wait($.reveal));
      for (const b of r.labels)
        if (!l.labels.some((v) => v.toLowerCase() === b.toLowerCase())) {
          if (n.auto) {
            (Ne(b), await d.wait($.chip));
            continue;
          }
          (await Qt(o.input, b, d, $.char),
            await d.wait($.enter),
            (o.input.value = ""),
            Ne(b),
            ut(o.input),
            await d.wait($.between));
        }
      (r.instructions &&
        ((l.instrOpen = !0),
        S(),
        _e(),
        await d.wait($.reveal),
        await Qt(o.instr, r.instructions, d, $.charFast),
        (o.instr.scrollLeft = 0)),
        _e(),
        await d.wait($.settle),
        await d.play(
          o.classify.animate(
            [{ transform: "scale(1)" }, { transform: "scale(0.96)" }, { transform: "scale(1)" }],
            { duration: $.press, easing: "ease-out" },
          ),
        ),
        await an(r, s, d));
    } catch (f) {
      if (f !== se) throw f;
      sn(r, s);
    } finally {
      (w.forEach((f) => removeEventListener(f, g, { capture: !0 })),
        l.seq === d && (l.seq = null),
        _e(),
        u(".fcursor").forEach((f) => f.remove()));
    }
  }
  const on = c("#examples"),
    ht = matchMedia("(min-width: 1180px) and (hover: hover) and (pointer: fine)"),
    Ae = () => on.classList.contains("is-desk"),
    gt = u(".file");
  function Ue(e) {
    gt.forEach((t) => t.classList.toggle("is-selected", t === e));
  }
  function rn() {
    (on.classList.toggle("is-desk", ht.matches),
      ht.matches ||
        u(".files li").forEach((e) => {
          (e.style.removeProperty("--dx"), e.style.removeProperty("--dy"));
        }),
      Ue(null));
  }
  (ht.addEventListener("change", rn), rn());
  let m = null,
    yt = !1;
  function ln() {
    (removeEventListener("pointermove", cn),
      removeEventListener("pointerup", dn),
      removeEventListener("pointercancel", un));
  }
  function ns(e) {
    e.button !== 0 ||
      e.pointerType === "touch" ||
      (e.preventDefault(),
      (m = { btn: e.currentTarget, sx: e.clientX, sy: e.clientY, on: !1, id: e.pointerId }),
      addEventListener("pointermove", cn),
      addEventListener("pointerup", dn),
      addEventListener("pointercancel", un));
  }
  function cn(e) {
    if (!m || e.pointerId !== m.id) return;
    const t = e.clientX - m.sx,
      n = e.clientY - m.sy;
    if (!m.on) {
      if (Math.hypot(t, n) < 5) return;
      ((m.on = !0), me());
      const s = c(".thumb", m.btn);
      ((m.t = s.getBoundingClientRect()),
        (m.ghost = mt(s, m.t, "flyer--drag")),
        (m.name = Te(m.btn)),
        (m.box = o.form.getBoundingClientRect()),
        m.btn.classList.add("is-lifted"),
        document.documentElement.classList.add("is-dragging"),
        he(m.btn.dataset.ex).catch(() => {}));
    }
    ((m.x = m.t.left + t),
      (m.y = m.t.top + n),
      (m.px = e.clientX),
      (m.py = e.clientY),
      m.raf || (m.raf = requestAnimationFrame(ss)));
  }
  function ss() {
    !m ||
      !m.on ||
      ((m.raf = 0),
      (m.ghost.style.transform = `translate3d(${m.x}px, ${m.y}px, 0) scale(1.06) rotate(-3deg)`),
      q(tn(m.px, m.py, m.box) ? "drop" : "hint", m.name));
  }
  function dn(e) {
    if (!m || e.pointerId !== m.id) return;
    ln();
    const t = m;
    if (((m = null), t.raf && cancelAnimationFrame(t.raf), !!t.on)) {
      if (
        ((yt = !0),
        setTimeout(() => {
          yt = !1;
        }, 0),
        document.documentElement.classList.remove("is-dragging"),
        (t.ghost.style.transform = `translate(${t.x}px, ${t.y}px)`),
        tn(e.clientX, e.clientY))
      ) {
        (t.btn.classList.remove("is-lifted"), Ue(null), ge(t.btn.dataset.ex, t.btn, { ghost: t.ghost }));
        return;
      }
      if ((q(t.btn.matches(":hover") ? "hint" : !1, Te(t.btn)), Ae())) {
        const n = t.btn.parentElement,
          s = c(".hero").getBoundingClientRect(),
          a = Math.min(Math.max(t.x, s.left + 8), s.right - t.t.width - 8),
          i = Math.min(Math.max(t.y, s.top + 72), s.bottom - t.t.height - 40),
          r = parseFloat(n.style.getPropertyValue("--dx")) || 0,
          d = parseFloat(n.style.getPropertyValue("--dy")) || 0;
        (n.style.setProperty("--dx", `${Math.round(r + a - t.t.left)}px`),
          n.style.setProperty("--dy", `${Math.round(d + i - t.t.top)}px`),
          t.ghost.remove(),
          t.btn.classList.remove("is-lifted"),
          Ue(t.btn));
        return;
      }
      t.ghost.animate(
        [{ transform: `translate(${t.x}px, ${t.y}px)` }, { transform: `translate(${t.t.left}px, ${t.t.top}px)` }],
        { duration: 260, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "forwards" },
      ).onfinish = () => {
        (t.ghost.remove(), t.btn.classList.remove("is-lifted"));
      };
    }
  }
  function un() {
    m &&
      (ln(),
      m.ghost && m.ghost.remove(),
      m.btn.classList.remove("is-lifted"),
      document.documentElement.classList.remove("is-dragging"),
      (m = null),
      q(!1));
  }
  const is = (e) =>
    he(e.dataset.ex)
      .then((t) => bt(t, e))
      .catch((t) => k(t.message));
  (gt.forEach((e) => {
    (e.addEventListener("pointerenter", (t) => {
      (he(e.dataset.ex).catch(() => {}), t.pointerType !== "touch" && !m && !l.seq && q("hint", Te(e)));
    }),
      e.addEventListener("pointerleave", () => {
        !m && !l.seq && q(!1);
      }),
      e.addEventListener("focus", () => he(e.dataset.ex).catch(() => {})),
      e.addEventListener("pointerdown", ns),
      e.addEventListener("dragstart", (t) => t.preventDefault()),
      e.addEventListener("click", () => {
        yt || ge(e.dataset.ex, e, { adding: !Ae() });
      }),
      e.addEventListener("keydown", (t) => {
        t.key === " " && (t.preventDefault(), is(e));
      }));
  }),
    document.addEventListener("pointerdown", (e) => {
      Ae() && !e.target.closest(".file, .fwin") && Ue(null);
    }),
    document.addEventListener("click", (e) => {
      const t = e.target.closest("[data-try]");
      if (!t) return;
      const n = t.dataset.try,
        s = c(`.file[data-ex="${n}"]`),
        a = Math.max(0, scrollY + c("#playground").getBoundingClientRect().top - 120),
        i = () => {
          (s && s.getClientRects().length && s.focus({ preventScroll: !0 }), ge(n, s));
        };
      window.__lenis
        ? window.__lenis.scrollTo(a, { duration: 0.5, onComplete: i })
        : (scrollTo({ top: a, behavior: E.matches ? "auto" : "smooth" }), setTimeout(i, E.matches ? 0 : 500));
    }));
  const x = c("#fwin"),
    vt = c("#fwin-body"),
    G = { ex: null, opener: null };
  function as(e) {
    const t = e.media || [];
    return e.kind === "image"
      ? `<div class="fwin__grid">${t.map((n, s) => `<img src="${h(n.src)}" alt="${h(n.alt || e.items[s])}" loading="lazy" decoding="async">`).join("")}</div>`
      : e.kind === "audio"
        ? `<ol class="fwin__clips">${t.map((n, s) => `<li class="clip" data-clip="${h(n.src)}"><button type="button" class="play" data-play="${h(n.src)}" aria-label="Play ${h(e.items[s])}" aria-pressed="false"></button><span class="clip__wave">${n.peaks ? ot(n.peaks, 168, 26) + ot(n.peaks, 168, 26) : ""}</span><span class="clip__name">${h(e.items[s])}</span><span class="clip__dur">${n.dur ? Xe(n.dur) : ""}</span></li>`).join("")}</ol>`
        : e.kind === "video"
          ? `<video class="fwin__video" controls playsinline preload="metadata" ${t[0].poster ? `poster="${h(t[0].poster)}"` : ""} src="${h(t[0].src)}"></video>${t.length > 1 ? `<div class="fwin__list" role="group" aria-label="Videos">${t.map((n, s) => `<button type="button" data-vid="${s}" aria-pressed="${s === 0}"><img src="${h(n.poster)}" alt=""><span>${h(e.items[s])}</span><small>${n.dur ? Xe(n.dur) : ""}</small></button>`).join("")}</div>` : ""}`
          : `<pre class="fwin__pre" tabindex="0">${h(
              (e.raw || "")
                .split(
                  `
`,
                )
                .slice(0, 400).join(`
`),
            )}</pre>`;
  }
  function bt(e, t) {
    (oe(),
      (G.ex = e),
      (G.opener = t || null),
      (x.dataset.kind = e.kind || "text"),
      (c("#fwin-name").textContent = e.file),
      (c("#fwin-meta").textContent = A(e.items.length, j(e.kind))),
      (vt.innerHTML = as(e)),
      (c("#fwin-add").hidden = !!e.own));
    const n = !x.hidden;
    if ((q(!1), (x.hidden = !1), x.classList.remove("is-closing"), !K.matches)) {
      const i = o.form.getBoundingClientRect(),
        r = x.offsetWidth;
      x.style.left = `${Math.round(scrollX + i.left + (i.width - r) / 2)}px`;
      const d = Math.min(Math.max(80, i.top - 28), innerHeight - x.offsetHeight - 16);
      x.style.top = `${Math.round(scrollY + Math.max(72, d))}px`;
    }
    const s = t && t.classList.contains("file") ? c(".thumb", t) : null,
      a = s && s.getBoundingClientRect();
    if (!E.matches && !n) {
      const i = x.getBoundingClientRect();
      x.animate(
        pt(a) && !K.matches
          ? [
              {
                transform: `translate(${a.left - i.left}px, ${a.top - i.top}px) scale(${a.width / i.width}, ${a.height / i.height})`,
                opacity: 0.4,
              },
              { transform: "none", opacity: 1 },
            ]
          : [
              { transform: "translateY(16px)", opacity: 0 },
              { transform: "none", opacity: 1 },
            ],
        { duration: 300, easing: "cubic-bezier(0.2, 0, 0, 1)" },
      );
    }
    x.focus({ preventScroll: !0 });
  }
  function Me(e) {
    if (x.hidden) return;
    (oe(), u("video", x).forEach((n) => n.pause()));
    const t = () => {
      ((x.hidden = !0), x.classList.remove("is-closing"), (vt.innerHTML = ""));
    };
    (E.matches ? t() : (x.classList.add("is-closing"), setTimeout(t, 160)),
      e && G.opener && document.contains(G.opener) && G.opener.focus({ preventScroll: !0 }));
  }
  (c(".fwin__x", x).addEventListener("click", () => Me(!0)),
    x.addEventListener("keydown", (e) => {
      e.key === "Escape" && (e.stopPropagation(), Me(!0));
    }),
    document.addEventListener("keydown", (e) => {
      e.key === "Escape" && !x.hidden && !document.querySelector("dialog[open]") && Me(!0);
    }),
    c("#fwin-add").addEventListener("click", () => {
      const e = G.ex;
      if (!e) return;
      const t = Object.keys(window.EX || {}).find((n) => window.EX[n] === e);
      (Me(!1), t && ge(t, c(`.file[data-ex="${t}"]`)));
    }),
    vt.addEventListener("click", (e) => {
      const t = e.target.closest("[data-vid]");
      if (!t || !G.ex) return;
      const n = G.ex.media[Number(t.dataset.vid)],
        s = c("video", x);
      ((s.poster = n.poster || ""),
        (s.src = n.src),
        s.play().catch(() => {}),
        u("[data-vid]", x).forEach((a) => a.setAttribute("aria-pressed", String(a === t))));
    }),
    c(".fwin__bar", x).addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button") || K.matches) return;
      e.preventDefault();
      const t = e.clientX - parseFloat(x.style.left),
        n = e.clientY - parseFloat(x.style.top),
        s = (i) => {
          ((x.style.left = `${i.clientX - t}px`), (x.style.top = `${Math.max(scrollY + 64, i.clientY - n)}px`));
        },
        a = () => {
          (removeEventListener("pointermove", s), removeEventListener("pointerup", a));
        };
      (addEventListener("pointermove", s), addEventListener("pointerup", a));
    }));
  const V = new Audio();
  V.preload = "none";
  let Q = null;
  function oe() {
    if ((V.pause(), Q)) {
      Q.setAttribute("aria-pressed", "false");
      const e = Q.closest(".clip");
      e && e.style.removeProperty("--p");
    }
    Q = null;
  }
  (document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-play]");
    if (t) {
      if (Q === t) {
        oe();
        return;
      }
      (oe(), (Q = t), t.setAttribute("aria-pressed", "true"), (V.src = t.dataset.play), V.play().catch(oe));
    }
  }),
    V.addEventListener("timeupdate", () => {
      const e = Q && Q.closest(".clip");
      e && V.duration && e.style.setProperty("--p", `${(V.currentTime / V.duration) * 100}%`);
    }),
    V.addEventListener("ended", oe),
    z.addEventListener("close", oe),
    Ee([]),
    ie(),
    S(),
    (window.__introDemo = () => {
      const e = c('.file[data-ex="photos"]');
      if (!e || l.runs.length || l.seq || l.busy || l.att || o.text.value) return Promise.resolve();
      l.noScroll = !0;
      const t = { ...$ };
      return (
        Object.keys($).forEach((n) => {
          $[n] = Math.round($[n] * 0.6);
        }),
        he("photos")
          .then(() => ge("photos", e, { auto: !0, adding: !Ae() }))
          .finally(() => {
            ((l.noScroll = !1), Object.assign($, t));
          })
      );
    }));
  const os =
    /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')(\s*:)?|\b(true|false|null|True|False|None|\d+(?:\.\d+)?)\b|\b(const|await|import|print|curl|method|headers|body)\b/g;
  u(".code-win pre").forEach((e) => {
    const t = e.textContent;
    let n = "",
      s = 0;
    (t.replace(
      os,
      (a, i, r, d, g, w) => (
        (n += h(t.slice(s, w))),
        i
          ? (n += r ? `<span class="tk-k">${h(i)}</span>${r}` : `<span class="tk-s">${h(i)}</span>`)
          : d
            ? (n += `<span class="tk-n">${h(d)}</span>`)
            : (n += `<span class="tk-w">${h(g)}</span>`),
        (s = w + a.length),
        a
      ),
    ),
      (e.innerHTML = n + h(t.slice(s))));
  });
})(),
  (() => {
    const form = document.querySelector("form.upd");
    const preferences = document.getElementById("utoast");
    const email = form.querySelector(".upd__email");
    const status = form.querySelector("[data-say]");
    const faster = preferences.querySelector('input[value="faster"]');
    const latency = preferences.querySelector("[data-latency]");
    const submit = preferences.querySelector("[data-ut-done]");

    function close() {
      preferences.hidden = true;
      preferences.classList.remove("is-on");
      email.focus({ preventScroll: true });
    }

    faster?.addEventListener("change", () => {
      latency.hidden = !faster.checked;
      const input = latency.querySelector("input");
      input.required = faster.checked;
      if (faster.checked) input.focus({ preventScroll: true });
    });
    preferences.querySelector("[data-ut-close]").addEventListener("click", close);
    preferences.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !submit.disabled) close();
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      status.textContent = "";
      status.style.color = "";
      preferences.hidden = false;
      preferences.classList.add("is-on");
      preferences.querySelector("h2").focus({ preventScroll: true });
    });
    submit.addEventListener("click", async () => {
      if (!form.reportValidity()) return;
      const wants = [...preferences.querySelectorAll('input[name="wants"]:checked')].map(input => input.value);
      const body = { email: email.value.trim(), wants };
      if (faster?.checked) {
        const input = latency.querySelector("input");
        if (!input.reportValidity()) return;
        body.desired_latency_ms = input.valueAsNumber;
      }
      submit.disabled = true;
      email.readOnly = true;
      preferences.querySelector("[data-ut-close]").disabled = true;
      try {
        const response = await fetch(form.action, {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify(body),
        });
        const result = await response.json();
        if (!response.ok || !result.ok) throw new Error(result.error || "Please try again.");
        form.reset();
        preferences.querySelectorAll("input").forEach(input => {
          if (input.type === "checkbox") input.checked = false;
          else input.value = "";
        });
        if (latency) latency.hidden = true;
        status.style.color = "var(--ink)";
        status.textContent = "Check your inbox to confirm.";
      } catch (error) {
        status.textContent = error.message;
      } finally {
        submit.disabled = false;
        email.readOnly = false;
        preferences.querySelector("[data-ut-close]").disabled = false;
        close();
        form.scrollIntoView({ block: "center" });
      }
    });
  })());
