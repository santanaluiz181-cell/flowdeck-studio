const SNIPPETS = {
  antigravity: {
    path: "~/.gemini/config/plugins/flowdeck/mcp_config.json",
    note: 'Ou deixe o CLI criar a pasta do plugin sozinho: <code>npx -y flowdeck-studio setup --write antigravity</code>',
    code: JSON.stringify(
      {
        mcpServers: {
          flowdeck: {
            command: "npx",
            args: ["-y", "flowdeck-studio"],
            env: {
              FLOWDECK_HOME: "~/.flowdeck",
            },
          },
        },
      },
      null,
      2,
    ),
  },
  claudeDesktop: {
    path: "claude_desktop_config.json",
    note: "Reinicie o Claude Desktop depois de salvar para carregar as 6 tools MCP.",
    code: JSON.stringify(
      {
        mcpServers: {
          flowdeck: {
            command: "npx",
            args: ["-y", "flowdeck-studio"],
            env: {
              FLOWDECK_HOME: "~/.flowdeck",
            },
          },
        },
      },
      null,
      2,
    ),
  },
  claudeCode: {
    path: "terminal",
    note: "Adiciona direto no escopo atual sem editar JSON na mão.",
    code: 'claude mcp add flowdeck -e FLOWDECK_HOME="~/.flowdeck" -- npx -y flowdeck-studio',
  },
  cursor: {
    path: ".cursor/mcp.json",
    note: "Ative o servidor nas configurações de MCP do Cursor após salvar.",
    code: JSON.stringify(
      {
        mcpServers: {
          flowdeck: {
            command: "npx",
            args: ["-y", "flowdeck-studio"],
            env: {
              FLOWDECK_HOME: "~/.flowdeck",
            },
          },
        },
      },
      null,
      2,
    ),
  },
  vscode: {
    path: ".vscode/mcp.json",
    note: "Compatível com GitHub Copilot / MCP nativo do VS Code.",
    code: JSON.stringify(
      {
        servers: {
          flowdeck: {
            type: "stdio",
            command: "npx",
            args: ["-y", "flowdeck-studio"],
            env: {
              FLOWDECK_HOME: "~/.flowdeck",
            },
          },
        },
      },
      null,
      2,
    ),
  },
};

const MASCOT_LINES = {
  klak: ["KLAK!", "corta!", "sem ai slop!"],
  pisca: ["REC ●", "3 fps!", "max 5 créd!"],
};

const mascotIdx = { klak: 0, pisca: 0 };
const bubbleTimers = new Map();

function initTabs() {
  const tabs = Array.from(document.querySelectorAll(".tab-btn"));
  const codeEl = document.getElementById("snippet-code");
  const pathEl = document.getElementById("snippet-path");
  const noteEl = document.getElementById("snippet-note");
  if (!tabs.length || !codeEl || !pathEl || !noteEl) return;

  function activate(btn) {
    const key = btn.dataset.client;
    const data = SNIPPETS[key];
    if (!data) return;
    tabs.forEach((t) => {
      const active = t === btn;
      t.classList.toggle("is-active", active);
      t.setAttribute("aria-selected", String(active));
    });
    pathEl.textContent = data.path;
    codeEl.textContent = data.code;
    noteEl.innerHTML = data.note;
  }

  tabs.forEach((btn, idx) => {
    btn.addEventListener("click", () => activate(btn));
    btn.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      const next = tabs[(idx + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
      next.focus();
      activate(next);
    });
  });
}

function initCopyButtons() {
  document.querySelectorAll("[data-copy-target]").forEach((btn) => {
    const defaultLabel = btn.textContent.trim();
    btn.addEventListener("click", async () => {
      const target = document.getElementById(btn.dataset.copyTarget);
      if (!target) return;
      const text = target.textContent ?? "";
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      btn.textContent = "copiado!";
      btn.classList.add("is-copied");
      setTimeout(() => {
        btn.textContent = defaultLabel;
        btn.classList.remove("is-copied");
      }, 1500);
    });
  });
}

function initMascots() {
  document.querySelectorAll("[data-mascot]").forEach((card) => {
    card.addEventListener("click", () => {
      const id = card.dataset.mascot;
      const lines = MASCOT_LINES[id];
      const bubble = document.getElementById(`bubble-${id}`);
      if (!lines || !bubble) return;

      bubble.textContent = lines[mascotIdx[id] % lines.length];
      mascotIdx[id] += 1;
      bubble.hidden = false;

      card.classList.remove("is-boing");
      void card.offsetWidth;
      card.classList.add("is-boing");

      clearTimeout(bubbleTimers.get(id));
      bubbleTimers.set(
        id,
        setTimeout(() => {
          bubble.hidden = true;
        }, 1800),
      );
    });
  });
}

function initRoughAnnotations() {
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const groups = Array.from(document.querySelectorAll("[data-rough-group]"));
  if (!groups.length) return;

  groups.forEach((group) => {
    const paths = Array.from(group.querySelectorAll("path.rough-path"));
    if (!paths.length) return;
    const lengths = paths.map((p) => {
      try {
        return Math.max(1, p.getTotalLength());
      } catch {
        return 260;
      }
    });
    const totalLen = lengths.reduce((sum, l) => sum + l, 0);
    const totalDur = Number(group.dataset.roughDur || 800);
    let elapsed = Number(group.dataset.roughDelay || 0);

    paths.forEach((p, idx) => {
      const len = lengths[idx];
      const dur = (len / totalLen) * totalDur;
      p.style.setProperty("--dash-len", `${len.toFixed(2)}px`);
      p.style.setProperty("--dash-dur", `${dur.toFixed(1)}ms`);
      p.style.setProperty("--dash-delay", `${elapsed.toFixed(1)}ms`);
      elapsed += dur;
    });
  });

  if (prefersReduced) {
    groups.forEach((g) => g.classList.add("is-drawn"));
    return;
  }

  groups
    .filter((g) => g.dataset.roughGroup === "hero")
    .forEach((g) => g.classList.add("is-drawn"));

  const revealSections = Array.from(document.querySelectorAll("[data-rough-reveal]"));
  if (!revealSections.length) return;

  if (!("IntersectionObserver" in window)) {
    groups.forEach((g) => g.classList.add("is-drawn"));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const name = entry.target.dataset.roughReveal;
        document
          .querySelectorAll(`[data-rough-group="${name}"]`)
          .forEach((g) => g.classList.add("is-drawn"));
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.25 },
  );

  revealSections.forEach((section) => observer.observe(section));
}

function initMascotParallax() {
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const klak = document.querySelector(".polaroid-klak");
  const pisca = document.querySelector(".polaroid-pisca");
  if (prefersReduced || !klak || !pisca) return;

  let ticking = false;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  function update() {
    ticking = false;
    if (window.innerWidth <= 900) {
      klak.style.setProperty("--scroll-y", "0px");
      pisca.style.setProperty("--scroll-y", "0px");
      return;
    }
    const y = window.scrollY || 0;
    klak.style.setProperty("--scroll-y", `${clamp(-0.06 * y, -18, 18).toFixed(1)}px`);
    pisca.style.setProperty("--scroll-y", `${clamp(0.08 * y, -22, 22).toFixed(1)}px`);
  }

  window.addEventListener(
    "scroll",
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(update);
    },
    { passive: true },
  );
  window.addEventListener("resize", update, { passive: true });
  update();
}

initTabs();
initCopyButtons();
initMascots();
initRoughAnnotations();
initMascotParallax();
