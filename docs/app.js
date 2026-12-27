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

initTabs();
initCopyButtons();
initMascots();
