
"use strict";

// ==========================================
// TEMANUANG - APPLICATION SCRIPT
// ==========================================

let currentUser = null;
let financeChart = null;
let budgetEditingFromDashboard = false;
let selectedChartPeriod = "daily";
let activePage = "dashboardPage";

const categoryIcons = {
  "Makanan & Minuman": "🍜",
  "Transportasi": "🚗",
  "Belanja": "🛍️",
  "Pendidikan": "📚",
  "Hiburan": "🎮",
  "Kesehatan": "💊",
  "Tagihan": "🧾",
  "Lainnya": "📦"
};

const pageTitles = {
  dashboardPage: "Dashboard",
  budgetPage: "Anggaran",
  limitPage: "Batas Pengeluaran",
  transactionPage: "Transaksi",
  chartPage: "Grafik Keuangan"
};

function el(id) {
  return document.getElementById(id);
}

function text(id, value) {
  const node = el(id);
  if (node) node.textContent = value;
}

function value(id, newValue) {
  const node = el(id);
  if (node) node.value = newValue;
}

function message(id, content, type = "error") {
  const node = el(id);
  if (!node) return;

  node.textContent = content;
  node.style.color = type === "success"
    ? "var(--primary)"
    : "var(--danger)";
}


// ==========================================
// THEME
// ==========================================

function initializeTheme() {
  const saved = localStorage.getItem("temanuang_theme");
  const prefersDark = window.matchMedia &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;

  if (saved === "dark" || (!saved && prefersDark)) {
    document.body.classList.add("dark");
  }

  updateThemeButton();
}

function toggleTheme() {
  document.body.classList.toggle("dark");

  const dark = document.body.classList.contains("dark");

  localStorage.setItem(
    "temanuang_theme",
    dark ? "dark" : "light"
  );

  updateThemeButton();

  if (financeChart) updateChartTheme();
}

function updateThemeButton() {
  const button = el("themeButton");
  if (!button) return;

  const dark = document.body.classList.contains("dark");

  button.textContent = dark ? "☀" : "☾";
  button.title = dark
    ? "Aktifkan mode terang"
    : "Aktifkan mode gelap";
}

function updateChartTheme() {
  if (!financeChart) return;

  const dark = document.body.classList.contains("dark");
  const textColor = dark ? "#C6D2CB" : "#718079";
  const gridColor = dark ? "#34423A" : "#E8EDE9";

  financeChart.options.scales.x.ticks.color = textColor;
  financeChart.options.scales.y.ticks.color = textColor;
  financeChart.options.scales.x.title.color = textColor;
  financeChart.options.scales.y.grid.color = gridColor;
  financeChart.options.plugins.legend.labels.color = textColor;

  financeChart.update("none");
}

initializeTheme();


// ==========================================
// LOCAL STORAGE
// ==========================================

function getUsers() {
  try {
    const users = JSON.parse(
      localStorage.getItem("temanuang_users")
    );

    return Array.isArray(users) ? users : [];
  } catch (error) {
    console.error("Gagal membaca data pengguna:", error);
    return [];
  }
}

function saveUsers(users) {
  localStorage.setItem(
    "temanuang_users",
    JSON.stringify(users)
  );
}

function currentMonthKey() {
  const now = new Date();

  return `${now.getFullYear()}-${String(
    now.getMonth() + 1
  ).padStart(2, "0")}`;
}

function getCurrentMonthBudget() {
  if (!currentUser) return null;

  const budgets = currentUser.monthlyBudgets || {};
  const budget = budgets[currentMonthKey()];

  return budget === undefined || budget === null
    ? null
    : Number(budget);
}

function getCurrentMonthBudgetDate() {
  if (!currentUser) return `${currentMonthKey()}-01`;

  const key = currentMonthKey();

  return (
    currentUser.monthlyBudgetDates?.[key] ||
    `${key}-01`
  );
}

function updateUser() {
  if (!currentUser) return;

  const users = getUsers();
  const index = users.findIndex(
    user => user.email === currentUser.email
  );

  if (index !== -1) {
    users[index] = currentUser;
    saveUsers(users);
  }
}


// ==========================================
// SCREEN MANAGEMENT
// ==========================================

function showAuthScreen(screenId) {
  const authArea = el("authArea");
  const appLayout = el("appLayout");

  if (appLayout) appLayout.classList.add("hidden");
  if (authArea) authArea.classList.remove("hidden");

  // Sembunyikan tombol floating pada seluruh layar autentikasi.
  const floatingButton = el("floatingTransactionButton");
  if (floatingButton) {
    floatingButton.classList.add("hidden");
  }

  document.querySelectorAll("#authArea .screen").forEach(screen => {
    screen.classList.remove("active");
  });

  const target = el(screenId);

  if (target) {
    target.classList.add("active");
  }

  const userChip = el("userChip");
  if (userChip) userChip.classList.add("hidden");

  window.scrollTo({ top: 0, behavior: "instant" });
}

