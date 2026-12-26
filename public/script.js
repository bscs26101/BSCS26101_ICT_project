(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // DOM Elements
  // ---------------------------------------------------------------------------
  const appShellEl = document.getElementById("app-shell");
  const sidebarEl = document.getElementById("sidebar");
  const backdropEl = document.getElementById("sidebar-backdrop");
  const collapseSidebarBtn = document.getElementById("collapse-sidebar-btn");
  const expandSidebarBtn = document.getElementById("expand-sidebar-btn");

  const chatEl = document.getElementById("chat");
  const messagesColEl = document.getElementById("messages-column");
  const welcomeEl = document.getElementById("welcome-state");
  const inputEl = document.getElementById("input");
  const sendBtn = document.getElementById("send");

  const sessionListEl = document.getElementById("session-list");
  const sessionTotalBadgeEl = document.getElementById("session-total-badge");
  const newChatBtn = document.getElementById("new-chat-btn");
  const clearChatBtn = document.getElementById("clear-chat-btn");
  const exportChatBtn = document.getElementById("export-chat-btn");

  const activeTitleEl = document.getElementById("active-chat-title");
  const countPillEl = document.getElementById("message-count-pill");
  const charCountEl = document.getElementById("char-count");
  const statusDotEl = document.getElementById("status-indicator");
  const statusLabelEl = document.getElementById("status-label");
  const sessionBadgeEl = document.getElementById("session-id-badge");
  const scrollBottomBtn = document.getElementById("scroll-bottom-btn");

  const settingsBtn = document.getElementById("settings-btn");
  const settingsPopover = document.getElementById("settings-popover");
  const settingCompactInput = document.getElementById("setting-compact");
  const settingAutoscrollInput = document.getElementById("setting-autoscroll");

  const MAX_CHARS = 2000;
  const MOBILE_BREAKPOINT = 860;

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  const sessions = [];
  let activeSessionId = null;
  let isSending = false;
  let autoScrollEnabled = true;

  // ---------------------------------------------------------------------------
  // Utilities
  // ---------------------------------------------------------------------------
  function generateSessionId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return "sess-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  function formatTime(date) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function getActiveSession() {
    return sessions.find((s) => s.id === activeSessionId) || null;
  }

  function isMobileView() {
    return window.innerWidth <= MOBILE_BREAKPOINT;
  }

  function setStatus(state, text) {
    statusDotEl.className = "status-dot " + state;
    statusLabelEl.textContent = text;
  }

  function updateComposerState() {
    inputEl.style.height = "auto";
    inputEl.style.height = Math.min(inputEl.scrollHeight, 150) + "px";

    const len = inputEl.value.length;
    charCountEl.textContent = `${len} / ${MAX_CHARS}`;
    charCountEl.classList.toggle("near-limit", len >= 1700);
  }

  function scrollToBottom(smooth = true) {
    if (!autoScrollEnabled && smooth) return;
    chatEl.scrollTo({
      top: chatEl.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
  }

  function updateScrollButton() {
    const distanceFromBottom = chatEl.scrollHeight - chatEl.scrollTop - chatEl.clientHeight;
    scrollBottomBtn.hidden = distanceFromBottom < 90;
  }

  function createSvgIcon(pathMarkup, viewBox = "0 0 24 24") {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", viewBox);
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = pathMarkup;
    return svg;
  }

  // ---------------------------------------------------------------------------
  // Safe Structured Reply Renderer (Paragraphs, Headings, Lists, Code, Tables)
  // ---------------------------------------------------------------------------
  function appendInlineSegments(target, text) {
    const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
    const parts = String(text).split(pattern);

    for (const part of parts) {
      if (!part) continue;

      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        const strong = document.createElement("strong");
        strong.textContent = part.slice(2, -2);
        target.appendChild(strong);
      } else if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
        const code = document.createElement("code");
        code.className = "msg-inline-code";
        code.textContent = part.slice(1, -1);
        target.appendChild(code);
      } else if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
        const em = document.createElement("em");
        em.textContent = part.slice(1, -1);
        target.appendChild(em);
      } else {
        target.appendChild(document.createTextNode(part));
      }
    }
  }

  function parseTableCells(line) {
    const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    return trimmed.split("|").map((cell) => cell.trim());
  }

  function isTableSeparator(line) {
    return /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(line.trim());
  }

  function renderStructuredReply(container, text) {
    container.textContent = "";
    const lines = String(text).replace(/\r\n/g, "\n").split("\n");

    let listEl = null;
    let listTag = null;
    let i = 0;

    function flushList() {
      if (listEl) {
        container.appendChild(listEl);
        listEl = null;
        listTag = null;
      }
    }

    while (i < lines.length) {
      const rawLine = lines[i];
      const line = rawLine.trim();

      // Fenced code blocks
      if (line.startsWith("```")) {
        flushList();
        const codeLines = [];
        i += 1;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          codeLines.push(lines[i]);
          i += 1;
        }
        const pre = document.createElement("pre");
        pre.className = "msg-pre";
        const code = document.createElement("code");
        code.textContent = codeLines.join("\n");
        pre.appendChild(code);
        container.appendChild(pre);
        i += 1;
        continue;
      }

      if (!line) {
        flushList();
        i += 1;
        continue;
      }

      // Markdown tables
      if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        flushList();
        const wrap = document.createElement("div");
        wrap.className = "msg-table-wrap";
        const table = document.createElement("table");
        table.className = "msg-table";

        const thead = document.createElement("thead");
        const headRow = document.createElement("tr");
        for (const headerText of parseTableCells(line)) {
          const th = document.createElement("th");
          appendInlineSegments(th, headerText);
          headRow.appendChild(th);
        }
        thead.appendChild(headRow);
        table.appendChild(thead);

        const tbody = document.createElement("tbody");
        i += 2;
        while (i < lines.length && lines[i].trim().includes("|")) {
          const tr = document.createElement("tr");
          for (const cellText of parseTableCells(lines[i])) {
            const td = document.createElement("td");
            appendInlineSegments(td, cellText);
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
          i += 1;
        }
        table.appendChild(tbody);
        wrap.appendChild(table);
        container.appendChild(wrap);
        continue;
      }

      // Headings
      const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
      if (headingMatch) {
        flushList();
        const h = document.createElement("h4");
        h.className = "msg-heading";
        appendInlineSegments(h, headingMatch[1]);
        container.appendChild(h);
        i += 1;
        continue;
      }

      // Lists
      const bulletMatch = line.match(/^[-*\u2022]\s+(.+)$/);
      const numberedMatch = line.match(/^\d+[.)]\s+(.+)$/);
      if (bulletMatch || numberedMatch) {
        const neededTag = bulletMatch ? "ul" : "ol";
        if (listTag !== neededTag) {
          flushList();
          listEl = document.createElement(neededTag);
          listEl.className = "msg-list";
          listTag = neededTag;
        }
        const li = document.createElement("li");
        appendInlineSegments(li, (bulletMatch || numberedMatch)[1]);
        listEl.appendChild(li);
        i += 1;
        continue;
      }

      // Paragraphs
      flushList();
      const p = document.createElement("p");
      p.className = "msg-p";
      appendInlineSegments(p, line);
      container.appendChild(p);
      i += 1;
    }

    flushList();

    if (!container.hasChildNodes()) {
      container.textContent = text;
    }
  }

  // ---------------------------------------------------------------------------
  // Sidebar Collapse / Expand (Desktop & Mobile)
  // ---------------------------------------------------------------------------
  function openMobileSidebar() {
    sidebarEl.classList.add("mobile-open");
    backdropEl.classList.add("visible");
  }

  function closeMobileSidebar() {
    sidebarEl.classList.remove("mobile-open");
    backdropEl.classList.remove("visible");
  }

  function collapseSidebar() {
    if (isMobileView()) {
      closeMobileSidebar();
    } else {
      appShellEl.classList.add("sidebar-collapsed");
    }
  }

  function expandSidebar() {
    if (isMobileView()) {
      openMobileSidebar();
    } else {
      appShellEl.classList.remove("sidebar-collapsed");
    }
  }

  // ---------------------------------------------------------------------------
  // Settings Popover
  // ---------------------------------------------------------------------------
  function toggleSettingsPopover(forceOpen = null) {
    const willOpen = forceOpen !== null ? forceOpen : settingsPopover.hidden;
    settingsPopover.hidden = !willOpen;
    settingsBtn.setAttribute("aria-expanded", String(willOpen));
  }

  // ---------------------------------------------------------------------------
  // Session Management
  // ---------------------------------------------------------------------------
  function createSession(switchToIt = true) {
    const id = generateSessionId();
    const session = {
      id,
      title: "New Conversation",
      messages: [],
    };
    sessions.unshift(session);
    if (switchToIt) {
      switchSession(id);
    } else {
      renderSessionList();
    }
    return session;
  }

  function switchSession(id) {
    activeSessionId = id;
    renderSessionList();
    renderChatFeed();
    updateHeaderMeta();
    closeMobileSidebar();
    inputEl.focus();
  }

  function deleteSession(id) {
    if (isSending) return;
    const index = sessions.findIndex((s) => s.id === id);
    if (index === -1) return;

    sessions.splice(index, 1);

    if (sessions.length === 0) {
      createSession(true);
      return;
    }

    if (activeSessionId === id) {
      const nextSession = sessions[Math.min(index, sessions.length - 1)];
      switchSession(nextSession.id);
    } else {
      renderSessionList();
    }
  }

  function updateHeaderMeta() {
    const session = getActiveSession();
    if (!session) return;

    activeTitleEl.textContent = session.title;
    const count = session.messages.length;
    countPillEl.textContent = count === 1 ? "1 message" : `${count} messages`;
    sessionBadgeEl.textContent = session.id.slice(0, 8);
    exportChatBtn.disabled = count === 0;
  }

  function renderSessionList() {
    sessionListEl.textContent = "";
    sessionTotalBadgeEl.textContent = String(sessions.length);

    for (const session of sessions) {
      const li = document.createElement("li");
      li.className = "session-item-wrap" + (session.id === activeSessionId ? " active" : "");

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "session-item-btn";

      const titleSpan = document.createElement("span");
      titleSpan.className = "session-item-title";
      titleSpan.textContent = session.title;

      const countSpan = document.createElement("span");
      countSpan.className = "session-item-count";
      countSpan.textContent = String(session.messages.length);

      btn.appendChild(titleSpan);
      btn.appendChild(countSpan);
      btn.addEventListener("click", () => {
        if (!isSending) switchSession(session.id);
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "session-delete-btn";
      delBtn.setAttribute("aria-label", `Remove ${session.title}`);
      delBtn.title = "Remove conversation";
      delBtn.appendChild(createSvgIcon('<path d="M18 6L6 18M6 6l12 12"/>'));
      delBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteSession(session.id);
      });

      li.appendChild(btn);
      li.appendChild(delBtn);
      sessionListEl.appendChild(li);
    }
  }

  // ---------------------------------------------------------------------------
  // Message Rendering
  // ---------------------------------------------------------------------------
  function buildMessageRow(msgObj) {
    const row = document.createElement("div");
    row.className = "msg-row " + msgObj.who + (msgObj.isError ? " is-error" : "");

    const avatar = document.createElement("div");
    avatar.className = "msg-avatar";
    if (msgObj.who === "user") {
      avatar.textContent = "You";
    } else {
      avatar.appendChild(
        createSvgIcon('<path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5L14 3.5Z"/><path d="M14 3.5V8.5h5"/>')
      );
    }

    const card = document.createElement("div");
    card.className = "msg-card";

    const bubble = document.createElement("div");
    bubble.className = "msg";

    if (msgObj.isThinking) {
      const wrap = document.createElement("div");
      wrap.className = "thinking-wrap";

      const dots = document.createElement("div");
      dots.className = "thinking-dots";
      dots.setAttribute("aria-hidden", "true");
      dots.appendChild(document.createElement("span"));
      dots.appendChild(document.createElement("span"));
      dots.appendChild(document.createElement("span"));

      const label = document.createElement("span");
      label.className = "thinking-label";
      label.textContent = "Thinking...";

      wrap.appendChild(dots);
      wrap.appendChild(label);
      bubble.appendChild(wrap);
    } else if (msgObj.who === "bot" && !msgObj.isError) {
      renderStructuredReply(bubble, msgObj.text);
    } else {
      bubble.textContent = msgObj.text;
    }

    const footer = document.createElement("div");
    footer.className = "msg-footer";

    const timeEl = document.createElement("span");
    timeEl.className = "msg-time";
    timeEl.textContent = msgObj.time;
    footer.appendChild(timeEl);

    if (msgObj.who === "bot" && !msgObj.isThinking && !msgObj.isError) {
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "msg-action-btn";
      copyBtn.appendChild(
        createSvgIcon('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>')
      );
      const label = document.createElement("span");
      label.textContent = "Copy";
      copyBtn.appendChild(label);

      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(msgObj.text);
          copyBtn.classList.add("copied");
          label.textContent = "Copied";
          setTimeout(() => {
            copyBtn.classList.remove("copied");
            label.textContent = "Copy";
          }, 1600);
        } catch {
          label.textContent = "Failed";
        }
      });
      footer.appendChild(copyBtn);
    }

    if (msgObj.isError && msgObj.retryPrompt) {
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "msg-action-btn";
      retryBtn.appendChild(
        createSvgIcon('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>')
      );
      const retryLabel = document.createElement("span");
      retryLabel.textContent = "Retry";
      retryBtn.appendChild(retryLabel);
      retryBtn.addEventListener("click", () => {
        if (!isSending) sendMessage(msgObj.retryPrompt);
      });
      footer.appendChild(retryBtn);
    }

    card.appendChild(bubble);
    card.appendChild(footer);

    row.appendChild(avatar);
    row.appendChild(card);

    return { row, bubble, footer };
  }

  function renderChatFeed() {
    const session = getActiveSession();
    messagesColEl.textContent = "";

    if (!session || session.messages.length === 0) {
      welcomeEl.hidden = false;
    } else {
      welcomeEl.hidden = true;
      for (const msgObj of session.messages) {
        messagesColEl.appendChild(buildMessageRow(msgObj).row);
      }
    }

    scrollToBottom(false);
    updateScrollButton();
  }

  // ---------------------------------------------------------------------------
  // Export Conversation
  // ---------------------------------------------------------------------------
  function exportActiveConversation() {
    const session = getActiveSession();
    if (!session || session.messages.length === 0) return;

    const lines = [
      "PDF Chatbot Conversation",
      `Session ID: ${session.id}`,
      `Title: ${session.title}`,
      `Exported: ${new Date().toLocaleString()}`,
      "",
      "----------------------------------------",
      "",
    ];

    for (const msg of session.messages) {
      const speaker = msg.who === "user" ? "You" : "Assistant";
      lines.push(`[${msg.time}] ${speaker}:`);
      lines.push(msg.text);
      lines.push("");
    }

    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `chat-${session.id.slice(0, 8)}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  // ---------------------------------------------------------------------------
  // Chat API Communication (Preserved: POST /chat -> { message, session_id })
  // ---------------------------------------------------------------------------
  async function sendMessage(overrideText = null) {
    if (isSending) return;

    const rawText = overrideText !== null ? overrideText : inputEl.value;
    const message = rawText.trim();
    if (!message) return;

    const session = getActiveSession();
    if (!session) return;

    if (session.messages.length === 0) {
      session.title = message.length > 34 ? message.slice(0, 34) + "..." : message;
    }

    welcomeEl.hidden = true;

    const userMsg = {
      who: "user",
      text: message,
      time: formatTime(new Date()),
    };
    session.messages.push(userMsg);
    messagesColEl.appendChild(buildMessageRow(userMsg).row);

    if (overrideText === null) {
      inputEl.value = "";
      updateComposerState();
    }

    const thinkingMsg = {
      who: "bot",
      text: "",
      time: formatTime(new Date()),
      isThinking: true,
    };
    const thinkingEls = buildMessageRow(thinkingMsg);
    messagesColEl.appendChild(thinkingEls.row);

    updateHeaderMeta();
    renderSessionList();
    scrollToBottom();

    isSending = true;
    sendBtn.disabled = true;
    newChatBtn.disabled = true;
    clearChatBtn.disabled = true;
    setStatus("busy", "Thinking...");

    try {
      const response = await fetch("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: message,
          session_id: session.id,
        }),
      });

      if (!response.ok) {
        throw new Error("Server error " + response.status);
      }

      const data = await response.json();
      const answerText = typeof data.answer === "string" ? data.answer : String(data.answer ?? "");

      const botMsg = {
        who: "bot",
        text: answerText,
        time: formatTime(new Date()),
        isError: false,
      };
      session.messages.push(botMsg);
      thinkingEls.row.replaceWith(buildMessageRow(botMsg).row);
      setStatus("ready", "Ready");
    } catch (error) {
      const errorMsg = {
        who: "bot",
        text: "Error: " + error.message,
        time: formatTime(new Date()),
        isError: true,
        retryPrompt: message,
      };
      session.messages.push(errorMsg);
      thinkingEls.row.replaceWith(buildMessageRow(errorMsg).row);
      setStatus("error", "Error");
    } finally {
      isSending = false;
      sendBtn.disabled = false;
      newChatBtn.disabled = false;
      clearChatBtn.disabled = false;
      updateHeaderMeta();
      renderSessionList();
      scrollToBottom();
      inputEl.focus();
    }
  }

  // ---------------------------------------------------------------------------
  // Event Bindings
  // ---------------------------------------------------------------------------
  sendBtn.addEventListener("click", () => sendMessage());

  inputEl.addEventListener("input", updateComposerState);

  inputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      sendMessage();
    }
  });

  function startOrFocusNewChat() {
    if (isSending) return;
    const current = getActiveSession();
    if (current && current.messages.length === 0) {
      closeMobileSidebar();
      inputEl.focus();
      return;
    }
    createSession(true);
    setStatus("ready", "Ready");
  }

  newChatBtn.addEventListener("click", startOrFocusNewChat);
  clearChatBtn.addEventListener("click", startOrFocusNewChat);
  exportChatBtn.addEventListener("click", exportActiveConversation);

  document.querySelectorAll("[data-prompt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const prompt = btn.getAttribute("data-prompt");
      if (prompt && !isSending) {
        closeMobileSidebar();
        sendMessage(prompt);
      }
    });
  });

  chatEl.addEventListener("scroll", updateScrollButton);
  scrollBottomBtn.addEventListener("click", () => scrollToBottom(true));

  collapseSidebarBtn.addEventListener("click", collapseSidebar);
  expandSidebarBtn.addEventListener("click", expandSidebar);
  backdropEl.addEventListener("click", closeMobileSidebar);

  settingsBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleSettingsPopover();
  });

  settingsPopover.addEventListener("click", (e) => {
    e.stopPropagation();
  });

  settingCompactInput.addEventListener("change", () => {
    appShellEl.classList.toggle("is-compact", settingCompactInput.checked);
  });

  settingAutoscrollInput.addEventListener("change", () => {
    autoScrollEnabled = settingAutoscrollInput.checked;
  });

  document.addEventListener("click", () => {
    if (!settingsPopover.hidden) {
      toggleSettingsPopover(false);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeMobileSidebar();
      toggleSettingsPopover(false);
    }
  });

  // ---------------------------------------------------------------------------
  // Initialize
  // ---------------------------------------------------------------------------
  createSession(true);
  updateComposerState();
  setStatus("ready", "Ready");
})();
