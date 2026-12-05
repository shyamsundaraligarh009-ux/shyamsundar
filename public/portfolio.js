// Theme initialization & toggle
const htmlEl = document.documentElement;
const themeToggle = document.getElementById("themeToggle");
const savedTheme = localStorage.getItem("portfolio-theme");

if (savedTheme === "light" || savedTheme === "dark") {
  htmlEl.setAttribute("data-theme", savedTheme);
}

themeToggle?.addEventListener("click", () => {
  const current = htmlEl.getAttribute("data-theme") || "dark";
  const next = current === "dark" ? "light" : "dark";
  htmlEl.setAttribute("data-theme", next);
  localStorage.setItem("portfolio-theme", next);
});

// Mobile navigation drawer
const menuToggle = document.getElementById("menuToggle");
const navLinks = document.getElementById("navLinks");

menuToggle?.addEventListener("click", () => {
  const isOpen = navLinks?.classList.toggle("open");
  menuToggle.setAttribute("aria-expanded", String(Boolean(isOpen)));
});

document.querySelectorAll(".nav-link").forEach((link) => {
  link.addEventListener("click", () => {
    navLinks?.classList.remove("open");
    menuToggle?.setAttribute("aria-expanded", "false");
  });
});

// Project category filtering
const filterButtons = document.querySelectorAll(".filter-btn");
const projectCards = document.querySelectorAll(".project-card");

filterButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const selected = btn.getAttribute("data-filter") || "all";

    filterButtons.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");

    projectCards.forEach((card) => {
      const categories = (card.getAttribute("data-category") || "").split(" ");
      const shouldShow = selected === "all" || categories.includes(selected);
      card.classList.toggle("hidden", !shouldShow);
    });
  });
});

// Copy email action
const copyEmailBtn = document.getElementById("copyEmailBtn");
copyEmailBtn?.addEventListener("click", async () => {
  const email = copyEmailBtn.getAttribute("data-email") || "";
  const originalText = copyEmailBtn.textContent;
  try {
    await navigator.clipboard.writeText(email);
    copyEmailBtn.textContent = "Copied to clipboard!";
  } catch {
    copyEmailBtn.textContent = `Email: ${email}`;
  }
  setTimeout(() => {
    copyEmailBtn.textContent = originalText;
  }, 2200);
});

// Contact form handling (client-side validation + mailto fallback)
const contactForm = document.getElementById("contactForm");
const formStatus = document.getElementById("formStatus");

contactForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!formStatus) return;

  const name = document.getElementById("nameInput")?.value.trim() || "";
  const email = document.getElementById("emailInput")?.value.trim() || "";
  const message = document.getElementById("messageInput")?.value.trim() || "";

  if (!name || !email || !message || !email.includes("@")) {
    formStatus.textContent = "Please fill in your name, a valid email, and a message.";
    formStatus.classList.add("error");
    return;
  }

  formStatus.classList.remove("error");
  formStatus.textContent = `Thanks, ${name}! Your message is ready — customize the mailto address in portfolio.js to connect your inbox.`;

  const targetEmail = copyEmailBtn?.getAttribute("data-email") || "hello@verityai.dev";
  const subject = encodeURIComponent(`Portfolio Inquiry from ${name}`);
  const body = encodeURIComponent(`${message}\n\nReply to: ${name} (${email})`);
  window.location.href = `mailto:${targetEmail}?subject=${subject}&body=${body}`;
  contactForm.reset();
});

// Scroll reveal animation
const revealItems = document.querySelectorAll(".reveal");
if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12 }
  );

  revealItems.forEach((item) => observer.observe(item));
} else {
  revealItems.forEach((item) => item.classList.add("is-visible"));
}

// Active nav link highlight on scroll
const sections = document.querySelectorAll("main section[id]");
const navLinkItems = document.querySelectorAll(".nav-link");

window.addEventListener("scroll", () => {
  let activeId = "";
  sections.forEach((section) => {
    const top = section.offsetTop - 120;
    if (window.scrollY >= top) {
      activeId = section.getAttribute("id") || "";
    }
  });

  navLinkItems.forEach((link) => {
    const href = link.getAttribute("href");
    link.classList.toggle("active", href === `#${activeId}`);
  });
});

