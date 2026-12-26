"use strict";
(() => {
  const P = location.origin,
    x = "classifier.chat",
    T = matchMedia("(prefers-reduced-motion: reduce)");
  if (!document.getElementById("chat")) return;
  const c = document.getElementById("chat"),
    v = document.querySelector(".chat-fab"),
    f = (e) => c.querySelector(e),
    h = f(".chat__body"),
    E = f(".cmsgs"),
    D = f(".chat__empty"),
    S = f(".chat__form"),
    r = f("textarea"),
    q = f(".chat__send"),
    $ = f("[data-chat-clear]");
  let l = [],
    o = null,
    a = !1;
  const s = (e, t, i) => {
      const d = document.createElement(e);
      return (t && (d.className = t), i != null && (d.textContent = i), d);
    },
    J = () => h.scrollHeight - h.scrollTop - h.clientHeight < 80,
    k = (e) => {
      e && (h.scrollTop = h.scrollHeight);
    },
    b = () => {
      try {
        sessionStorage.setItem(x, JSON.stringify({ open: a, history: l }));
      } catch {}
    },
    m = () => {
      ((D.hidden = l.length > 0 || !!o),
        ($.hidden = l.length === 0 || !!o),
        S.classList.toggle("is-busy", !!o),
        q.setAttribute("aria-label", o ? "Stop" : "Send"),
        (q.disabled = !o && !r.value.trim()));
    },
    C = () => {
      ((r.style.height = "auto"), (r.style.height = `${Math.min(r.scrollHeight, 160)}px`));
    },
    M = (e = {}) => {
      if (typeof e.query == "string") return e.query;
      if (typeof e.url == "string") return e.url.replace(/^https?:\/\//, "").replace(/\/$/, "");
      const t = Array.isArray(e.inputs) ? e.inputs.length : 0,
        i = Array.isArray(e.labels) ? e.labels.join(", ") : "";
      return [t ? `${t} ${t === 1 ? "text" : "texts"}` : "", i].filter(Boolean).join(" \xB7 ");
    },
    O = (e) => {
      const t = s("li", "cmsg cmsg--user");
      (t.append(s("div", "cmsg__bubble", e)), E.append(t));
    },
    I = () => {
      const e = s("li", "cmsg cmsg--bot");
      return (E.append(e), e);
    };
  async function N(e) {
    if (o || !e.trim()) return;
    (a || g(!0),
      l.push({ role: "user", content: e }),
      O(e),
      (r.value = ""),
      C(),
      (o = new AbortController()),
      m(),
      b());
    const t = I();
    let i = s("div", "cmsg__think", "Thinking");
    t.append(i);
    let d = null,
      u = null,
      L = "";
    k(!0);
    const w = (n) => {
      const y = J();
      if ((i && (i.remove(), (i = null)), n.t === "text"))
        (d || ((d = s("div", "cmsg__text")), t.append(d)), d.append(n.d), (L += n.d));
      else if (n.t === "tool")
        ((d = null),
          (u = s("div", "ctool is-run")),
          u.append(s("span", "ctool__dot"), s("code", "ctool__name", n.name), s("span", "ctool__args", M(n.args))),
          t.append(u));
      else if (n.t === "result") {
        if ((u && (u.classList.remove("is-run"), n.error && u.classList.add("is-bad")), n.text)) {
          const p = s("pre", "cout");
          ((p.textContent = n.text), (p.tabIndex = 0), t.append(p));
        }
        u = null;
      } else n.t === "error" && t.append(s("div", "cmsg__err", n.message));
      k(y);
    };
    try {
      const n = await fetch(`${P}/v1/chat`, {
        method: "POST",
        signal: o.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: l }),
      });
      if (n.ok) {
        const y = n.body.pipeThrough(new TextDecoderStream()).getReader();
        let p = "";
        for (;;) {
          const { value: K, done: R } = await y.read();
          if (R) break;
          p += K;
          let A;
          for (
            ;
            (A = p.indexOf(`

`)) >= 0;
          ) {
            const H = p.slice(0, A);
            if (((p = p.slice(A + 2)), H.startsWith("data: ")))
              try {
                w(JSON.parse(H.slice(6)));
              } catch {}
          }
        }
      } else {
        const y = await n.json().catch(() => ({}));
        w({ t: "error", message: y.error || `That did not work (HTTP ${n.status}).` });
      }
    } catch (n) {
      n.name !== "AbortError" && w({ t: "error", message: "No network." });
    }
    (i && i.remove(),
      u && u.classList.remove("is-run"),
      L ? l.push({ role: "assistant", content: L }) : (l.pop(), t.childElementCount || t.remove()),
      (o = null),
      m(),
      b(),
      a && c.contains(document.activeElement) && r.focus({ preventScroll: !0 }));
  }
  let _ = null;
  function g(e) {
    e !== a &&
      ((a = e),
      v.setAttribute("aria-expanded", String(a)),
      document.querySelectorAll("[data-chat-open]").forEach((t) => t.setAttribute("aria-expanded", String(a))),
      document.documentElement.classList.toggle("chat-open", a),
      clearTimeout(c._t),
      a
        ? ((_ = document.activeElement),
          (c.hidden = !1),
          requestAnimationFrame(() => {
            c.classList.add("is-on");
          }),
          setTimeout(
            () => {
              (r.focus({ preventScroll: !0 }), k(!0));
            },
            T.matches ? 0 : 120,
          ))
        : (c.classList.remove("is-on"),
          c.contains(document.activeElement) && (_ && _.isConnected ? _ : v).focus({ preventScroll: !0 }),
          (c._t = setTimeout(
            () => {
              a || (c.hidden = !0);
            },
            T.matches ? 0 : 220,
          ))),
      b());
  }
  (document.addEventListener("click", (e) => {
    const t = e.target.closest('[data-chat-open], a[href="/chat"], a[href="https://classifier.dev/chat"]');
    t && (e.preventDefault(), g(t === v ? !a : !0));
  }),
    f("[data-chat-close]").addEventListener("click", () => g(!1)),
    document.addEventListener("keydown", (e) => {
      a && e.key === "Escape" && !e.defaultPrevented && (o ? o.abort() : g(!1));
    }),
    S.addEventListener("submit", (e) => {
      (e.preventDefault(), o ? o.abort() : N(r.value));
    }),
    r.addEventListener("input", () => {
      (C(), m());
    }),
    r.addEventListener("keydown", (e) => {
      e.key === "Enter" && !e.shiftKey && !e.isComposing && (e.preventDefault(), !o && S.requestSubmit());
    }),
    c.querySelectorAll("[data-ask]").forEach((e) => e.addEventListener("click", () => {
      r.focus({ preventScroll: true });
      N(e.dataset.ask);
    })),
    $.addEventListener("click", () => {
      ((l = []), E.replaceChildren(), b(), m(), r.focus());
    }));
  let j = !1;
  try {
    const e = JSON.parse(sessionStorage.getItem(x) || "{}");
    j = !!e.open;
    for (const t of Array.isArray(e.history) ? e.history : [])
      (t.role === "user" ? O(t.content) : t.role === "assistant" && I().append(s("div", "cmsg__text", t.content)),
        l.push(t));
  } catch {}
  m();
  const B = new URLSearchParams(location.search);
  (location.pathname.replace(/\/$/, "") === "/chat" || B.has("chat") || j) && g(!0);
})();

document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "i") {
    event.preventDefault();
    document.querySelector(".chat-fab").click();
  }
});