function showAuth(type) {
  message("authMessage", "");
  message("registerMessage", "");

  showAuthScreen(
    type === "register" ? "registerScreen" : "authScreen"
  );
}


// ==========================================
// SIDEBAR
// ==========================================

function toggleSidebar() {
  const sidebar = el("sidebar");
  const overlay = el("sidebarOverlay");

  if (!sidebar || !overlay) return;

  sidebar.classList.toggle("open");
  overlay.classList.toggle("active");
}

function closeSidebar() {
  const sidebar = el("sidebar");
  const overlay = el("sidebarOverlay");

  if (sidebar) sidebar.classList.remove("open");
  if (overlay) overlay.classList.remove("active");
}


// ==========================================
// PAGE NAVIGATION
// ==========================================

function navigatePage(pageId, button = null) {
  const target = el(pageId);

  if (!target) {
    console.error("Halaman tidak ditemukan:", pageId);
    return;
  }

  document.querySelectorAll(".app-page").forEach(page => {
    page.classList.remove("active");
  });

  target.classList.add("active");

  document.querySelectorAll(".nav-button").forEach(nav => {
    nav.classList.remove("active");
  });

  const activeButton = button ||
    document.querySelector(
      `.nav-button[data-page="${pageId}"]`
    );

  if (activeButton) {
    activeButton.classList.add("active");
  }

  activePage = pageId;

  // Tampilkan tombol hanya di Dashboard dan Anggaran.
  const floatingButton = el("floatingTransactionButton");

  if (floatingButton) {
    const shouldShowFloatingButton =
      pageId === "dashboardPage" ||
      pageId === "budgetPage";

    floatingButton.classList.toggle(
      "hidden",
      !shouldShowFloatingButton
    );
  }

  closeSidebar();

  window.scrollTo({ top: 0, behavior: "smooth" });

  if (pageId === "dashboardPage") {
    renderDashboard();
  }

  if (pageId === "budgetPage") {
    renderBudgetPage();
  }

  if (pageId === "limitPage") {
    renderLimit();
  }

  if (pageId === "transactionPage") {
    renderTransactionSummary();
    renderTransactions();
  }

  if (pageId === "chartPage") {
    renderChart();

    if (financeChart) {
      setTimeout(() => financeChart.resize(), 60);
    }
  }
}


// ==========================================
// AUTHENTICATION
// ==========================================

function register() {
  const name = valueOf("registerName").trim();
  const email = valueOf("registerEmail").trim().toLowerCase();
  const password = valueOf("registerPassword");

  if (!name || !email || !password) {
    message("registerMessage", "Semua kolom harus diisi.");
    return;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    message("registerMessage", "Format email tidak valid.");
    return;
  }

  if (password.length < 6) {
    message(
      "registerMessage",
      "Password minimal terdiri dari 6 karakter."
    );
    return;
  }

  const users = getUsers();

  if (users.some(user => user.email === email)) {
    message(
      "registerMessage",
      "Email sudah terdaftar. Silakan masuk."
    );
    return;
  }

  const newUser = {
    name,
    email,
    password,
    budget: null,
    monthlyBudgets: {},
    monthlyBudgetDates: {},
    limitPeriod: null,
    limitAmount: null,
    expenses: [],
    incomes: []
  };

  users.push(newUser);
  saveUsers(users);

  value("registerName", "");
  value("registerEmail", "");
  value("registerPassword", "");

  startUserSession(newUser);
}

function login() {
  const email = valueOf("loginEmail").trim().toLowerCase();
  const password = valueOf("loginPassword");

  if (!email || !password) {
    message(
      "authMessage",
      "Masukkan email dan password terlebih dahulu."
    );
    return;
  }

  const user = getUsers().find(item =>
    item.email === email && item.password === password
  );

  if (!user) {
    message("authMessage", "Email atau password salah.");
    return;
  }

  startUserSession(user);
}

function valueOf(id) {
  const node = el(id);
  return node ? node.value : "";
}