// Dynamic copyright year
const yearEl = document.getElementById("currentYear");
if (yearEl) {
  yearEl.textContent = String(new Date().getFullYear());
}

// Daily Streak Tracker (persisted across visits in localStorage)
function toLocalDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function updateDailyStreak() {
  const STORAGE_KEY = "verity-daily-streak";
  const now = new Date();
  const todayKey = toLocalDateKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = toLocalDateKey(yesterday);

  let data = {
    currentStreak: 0,
    longestStreak: 0,
    lastVisitDate: "",
    activeDays: []
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        data = {
          currentStreak: Number(parsed.currentStreak) || 0,
          longestStreak: Number(parsed.longestStreak) || 0,
          lastVisitDate: String(parsed.lastVisitDate || ""),
          activeDays: Array.isArray(parsed.activeDays) ? parsed.activeDays : []
        };
      }
    }
  } catch {
    // Ignore storage parse errors
  }

  if (data.lastVisitDate !== todayKey) {
    if (data.lastVisitDate === yesterdayKey) {
      data.currentStreak += 1;
    } else {
      data.currentStreak = 1;
    }
    data.longestStreak = Math.max(data.longestStreak, data.currentStreak);
    data.lastVisitDate = todayKey;
    if (!data.activeDays.includes(todayKey)) {
      data.activeDays.push(todayKey);
      if (data.activeDays.length > 60) {
        data.activeDays = data.activeDays.slice(-60);
      }
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage write errors
    }
  }

  const streakLabel = `${data.currentStreak} ${data.currentStreak === 1 ? "Day" : "Days"} Streak`;
  const heroStreakText = document.getElementById("heroStreakText");
  const streakDaysValue = document.getElementById("streakDaysValue");
  const streakBestValue = document.getElementById("streakBestValue");
  const streakTotalValue = document.getElementById("streakTotalValue");
  const streakWeekGrid = document.getElementById("streakWeekGrid");

  if (heroStreakText) heroStreakText.textContent = streakLabel;
  if (streakDaysValue) streakDaysValue.textContent = String(data.currentStreak);
  if (streakBestValue) streakBestValue.textContent = String(data.longestStreak);
  if (streakTotalValue) streakTotalValue.textContent = String(data.activeDays.length);

  if (streakWeekGrid) {
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const activeSet = new Set(data.activeDays);
    streakWeekGrid.innerHTML = "";
    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date(now);
      d.setDate(d.getDate() - offset);
      const key = toLocalDateKey(d);
      const isActive = activeSet.has(key);

      const cell = document.createElement("div");
      cell.className = `streak-day${isActive ? " active" : ""}`;
      cell.title = `${key}${isActive ? " (Active)" : ""}`;

      const nameEl = document.createElement("span");
      nameEl.textContent = offset === 0 ? "Today" : dayNames[d.getDay()];

      const dotEl = document.createElement("span");
      dotEl.className = "streak-dot";
      dotEl.textContent = isActive ? "✓" : "·";

      cell.appendChild(nameEl);
      cell.appendChild(dotEl);
      streakWeekGrid.appendChild(cell);
    }
  }
}

updateDailyStreak();

// Marked Questions (synced with Verity AI Bookmark button via server + localStorage)
const PORTFOLIO_API_BASE =
  window.location.protocol === "file:" ? "http://localhost:3000" : "";
const BOOKMARK_KEY = "verity-bookmarked-questions";
const markQuestionsBtn = document.getElementById("markQuestionsBtn");
const markQuestionsCount = document.getElementById("markQuestionsCount");
const markedQuestionsModal = document.getElementById("markedQuestionsModal");
const closeMarkedModalBtn = document.getElementById("closeMarkedModalBtn");
const markedQuestionsList = document.getElementById("markedQuestionsList");