function startUserSession(user) {
  try {
    currentUser = user;

    if (!Array.isArray(currentUser.expenses)) {
      currentUser.expenses = [];
    }

    if (!Array.isArray(currentUser.incomes)) {
      currentUser.incomes = [];
    }

    if (
      !currentUser.monthlyBudgets ||
      typeof currentUser.monthlyBudgets !== "object"
    ) {
      currentUser.monthlyBudgets = {};

      if (
        currentUser.budget !== null &&
        currentUser.budget !== undefined
      ) {
        currentUser.monthlyBudgets[currentMonthKey()] =
          Number(currentUser.budget);
      }
    }

    if (
      !currentUser.monthlyBudgetDates ||
      typeof currentUser.monthlyBudgetDates !== "object"
    ) {
      currentUser.monthlyBudgetDates = {};
    }

    if (currentUser.limitPeriod === undefined) {
      currentUser.limitPeriod = null;
    }

    if (currentUser.limitAmount === undefined) {
      currentUser.limitAmount = null;
    }

    updateUser();

    text("userChipName", currentUser.name);
    text("userAvatar", currentUser.name.charAt(0).toUpperCase());
    text("sidebarUserName", currentUser.name);
    text("sidebarAvatar", currentUser.name.charAt(0).toUpperCase());

    if (getCurrentMonthBudget() === null) {
      budgetEditingFromDashboard = false;

      text("budgetTitle", "Anggaran Bulanan");
      text(
        "budgetDescription",
        "Tentukan jumlah anggaran yang kamu miliki untuk satu bulan."
      );

      value("monthlyBudget", "");
      message("budgetMessage", "");

      const cancel = el("cancelBudgetButton");
      if (cancel) cancel.classList.add("hidden");

      showAuthScreen("budgetScreen");
    } else {
      showDashboard();
    }

  } catch (error) {
    console.error("Kesalahan saat membuka sesi:", error);
    message(
      "authMessage",
      "Terjadi kesalahan saat membuka akun. Periksa Console."
    );
  }
}


// ==========================================
// BUDGET EDITOR
// ==========================================

function openBudgetEditor() {
  if (!currentUser) return;

  budgetEditingFromDashboard = true;

  text("budgetTitle", "Edit Anggaran Bulanan");
  text(
    "budgetDescription",
    "Sesuaikan anggaran bulan ini dengan kondisi pemasukanmu."
  );

  value("monthlyBudget", getCurrentMonthBudget() ?? "");
  message("budgetMessage", "");

  const cancel = el("cancelBudgetButton");
  if (cancel) cancel.classList.remove("hidden");

  showAuthScreen("budgetScreen");
}

function cancelBudgetEdit() {
  if (!budgetEditingFromDashboard) return;

  budgetEditingFromDashboard = false;
  showDashboard();
}

function saveBudget() {
  if (!currentUser) return;

  const raw = valueOf("monthlyBudget");
  const budget = Number(raw);

  if (
    raw.trim() === "" ||
    !Number.isFinite(budget) ||
    budget < 0
  ) {
    message("budgetMessage", "Masukkan anggaran yang valid.");
    return;
  }

  if (!currentUser.monthlyBudgets) {
    currentUser.monthlyBudgets = {};
  }

  if (!currentUser.monthlyBudgetDates) {
    currentUser.monthlyBudgetDates = {};
  }

  currentUser.monthlyBudgets[currentMonthKey()] = budget;
  currentUser.monthlyBudgetDates[currentMonthKey()] = todayString();
  currentUser.budget = budget;

  updateUser();

  budgetEditingFromDashboard = false;
  showDashboard();
}


// ==========================================
// DASHBOARD ENTRY
// ==========================================

function showDashboard() {
  if (!currentUser) return;

  const authArea = el("authArea");
  const appLayout = el("appLayout");

  if (authArea) authArea.classList.add("hidden");
  if (appLayout) appLayout.classList.remove("hidden");

  const chip = el("userChip");
  if (chip) chip.classList.remove("hidden");

  text("welcomeText", "Halo, " + currentUser.name + "!");
  text("userChipName", currentUser.name);
  text("userAvatar", currentUser.name.charAt(0).toUpperCase());
  text("sidebarUserName", currentUser.name);
  text("sidebarAvatar", currentUser.name.charAt(0).toUpperCase());

  const today = todayString();

  value("transactionDate", today);

  const dateInput = el("transactionDate");
  if (dateInput) dateInput.max = today;

  value("transactionMonthFilter", currentMonthKey());

  value("limitPeriod", currentUser.limitPeriod || "daily");
  value("limitAmount", currentUser.limitAmount ?? "");

  const dateLabel = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(new Date());

  text("currentDateLabel", dateLabel);
  text("topDateLabel", dateLabel);

  updateLimitLabel();

  navigatePage("dashboardPage");
}


// ==========================================
// DATE HELPERS
// ==========================================

function todayString() {
  const now = new Date();

  return `${now.getFullYear()}-${String(
    now.getMonth() + 1
  ).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}

function getDate(input) {
  const [year, month, day] = input.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(
    date.getMonth() + 1
  ).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function getWeekStart(input) {
  const date = getDate(input);
  const day = date.getDay();

  date.setDate(date.getDate() - (day === 0 ? 6 : day - 1));

  return date;
}

function getCurrentMonthTransactions(items) {
  const key = currentMonthKey();

  return items.filter(item =>
    item.date && item.date.startsWith(key)
  );
}

function sumTransactions(items) {
  return items.reduce(
    (total, item) => total + Number(item.amount || 0),
    0
  );
}

function getPeriodExpenses(period) {
  if (!currentUser) return [];

  const today = todayString();
  const now = getDate(today);

  return currentUser.expenses.filter(item => {
    if (!item.date) return false;

    const date = getDate(item.date);

    if (period === "daily") {
      return item.date === today;
    }

    if (period === "weekly") {
      const start = getWeekStart(today);
      const end = new Date(start);
      end.setDate(end.getDate() + 7);

      return date >= start && date < end;
    }

    if (period === "monthly") {
      return (
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth()
      );
    }

    return false;
  });
}


// ==========================================
// DASHBOARD RENDERING
// ==========================================

function renderDashboard() {
  if (!currentUser) return;

  const budget = getCurrentMonthBudget() || 0;

  const incomeTransactions = sumTransactions(
    getCurrentMonthTransactions(currentUser.incomes)
  );

  const expenses = sumTransactions(
    getCurrentMonthTransactions(currentUser.expenses)
  );

  const income = budget + incomeTransactions;
  const remaining = income - expenses;

  text("displayBudget", rupiah(budget));
  text("totalIncome", rupiah(income));
  text("totalExpense", rupiah(expenses));
  text("remainingBudget", rupiah(remaining));

  text("dashboardIncome", rupiah(income));
  text("dashboardExpense", rupiah(expenses));
  text("dashboardRemaining", rupiah(remaining));

  renderExpenseUsage(income, expenses);
  renderDashboardRecentTransactions();
  renderDashboardLimitSummary();

  renderBudgetPage();
  renderLimit();
  renderTransactionSummary();
  renderTransactions();

  updateChartSummary();

  if (activePage === "chartPage") {
    renderChart();
  }
}

function renderExpenseUsage(income, expense) {
  const label = el("expenseUsage");
  const number = el("totalExpense");
  const progress = el("expenseProgress");

  if (!label || !number || !progress) return;

  const percentage = income > 0 ? expense / income * 100 : 0;

  let colorClass = "";

  if (percentage >= 80) colorClass = "red";
  else if (percentage >= 50) colorClass = "yellow";

  label.className = "usage-text " + colorClass;

  number.className =
    "summary-value " + (percentage >= 80 ? "expense-color" : "");

  label.textContent = income <= 0
    ? "Belum ada pemasukan"
    : `Terpakai ${Math.round(percentage)}% dari pemasukan`;

  progress.className = "expense-progress-fill " + colorClass;
  progress.style.width = Math.min(percentage, 100) + "%";
}


// ==========================================
// BUDGET PAGE
// ==========================================

function renderBudgetPage() {
  if (!currentUser) return;

  const budget = getCurrentMonthBudget() || 0;

  const incomeTransactions = sumTransactions(
    getCurrentMonthTransactions(currentUser.incomes)
  );

  const expenses = sumTransactions(
    getCurrentMonthTransactions(currentUser.expenses)
  );

  const income = budget + incomeTransactions;
  const remaining = income - expenses;

  text("budgetPageAmount", rupiah(budget));
  text("budgetIncome", rupiah(income));
  text("budgetExpense", rupiah(expenses));
  text("budgetRemaining", rupiah(remaining));

  const percentage = income > 0 ? expenses / income * 100 : 0;

  text("budgetUsageLabel", Math.round(percentage) + "%");
  text("budgetUsedText", "Terpakai " + rupiah(expenses));
  text(
    "budgetAvailableText",
    "Tersedia " + rupiah(remaining)
  );

  const progress = el("budgetUsageProgress");

  if (progress) {
    progress.style.width = Math.min(percentage, 100) + "%";
    progress.className =
      "expense-progress-fill" +
      (percentage >= 80 ? " red" : percentage >= 50 ? " yellow" : "");
  }
}

// Alias untuk pemanggilan navigasi.
function updateBudgetPage() {
  renderBudgetPage();
}


// ==========================================
// LIMIT
// ==========================================

function updateLimitLabel() {
  const period = valueOf("limitPeriod");

  const names = {
    daily: "Harian",
    weekly: "Mingguan",
    monthly: "Bulanan"
  };

  text(
    "limitLabel",
    "Batas Pengeluaran " + (names[period] || "Harian") + " (Rp)"
  );
}

function saveLimit() {
  if (!currentUser) return;

  const period = valueOf("limitPeriod");
  const raw = valueOf("limitAmount");
  const amount = Number(raw);

  if (
    raw.trim() === "" ||
    !Number.isFinite(amount) ||
    amount < 0
  ) {
    message("limitMessage", "Masukkan nominal batas yang valid.");
    return;
  }

  currentUser.limitPeriod = period;
  currentUser.limitAmount = amount;

  updateUser();

  message(
    "limitMessage",
    "Batas pengeluaran berhasil disimpan.",
    "success"
  );

  renderLimit();
  renderDashboardLimitSummary();
}

function renderLimit() {
  if (!currentUser) return;

  const area = el("summaryArea");
  if (!area) return;

  area.innerHTML = "";

  const period = currentUser.limitPeriod;
  const limit = currentUser.limitAmount;

  if (period === null || limit === null || limit === undefined) {
    area.innerHTML =
      '<div class="success-box">Tentukan batas pengeluaran untuk mulai memantau penggunaan keuanganmu.</div>';
    return;
  }

  const names = {
    daily: "Harian",
    weekly: "Mingguan",
    monthly: "Bulanan"
  };

  const spent = sumTransactions(getPeriodExpenses(period));
  const remaining = limit - spent;
  const exceeded = spent > limit;
  const reached = spent === limit && limit > 0;

  const percentage = limit > 0
    ? Math.min(spent / limit * 100, 100)
    : (spent > 0 ? 100 : 0);

  const alert = document.createElement("div");

  alert.className = exceeded || reached
    ? "warning-box"
    : "success-box";

  alert.textContent = exceeded
    ? `⚠️ Pengeluaran ${names[period].toLowerCase()} melebihi batas sebesar ${rupiah(spent - limit)}.`
    : reached
      ? "⚠️ Pengeluaran sudah mencapai batas yang ditentukan."
      : "Pengeluaran masih dalam batas yang ditentukan.";

  const info = document.createElement("div");
  info.className = "limit-info";

  const title = document.createElement("div");
  title.className = "limit-title";
  title.textContent = "Batas Pengeluaran " + names[period];

  const spentText = document.createElement("p");
  spentText.textContent = "Terpakai: " + rupiah(spent);

  const limitText = document.createElement("p");
  limitText.textContent = "Batas: " + rupiah(limit);

  const remainingText = document.createElement("p");
  remainingText.textContent = exceeded
    ? "Kelebihan: " + rupiah(spent - limit)
    : "Sisa batas: " + rupiah(remaining);

  const progress = document.createElement("div");
  progress.className = "progress";

  const fill = document.createElement("div");
  fill.className = "progress-fill" + (exceeded ? " over" : "");
  fill.style.width = percentage + "%";

  progress.appendChild(fill);
  info.append(title, spentText, limitText, remainingText, progress);
  area.append(alert, info);
}

function renderDashboardLimitSummary() {
  const area = el("dashboardLimitSummary");
  if (!area || !currentUser) return;

  area.innerHTML = "";

  const period = currentUser.limitPeriod;
  const limit = currentUser.limitAmount;

  if (!period || limit === null || limit === undefined) {
    area.innerHTML =
      '<div class="empty">Belum ada batas pengeluaran.</div>';
    return;
  }

  const names = {
    daily: "Harian",
    weekly: "Mingguan",
    monthly: "Bulanan"
  };

  const spent = sumTransactions(getPeriodExpenses(period));
  const percentage = limit > 0 ? spent / limit * 100 : 0;

  const title = document.createElement("p");
  title.textContent = "Batas " + names[period] + ": " + rupiah(limit);

  const detail = document.createElement("p");
  detail.textContent = "Terpakai: " + rupiah(spent);

  const progress = document.createElement("div");
  progress.className = "expense-progress";

  const fill = document.createElement("div");
  fill.className =
    "expense-progress-fill" +
    (percentage >= 100 ? " red" : percentage >= 80 ? " yellow" : "");

  fill.style.width = Math.min(percentage, 100) + "%";

  progress.appendChild(fill);
  area.append(title, detail, progress);
}


// ==========================================
// TRANSACTIONS
// ==========================================

function addTransaction() {
  if (!currentUser) return;

  const category = valueOf("transactionCategory");
  const raw = valueOf("transactionAmount");
  const amount = Number(raw);

  const descriptionInput =
    valueOf("transactionDescription").trim();

  const description = descriptionInput || category;
  const date = valueOf("transactionDate");

  if (
    !category ||
    raw.trim() === "" ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    !date ||
    date > todayString()
  ) {
    message(
      "transactionMessage",
      "Pilih kategori, masukkan nominal, dan pastikan tanggal valid."
    );
    return;
  }

  currentUser.expenses.push({
    id: Date.now(),
    description,
    category,
    amount,
    date
  });

  updateUser();

  value("transactionDescription", "");
  value("transactionCategory", "");
  value("transactionAmount", "");

  message(
    "transactionMessage",
    "Pengeluaran berhasil dicatat.",
    "success"
  );

  renderDashboard();
}

function renderTransactions() {
  if (!currentUser) return;

  const list = el("transactionList");
  if (!list) return;

  const filter = valueOf("transactionMonthFilter");

  list.innerHTML = "";

  const all = [
    ...currentUser.incomes.map(item => ({
      ...item,
      type: "income"
    })),
    ...currentUser.expenses.map(item => ({
      ...item,
      type: "expense"
    }))
  ]
    .filter(item => !filter || (item.date || "").startsWith(filter))
    .sort((a, b) =>
      (b.date || "").localeCompare(a.date || "") ||
      Number(b.id || 0) - Number(a.id || 0)
    );

  text("transactionCount", all.length + " transaksi");

  if (all.length === 0) {
    list.innerHTML =
      '<div class="empty">Belum ada transaksi pada bulan yang dipilih.</div>';
    return;
  }

  all.forEach(item => {
    const row = document.createElement("div");
    row.className = "transaction";

    const left = document.createElement("div");
    left.className = "transaction-left";

    const icon = document.createElement("div");
    icon.className = "category-icon";
    icon.textContent = item.type === "income"
      ? "💰"
      : (categoryIcons[item.category] || "📦");

    const info = document.createElement("div");
    info.className = "transaction-info";

    const description = document.createElement("strong");
    description.textContent = item.description || "Transaksi";

    const date = document.createElement("small");
    date.textContent = item.type === "income"
      ? (item.date || "") + " · Pemasukan"
      : (item.date || "") + " · " + (item.category || "Lainnya");

    info.append(description, date);
    left.append(icon, info);

    const right = document.createElement("div");
    right.className = "transaction-right";

    const amount = document.createElement("div");
    amount.className =
      "transaction-amount " +
      (item.type === "income" ? "income-color" : "expense-color");

    amount.textContent =
      (item.type === "income" ? "+ " : "− ") +
      rupiah(item.amount);

    const remove = document.createElement("button");
    remove.className = "delete-button";
    remove.textContent = "Hapus";
    remove.onclick = () => deleteTransaction(item.id, item.type);

    right.append(amount, remove);
    row.append(left, right);
    list.appendChild(row);
  });
}

function renderTransactionSummary() {
  if (!currentUser) return;

  const income = (getCurrentMonthBudget() || 0) +
    sumTransactions(getCurrentMonthTransactions(currentUser.incomes));

  const expenses = sumTransactions(
    getCurrentMonthTransactions(currentUser.expenses)
  );

  const count =
    getCurrentMonthTransactions(currentUser.incomes).length +
    getCurrentMonthTransactions(currentUser.expenses).length;

  text("transactionIncomeSummary", rupiah(income));
  text("transactionExpenseSummary", rupiah(expenses));
  text("transactionTotalSummary", count);
}

function deleteTransaction(id, type) {
  if (!currentUser) return;

  if (!confirm("Hapus catatan transaksi ini?")) return;

  if (type === "income") {
    currentUser.incomes = currentUser.incomes.filter(
      item => item.id !== id
    );
  } else {
    currentUser.expenses = currentUser.expenses.filter(
      item => item.id !== id
    );
  }

  updateUser();
  renderDashboard();
}


// ==========================================
// DASHBOARD RECENT TRANSACTIONS
// ==========================================

function renderDashboardRecentTransactions() {
  const list = el("dashboardRecentTransactions");
  if (!list || !currentUser) return;

  list.innerHTML = "";

  const all = [
    ...currentUser.incomes.map(item => ({
      ...item,
      type: "income"
    })),
    ...currentUser.expenses.map(item => ({
      ...item,
      type: "expense"
    }))
  ].sort((a, b) =>
    (b.date || "").localeCompare(a.date || "") ||
    Number(b.id || 0) - Number(a.id || 0)
  ).slice(0, 5);

  if (all.length === 0) {
    list.innerHTML =
      '<div class="empty">Belum ada transaksi.</div>';
    return;
  }

  all.forEach(item => {
    const row = document.createElement("div");
    row.className = "transaction";

    const left = document.createElement("div");
    left.className = "transaction-left";

    const icon = document.createElement("div");
    icon.className = "category-icon";
    icon.textContent = item.type === "income"
      ? "💰"
      : (categoryIcons[item.category] || "📦");

    const info = document.createElement("div");
    info.className = "transaction-info";

    const title = document.createElement("strong");
    title.textContent = item.description || "Transaksi";

    const date = document.createElement("small");
    date.textContent = item.date || "";

    info.append(title, date);
    left.append(icon, info);

    const amount = document.createElement("div");
    amount.className =
      "transaction-amount " +
      (item.type === "income" ? "income-color" : "expense-color");

    amount.textContent =
      (item.type === "income" ? "+ " : "− ") +
      rupiah(item.amount);

    row.append(left, amount);
    list.appendChild(row);
  });
}


// ==========================================
// CHART SUMMARY
// ==========================================

function updateChartSummary() {
  if (!currentUser) return;

  const income = (getCurrentMonthBudget() || 0) +
    sumTransactions(getCurrentMonthTransactions(currentUser.incomes));

  const expenses = sumTransactions(
    getCurrentMonthTransactions(currentUser.expenses)
  );

  text("chartIncomeSummary", rupiah(income));
  text("chartExpenseSummary", rupiah(expenses));
  text("chartBalanceSummary", rupiah(income - expenses));
}


// ==========================================
// CHART DATA
// ==========================================

function changeChartPeriod(period, button) {
  selectedChartPeriod = period;

  document.querySelectorAll(".chart-period button").forEach(item => {
    item.classList.remove("active");
  });

  if (button) {
    button.classList.add("active");
  } else {
    const target = document.querySelector(
      `.chart-period button[data-period="${period}"]`
    );
    if (target) target.classList.add("active");
  }

  const labels = {
    daily: "Tampilan harian",
    weekly: "Tampilan mingguan",
    monthly: "Tampilan bulanan"
  };

  text("chartPeriodLabel", labels[period] || labels.daily);

  renderChart();
}

function getChartDataForRange(startDate, endDate) {
  const labels = [];
  const incomeData = [];
  const expenseData = [];

  const cursor = new Date(startDate);

  while (cursor < endDate) {
    const key = dateKey(cursor);

    labels.push(String(cursor.getDate()));

    let income = 0;
    let expense = 0;

    Object.keys(currentUser.monthlyBudgets || {}).forEach(monthKey => {
      const budgetDate =
        currentUser.monthlyBudgetDates?.[monthKey] ||
        `${monthKey}-01`;

      if (budgetDate === key) {
        income += Number(
          currentUser.monthlyBudgets[monthKey] || 0
        );
      }
    });

    currentUser.incomes.forEach(item => {
      if (item.date === key) income += Number(item.amount);
    });

    currentUser.expenses.forEach(item => {
      if (item.date === key) expense += Number(item.amount);
    });

    if (
      !Object.keys(currentUser.monthlyBudgets || {}).length &&
      Number(currentUser.budget || 0) > 0 &&
      key === `${currentMonthKey()}-01`
    ) {
      income += Number(currentUser.budget);
    }

    incomeData.push(income);
    expenseData.push(expense);

    cursor.setDate(cursor.getDate() + 1);
  }

  return { labels, incomeData, expenseData };
}

function getMonthlyChartData() {
  const labels = [];
  const incomeData = [];
  const expenseData = [];

  const now = new Date();

  for (let offset = 5; offset >= 0; offset--) {
    const date = new Date(
      now.getFullYear(),
      now.getMonth() - offset,
      1
    );

    const key =
      `${date.getFullYear()}-${String(
        date.getMonth() + 1
      ).padStart(2, "0")}`;

    labels.push(
      new Intl.DateTimeFormat("id-ID", {
        month: "short",
        year: "2-digit"
      }).format(date)
    );

    let income = 0;
    let expense = 0;

    if (currentUser.monthlyBudgets?.[key] !== undefined) {
      income += Number(currentUser.monthlyBudgets[key] || 0);
    } else if (
      offset === 0 &&
      currentUser.budget !== null &&
      currentUser.budget !== undefined
    ) {
      income += Number(currentUser.budget || 0);
    }

    currentUser.incomes.forEach(item => {
      if (item.date?.startsWith(key)) {
        income += Number(item.amount);
      }
    });

    currentUser.expenses.forEach(item => {
      if (item.date?.startsWith(key)) {
        expense += Number(item.amount);
      }
    });

    incomeData.push(income);
    expenseData.push(expense);
  }

  return { labels, incomeData, expenseData };
}

function renderChart() {
  if (!currentUser) return;

  const canvas = el("financeChart");

  if (!canvas) return;

  if (typeof Chart === "undefined") {
    text(
      "chartMonthLabel",
      "Grafik tidak dapat dimuat. Periksa koneksi internet untuk memuat Chart.js."
    );
    return;
  }

  const now = new Date();

  let labels = [];
  let incomeData = [];
  let expenseData = [];
  let description = "";

  if (selectedChartPeriod === "daily") {
    const start = new Date(
      now.getFullYear(),
      now.getMonth(),
      1
    );

    const end = new Date(
      now.getFullYear(),
      now.getMonth() + 1,
      1
    );

    const data = getChartDataForRange(start, end);

    labels = data.labels;
    incomeData = data.incomeData;
    expenseData = data.expenseData;

    description =
      "Pergerakan pemasukan dan pengeluaran harian pada " +
      new Intl.DateTimeFormat("id-ID", {
        month: "long",
        year: "numeric"
      }).format(now) + ".";

  } else if (selectedChartPeriod === "weekly") {
    const start = getWeekStart(todayString());
    const end = new Date(start);
    end.setDate(end.getDate() + 7);

    const data = getChartDataForRange(start, end);

    labels = [
      "Senin", "Selasa", "Rabu", "Kamis",
      "Jumat", "Sabtu", "Minggu"
    ];

    incomeData = data.incomeData;
    expenseData = data.expenseData;

    const endLabel = new Date(end);
    endLabel.setDate(endLabel.getDate() - 1);

    description =
      "Pergerakan keuangan minggu ini (" +
      new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "short"
      }).format(start) +
      " – " +
      new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric"
      }).format(endLabel) + ").";

  } else {
    const data = getMonthlyChartData();

    labels = data.labels;
    incomeData = data.incomeData;
    expenseData = data.expenseData;

    description =
      "Perbandingan pemasukan dan pengeluaran selama enam bulan terakhir.";
  }

  text("chartMonthLabel", description);

  const chartData = {
    labels,
    datasets: [
      {
        label: "Pemasukan",
        data: incomeData,
        backgroundColor: "#4D917B",
        borderRadius: 6,
        borderSkipped: false,
        categoryPercentage: 0.7,
        barPercentage: 0.8
      },
      {
        label: "Pengeluaran",
        data: expenseData,
        backgroundColor: "#D98A8A",
        borderRadius: 6,
        borderSkipped: false,
        categoryPercentage: 0.7,
        barPercentage: 0.8
      }
    ]
  };

  if (financeChart) {
    financeChart.data = chartData;
    financeChart.options.scales.x.title.text =
      selectedChartPeriod === "monthly" ? "Bulan" : "Hari";

    financeChart.update();
    return;
  }

  const dark = document.body.classList.contains("dark");
  const textColor = dark ? "#C6D2CB" : "#718079";
  const gridColor = dark ? "#34423A" : "#E8EDE9";

  try {
    financeChart = new Chart(canvas, {
      type: "bar",
      data: chartData,

      options: {
        responsive: true,
        maintainAspectRatio: false,

        animation: {
          duration: 650,
          easing: "easeOutQuart"
        },

        interaction: {
          mode: "index",
          intersect: false
        },

        plugins: {
          legend: {
            position: "bottom",
            labels: {
              usePointStyle: true,
              padding: 18,
              color: textColor,
              font: {
                family: "DM Sans",
                size: 11
              }
            }
          },

          tooltip: {
            callbacks: {
              label: context =>
                context.dataset.label + ": " +
                rupiah(context.raw)
            }
          }
        },

        scales: {
          x: {
            ticks: { color: textColor },

            title: {
              display: true,
              text: selectedChartPeriod === "monthly"
                ? "Bulan"
                : "Hari",
              color: textColor,
              font: {
                family: "DM Sans",
                size: 11
              }
            },

            grid: { display: false }
          },

          y: {
            beginAtZero: true,

            ticks: {
              color: textColor,
              callback: number =>
                "Rp" + Number(number).toLocaleString("id-ID")
            },

            grid: { color: gridColor }
          }
        }
      }
    });
  } catch (error) {
    console.error("Grafik gagal dibuat:", error);
    text("chartMonthLabel", "Grafik gagal dimuat.");
  }
}


// ==========================================
// CURRENCY
// ==========================================

function rupiah(amount) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(Number(amount) || 0);
}


// ==========================================
// LOGOUT
// ==========================================

function logout() {
  if (financeChart) {
    financeChart.destroy();
    financeChart = null;
  }

  currentUser = null;
  budgetEditingFromDashboard = false;
  selectedChartPeriod = "daily";
  activePage = "dashboardPage";

  closeSidebar();

  document.querySelectorAll(".chart-period button").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.period === "daily"
    );
  });

  value("loginEmail", "");
  value("loginPassword", "");

  message("authMessage", "");

  showAuthScreen("authScreen");
}


// ==========================================
// EVENT LISTENERS
// ==========================================

const limitPeriodElement = el("limitPeriod");

if (limitPeriodElement) {
  limitPeriodElement.addEventListener("change", () => {
    updateLimitLabel();
    value("limitAmount", "");
    message("limitMessage", "");
  });
}

const loginPasswordElement = el("loginPassword");

if (loginPasswordElement) {
  loginPasswordElement.addEventListener("keydown", event => {
    if (event.key === "Enter") login();
  });
}

const registerPasswordElement = el("registerPassword");

if (registerPasswordElement) {
  registerPasswordElement.addEventListener("keydown", event => {
    if (event.key === "Enter") register();
  });
}

const transactionFilterElement = el("transactionMonthFilter");

if (transactionFilterElement) {
  transactionFilterElement.addEventListener("change", () => {
    renderTransactions();
  });
}

// Pastikan halaman awal yang terlihat adalah login.
showAuthScreen("authScreen");