function readMarkedQuestions() {
  try {
    const raw = localStorage.getItem(BOOKMARK_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeMarkedQuestions(items) {
  try {
    localStorage.setItem(BOOKMARK_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage errors
  }
}

async function syncMarkedQuestionsFromServer() {
  try {
    const res = await fetch(`${PORTFOLIO_API_BASE}/api/bookmarks`);
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data.bookmarks) && data.bookmarks.length > 0) {
      writeMarkedQuestions(data.bookmarks);
      renderMarkedQuestionsUI();
    }
  } catch {
    // Offline fallback uses localStorage
  }
}

async function toggleMarkedQuestion(questionPayload) {
  const current = readMarkedQuestions();
  const exists = current.some((item) => item && item.id === questionPayload.id);
  const localNext = exists
    ? current.filter((item) => item && item.id !== questionPayload.id)
    : [...current, { ...questionPayload, savedAt: new Date().toISOString() }];
  writeMarkedQuestions(localNext);
  renderMarkedQuestionsUI();

  try {
    const res = await fetch(`${PORTFOLIO_API_BASE}/api/bookmarks/toggle`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(questionPayload)
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.bookmarks)) {
        writeMarkedQuestions(data.bookmarks);
        renderMarkedQuestionsUI();
      }
    }
  } catch {
    // Keep local state if server offline
  }
}

function renderMarkedQuestionsUI() {
  const items = readMarkedQuestions();
  if (markQuestionsCount) {
    markQuestionsCount.textContent = String(items.length);
  }
  if (markQuestionsBtn) {
    markQuestionsBtn.classList.toggle("has-items", items.length > 0);
  }
  if (!markedQuestionsList) return;

  markedQuestionsList.innerHTML = "";
  if (items.length === 0) {
    const empty = document.createElement("p");
    empty.className = "marked-empty";
    empty.textContent =
      "No marked questions yet. Bookmark the Binary Search question below or inside Verity AI.";

    const actions = document.createElement("div");
    actions.className = "marked-item-actions";

    const quickMarkBtn = document.createElement("button");
    quickMarkBtn.type = "button";
    quickMarkBtn.className = "btn btn-secondary btn-xs";
    quickMarkBtn.textContent = "Mark Binary Search (Target 31)";
    quickMarkBtn.addEventListener("click", () => {
      toggleMarkedQuestion({
        id: "binary-search-target-31",
        title: "Binary Search — Target 31",
        arrayText: "[3, 8, 12, 17, 23, 31, 38, 42, 56]",
        target: 31,
        url: "./verity.html"
      });
    });

    const openLink = document.createElement("a");
    openLink.href = "./verity.html";
    openLink.className = "btn btn-primary btn-xs";
    openLink.textContent = "Open Verity AI \u2192";

    actions.appendChild(quickMarkBtn);
    actions.appendChild(openLink);

    markedQuestionsList.appendChild(empty);
    markedQuestionsList.appendChild(actions);
    return;
  }

  for (const q of items) {
    const row = document.createElement("div");
    row.className = "marked-item";

    const info = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = q.title || "Binary Search — Target 31";
    const meta = document.createElement("p");
    meta.textContent = `${q.arrayText || "[3, 8, 12, 17, 23, 31, 38, 42, 56]"} · Target: ${q.target ?? 31}`;
    info.appendChild(title);
    info.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "marked-item-actions";

    const openBtn = document.createElement("a");
    openBtn.href = q.url === "../index.html" || !q.url ? "./verity.html" : q.url;
    openBtn.className = "btn btn-primary btn-xs";
    openBtn.textContent = "Open \u2192";

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn btn-secondary btn-xs";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", () => {
      toggleMarkedQuestion({
        id: q.id || "binary-search-target-31",
        title: q.title || "Binary Search — Target 31"
      });
    });

    actions.appendChild(openBtn);
    actions.appendChild(removeBtn);

    row.appendChild(info);
    row.appendChild(actions);
    markedQuestionsList.appendChild(row);
  }
}

markQuestionsBtn?.addEventListener("click", async () => {
  renderMarkedQuestionsUI();
  markedQuestionsModal?.showModal?.();
  await syncMarkedQuestionsFromServer();
});

closeMarkedModalBtn?.addEventListener("click", () => {
  markedQuestionsModal?.close?.();
});

markedQuestionsModal?.addEventListener("click", (e) => {
  if (e.target === markedQuestionsModal) {
    markedQuestionsModal.close();
  }
});

window.addEventListener("storage", (e) => {
  if (e.key === BOOKMARK_KEY) {
    renderMarkedQuestionsUI();
  }
});

renderMarkedQuestionsUI();
syncMarkedQuestionsFromServer();
