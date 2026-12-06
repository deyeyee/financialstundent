
"use strict";

// ======================================================
// TEMANUANG — PERSONAL FINANCE
// Complete Application Script
// Manual Transaction + Browser OCR + IndexedDB
// ======================================================

const STORAGE_KEY = "temanuang_users";
const RECEIPT_DB_NAME = "TemanUangReceipts";
const RECEIPT_DB_VERSION = 1;
const RECEIPT_STORE_NAME = "receipts";

let currentUser = null;
let financeChart = null;
let budgetEditingFromDashboard = false;
let selectedChartPeriod = "daily";
let activePage = "dashboardPage";

let selectedReceiptFile = null;
let selectedReceiptBlob = null;
let scannerWorker = null;
let scannerBusy = false;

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

// ======================================================
// GENERAL HELPERS
// ======================================================

function $(id) {
  return document.getElementById(id);
}

function formatRupiah(value) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(Number(value) || 0);
}

function formatNumber(value) {
  return new Intl.NumberFormat("id-ID").format(Number(value) || 0);
}

function getToday() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function getCurrentMonth() {
  return getToday().slice(0, 7);
}

function getMonthName(date = new Date()) {
  return date.toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric"
  });
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function showMessage(elementId, message, type = "success") {
  const element = $(elementId);
  if (!element) return;

  element.textContent = message;
  element.className = `message ${type}`;

  element.style.display = message ? "block" : "";
}

function clearMessage(elementId) {
  const element = $(elementId);
  if (!element) return;

  element.textContent = "";
  element.className = "message";
}

function getInitial(name) {
  return String(name || "T").trim().charAt(0).toUpperCase() || "T";
}

function isSameMonth(date, month = getCurrentMonth()) {
  return String(date || "").slice(0, 7) === month;
}

function getMonthExpenses(user = currentUser, month = getCurrentMonth()) {
  if (!user) return [];

  return (user.expenses || []).filter(item =>
    isSameMonth(item.date, month)
  );
}

function getExpenseTotal(expenses) {
  return expenses.reduce((total, item) =>
    total + Number(item.amount || 0), 0
  );
}

function getMonthlyBudget(user = currentUser) {
  if (!user) return 0;

  return Number(
    user.budget ??
    user.monthlyBudget ??
    user.monthly_budget ??
    0
  ) || 0;
}

function getMonthlyIncome(user = currentUser) {
  // Pemasukan TemanUang mengikuti anggaran bulanan.
  // Array incomes tetap dipertahankan agar data lama tidak hilang.
  return getMonthlyBudget(user);
}

function getRemainingBudget(user = currentUser, month = getCurrentMonth()) {
  const budget = getMonthlyBudget(user);
  const expenses = getExpenseTotal(getMonthExpenses(user, month));

  return budget - expenses;
}

function getUsagePercentage(expenses, budget) {
  if (budget <= 0) return 0;
  return Math.round((expenses / budget) * 100);
}

function getUsers() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.error("Gagal membaca data pengguna:", error);
    return [];
  }
}

function saveUsers(users) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(users));
}

function saveCurrentUser() {
  if (!currentUser) return;

  const users = getUsers();
  const index = users.findIndex(user =>
    user.id === currentUser.id ||
    user.email === currentUser.email
  );

  if (index === -1) {
    users.push(currentUser);
  } else {
    users[index] = currentUser;
  }

  saveUsers(users);
}

function normalizeUser(user) {
  if (!user) return null;

  if (!Array.isArray(user.expenses)) user.expenses = [];
  if (!Array.isArray(user.incomes)) user.incomes = [];

  if (!Array.isArray(user.limits)) {
    if (user.limits && typeof user.limits === "object") {
      user.limits = Object.entries(user.limits).map(([period, amount]) => ({
        period,
        amount: Number(amount) || 0
      }));
    } else {
      user.limits = [];
    }
  }

  if (user.budget === undefined && user.monthlyBudget !== undefined) {
    user.budget = Number(user.monthlyBudget) || 0;
  }

  if (user.budget === undefined) {
    user.budget = Number(user.monthly_budget) || 0;
  }

  return user;
}

// ======================================================
// DATE AND INITIALIZATION
// ======================================================

function initializeApp() {
  const today = getToday();

  if ($("transactionDate")) {
    $("transactionDate").value = today;
  }

  if ($("receiptDate")) {
    $("receiptDate").value = today;
  }

  if ($("transactionMonthFilter")) {
    $("transactionMonthFilter").value = getCurrentMonth();
  }

  updateDateLabels();
  initializeTheme();
  initializeReceiptInputs();
  initializeLimitForm();

  const savedUserId = localStorage.getItem("temanuang_active_user");

  if (savedUserId) {
    const users = getUsers();
    const foundUser = users.find(user =>
      String(user.id) === String(savedUserId)
    );

    if (foundUser) {
      currentUser = normalizeUser(foundUser);
      openUserSession();
    }
  }
}

function updateDateLabels() {
  const now = new Date();

  const formatted = now.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  });

  if ($("topDateLabel")) $("topDateLabel").textContent = formatted;
  if ($("currentDateLabel")) $("currentDateLabel").textContent = formatted;
}

// ======================================================
// AUTHENTICATION
// ======================================================

function showAuth(screen) {
  ["authScreen", "registerScreen", "budgetScreen"].forEach(id => {
    const element = $(id);
    if (element) element.classList.remove("active");
  });

  const target = screen === "register" ? "registerScreen" : "authScreen";
  if ($(target)) $(target).classList.add("active");

  if ($("authArea")) $("authArea").classList.remove("hidden");
  if ($("appLayout")) $("appLayout").classList.add("hidden");

  clearMessage("authMessage");
  clearMessage("registerMessage");
}

function register() {
  const name = $("registerName")?.value.trim();
  const email = $("registerEmail")?.value.trim().toLowerCase();
  const password = $("registerPassword")?.value;

  if (!name || !email || !password) {
    showMessage("registerMessage", "Lengkapi semua data terlebih dahulu.", "error");
    return;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showMessage("registerMessage", "Format email belum benar.", "error");
    return;
  }

  if (password.length < 6) {
    showMessage("registerMessage", "Password minimal 6 karakter.", "error");
    return;
  }

  const users = getUsers();

  if (users.some(user => user.email?.toLowerCase() === email)) {
    showMessage("registerMessage", "Email sudah terdaftar. Silakan masuk.", "error");
    return;
  }

  const newUser = {
    id: String(Date.now()),
    name,
    email,
    password,
    budget: 0,
    expenses: [],
    incomes: [],
    limits: [],
    createdAt: new Date().toISOString()
  };

  users.push(newUser);
  saveUsers(users);

  currentUser = normalizeUser(newUser);
  localStorage.setItem("temanuang_active_user", currentUser.id);

  $("registerName").value = "";
  $("registerEmail").value = "";
  $("registerPassword").value = "";

  openBudgetScreen(false);
}

function login() {
  const email = $("loginEmail")?.value.trim().toLowerCase();
  const password = $("loginPassword")?.value;

  if (!email || !password) {
    showMessage("authMessage", "Masukkan email dan password terlebih dahulu.", "error");
    return;
  }

  const users = getUsers();

  const foundUser = users.find(user =>
    user.email?.toLowerCase() === email &&
    user.password === password
  );

  if (!foundUser) {
    showMessage("authMessage", "Email atau password tidak sesuai.", "error");
    return;
  }

  currentUser = normalizeUser(foundUser);
  localStorage.setItem("temanuang_active_user", currentUser.id);

  $("loginPassword").value = "";

  if (getMonthlyBudget() > 0) {
    openUserSession();
  } else {
    openBudgetScreen(false);
  }
}

function logout() {
  saveCurrentUser();

  currentUser = null;
  localStorage.removeItem("temanuang_active_user");

  if ($("appLayout")) $("appLayout").classList.add("hidden");
  if ($("authArea")) $("authArea").classList.remove("hidden");

  closeSidebar();
  showAuth("login");
}

function openBudgetScreen(isEditing = false) {
  if ($("authArea")) $("authArea").classList.remove("hidden");
  if ($("appLayout")) $("appLayout").classList.add("hidden");

  ["authScreen", "registerScreen", "budgetScreen"].forEach(id => {
    $(id)?.classList.remove("active");
  });

  $("budgetScreen")?.classList.add("active");

  $("budgetTitle").textContent = isEditing
    ? "Edit Anggaran Bulanan"
    : "Anggaran Bulanan";

  $("budgetDescription").textContent = isEditing
    ? "Sesuaikan anggaran bulanan yang kamu miliki."
    : "Tentukan jumlah anggaran yang kamu miliki untuk satu bulan.";

  $("monthlyBudget").value = getMonthlyBudget() || "";
  $("cancelBudgetButton")?.classList.toggle("hidden", !isEditing);

  budgetEditingFromDashboard = isEditing;
  clearMessage("budgetMessage");
}

function saveBudget() {
  if (!currentUser) return;

  const amount = Number($("monthlyBudget")?.value);

  if (!Number.isFinite(amount) || amount <= 0) {
    showMessage("budgetMessage", "Masukkan nominal anggaran yang valid.", "error");
    return;
  }

  currentUser.budget = amount;
  currentUser.monthlyBudget = amount;

  saveCurrentUser();

  if (budgetEditingFromDashboard) {
    openUserSession();
    navigatePage(activePage);
  } else {
    openUserSession();
  }
}

function cancelBudgetEdit() {
  openUserSession();
}

// ======================================================
// USER SESSION AND PROFILE
// ======================================================

function openUserSession() {
  if (!currentUser) return;

  normalizeUser(currentUser);
  saveCurrentUser();

  $("authArea")?.classList.add("hidden");
  $("appLayout")?.classList.remove("hidden");

  const name = currentUser.name || "Pengguna";
  const initial = getInitial(name);

  if ($("userChip")) $("userChip").classList.remove("hidden");
  if ($("userChipName")) $("userChipName").textContent = name;
  if ($("userAvatar")) $("userAvatar").textContent = initial;
  if ($("sidebarAvatar")) $("sidebarAvatar").textContent = initial;
  if ($("sidebarUserName")) $("sidebarUserName").textContent = name;
  if ($("welcomeText")) $("welcomeText").textContent = `Halo, ${name}!`;

  updateDateLabels();
  refreshAll();

  navigatePage(activePage || "dashboardPage");
}

function openBudgetEditor() {
  openBudgetScreen(true);
}

// ======================================================
// NAVIGATION
// ======================================================

function navigatePage(pageId, button = null) {
  if (!currentUser) return;

  const page = $(pageId);
  if (!page) return;

  document.querySelectorAll(".app-page").forEach(item => {
    item.classList.remove("active");
  });

  page.classList.add("active");
  activePage = pageId;

  document.querySelectorAll(".nav-button").forEach(item => {
    item.classList.toggle("active", item.dataset.page === pageId);
  });

  if (button) button.classList.add("active");

  const floatingButton = $("floatingTransactionButton");

  if (floatingButton) {
    floatingButton.classList.toggle(
      "hidden",
      !["dashboardPage", "budgetPage"].includes(pageId)
    );
  }

  closeSidebar();

  if (pageId === "dashboardPage") renderDashboard();
  if (pageId === "budgetPage") renderBudgetPage();
  if (pageId === "limitPage") renderLimits();
  if (pageId === "transactionPage") {
    renderTransactionSummary();
    renderTransactions();
  }
  if (pageId === "chartPage") renderCharts();
}

function toggleSidebar() {
  $("sidebar")?.classList.toggle("open");
  $("sidebarOverlay")?.classList.toggle("active");
}

function closeSidebar() {
  $("sidebar")?.classList.remove("open");
  $("sidebarOverlay")?.classList.remove("active");
}

// ======================================================
// THEME
// ======================================================

function initializeTheme() {
  const savedTheme = localStorage.getItem("temanuang_theme");

  if (savedTheme === "dark") {
    document.body.classList.add("dark-mode");
    if ($("themeButton")) $("themeButton").textContent = "☀";
  } else {
    document.body.classList.remove("dark-mode");
    if ($("themeButton")) $("themeButton").textContent = "☾";
  }
}

function toggleTheme() {
  const isDark = document.body.classList.toggle("dark-mode");

  localStorage.setItem("temanuang_theme", isDark ? "dark" : "light");

  if ($("themeButton")) {
    $("themeButton").textContent = isDark ? "☀" : "☾";
  }

  if (financeChart) renderCharts();
}

// ======================================================
// DASHBOARD
// ======================================================

function refreshAll() {
  renderDashboard();
  renderBudgetPage();
  renderLimits();
  renderTransactionSummary();
  renderTransactions();
  renderCharts();
}

function renderDashboard() {
  if (!currentUser) return;

  const budget = getMonthlyBudget();
  const expenses = getMonthExpenses();
  const expenseTotal = getExpenseTotal(expenses);
  const income = budget;
  const remaining = budget - expenseTotal;
  const usage = getUsagePercentage(expenseTotal, budget);

  setText("displayBudget", formatRupiah(budget));
  setText("totalIncome", formatRupiah(income));
  setText("totalExpense", formatRupiah(expenseTotal));
  setText("remainingBudget", formatRupiah(remaining));

  setText("dashboardIncome", formatRupiah(income));
  setText("dashboardExpense", formatRupiah(expenseTotal));
  setText("dashboardRemaining", formatRupiah(remaining));

  setText("expenseUsage", `Terpakai ${usage}%`);

  setWidth("expenseProgress", Math.min(usage, 100));
  renderDashboardRecentTransactions();
  renderDashboardLimitSummary();
}

function renderBudgetPage() {
  if (!currentUser) return;

  const budget = getMonthlyBudget();
  const expenses = getMonthExpenses();
  const expenseTotal = getExpenseTotal(expenses);
  const remaining = budget - expenseTotal;
  const usage = getUsagePercentage(expenseTotal, budget);

  setText("budgetPageAmount", formatRupiah(budget));
  setText("budgetIncome", formatRupiah(budget));
  setText("budgetExpense", formatRupiah(expenseTotal));
  setText("budgetRemaining", formatRupiah(remaining));

  setText("budgetUsageLabel", `${usage}%`);
  setText("budgetUsedText", `Terpakai ${formatRupiah(expenseTotal)}`);
  setText("budgetAvailableText", `Tersedia ${formatRupiah(remaining)}`);

  setWidth("budgetUsageProgress", Math.min(usage, 100));
}

function renderDashboardRecentTransactions() {
  const container = $("dashboardRecentTransactions");
  if (!container) return;

  const expenses = [...(currentUser.expenses || [])]
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))
    .slice(0, 5);

  if (!expenses.length) {
    container.innerHTML = '<div class="empty">Belum ada transaksi.</div>';
    return;
  }

  container.innerHTML = expenses.map(item =>
    createTransactionHTML(item, false)
  ).join("");
}

function renderDashboardLimitSummary() {
  const container = $("dashboardLimitSummary");
  if (!container) return;

  const limits = currentUser.limits || [];

  if (!limits.length) {
    container.innerHTML = '<div class="empty">Belum ada batas pengeluaran.</div>';
    return;
  }

  container.innerHTML = limits.map(limit => {
    const used = getExpensesForPeriod(limit.period);
    const amount = Number(limit.amount) || 0;
    const percent = getUsagePercentage(used, amount);

    return `
      <div class="limit-summary-row">
        <div class="limit-summary-heading">
          <strong>${escapeHTML(getPeriodName(limit.period))}</strong>
          <span>${formatRupiah(used)} / ${formatRupiah(amount)}</span>
        </div>
        <div class="expense-progress">
          <div class="expense-progress-fill" style="width:${Math.min(percent, 100)}%"></div>
        </div>
      </div>
    `;
  }).join("");
}

// ======================================================
// COMMON DOM HELPERS
// ======================================================

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function setWidth(id, percent) {
  const element = $(id);
  if (element) element.style.width = `${Math.max(0, percent)}%`;
}

// ======================================================
// TRANSACTIONS
// ======================================================

function addTransaction() {
  if (!currentUser) return;

  const category = $("transactionCategory")?.value;
  const amount = Number($("transactionAmount")?.value);
  const description = $("transactionDescription")?.value.trim();
  const date = $("transactionDate")?.value || getToday();

  if (!category) {
    showMessage("transactionMessage", "Pilih kategori pengeluaran terlebih dahulu.", "error");
    return;
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    showMessage("transactionMessage", "Masukkan nominal pengeluaran yang valid.", "error");
    return;
  }

  if (!date) {
    showMessage("transactionMessage", "Pilih tanggal transaksi.", "error");
    return;
  }

  const transaction = {
    id: createId(),
    type: "expense",
    category,
    amount,
    description: description || category,
    date,
    createdAt: new Date().toISOString()
  };

  currentUser.expenses.push(transaction);
  saveCurrentUser();

  $("transactionCategory").value = "";
  $("transactionAmount").value = "";
  $("transactionDescription").value = "";
  $("transactionDate").value = getToday();

  showMessage("transactionMessage", "Pengeluaran berhasil disimpan.", "success");

  refreshAll();
}

function createId() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function deleteTransaction(id) {
  if (!currentUser) return;

  const transaction = currentUser.expenses.find(item =>
    String(item.id) === String(id)
  );

  if (!transaction) return;

  const confirmed = confirm("Yakin ingin menghapus transaksi ini?");
  if (!confirmed) return;

  currentUser.expenses = currentUser.expenses.filter(item =>
    String(item.id) !== String(id)
  );

  saveCurrentUser();
  refreshAll();
}

function createTransactionHTML(item, showDelete = true) {
  const category = item.category || "Lainnya";
  const icon = categoryIcons[category] || "📦";
  const description = item.description || category;
  const date = item.date
    ? new Date(`${item.date}T00:00:00`).toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric"
      })
    : "-";

  const receiptButton = item.receiptId
    ? `<button class="text-button receipt-view-button" onclick="viewReceipt('${escapeHTML(item.receiptId)}')">📷 Lihat Struk</button>`
    : "";

  const deleteButton = showDelete
    ? `<button class="delete-transaction" onclick="deleteTransaction('${escapeHTML(item.id)}')" title="Hapus transaksi">×</button>`
    : "";

  return `
    <div class="transaction">
      <div class="transaction-left">
        <div class="category-icon">${icon}</div>
        <div class="transaction-info">
          <strong>${escapeHTML(description)}</strong>
          <span>${escapeHTML(category)} · ${escapeHTML(date)}</span>
          ${receiptButton}
        </div>
      </div>
      <div class="transaction-right">
        <span class="transaction-amount expense-color">−${formatRupiah(item.amount)}</span>
        ${deleteButton}
      </div>
    </div>
  `;
}

function renderTransactions() {
  if (!currentUser) return;

  const container = $("transactionList");
  if (!container) return;

  const selectedMonth = $("transactionMonthFilter")?.value || getCurrentMonth();

  const transactions = [...(currentUser.expenses || [])]
    .filter(item => !selectedMonth || isSameMonth(item.date, selectedMonth))
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));

  setText("transactionCount", `${transactions.length} transaksi`);

  if (!transactions.length) {
    container.innerHTML = '<div class="empty">Belum ada transaksi pada periode ini.</div>';
    return;
  }

  container.innerHTML = transactions.map(item =>
    createTransactionHTML(item, true)
  ).join("");
}

function renderTransactionSummary() {
  if (!currentUser) return;

  const expenses = getMonthExpenses();
  const expenseTotal = getExpenseTotal(expenses);

  setText("transactionIncomeSummary", formatRupiah(getMonthlyBudget()));
  setText("transactionExpenseSummary", formatRupiah(expenseTotal));
  setText("transactionTotalSummary", expenses.length);
}

// ======================================================
// LIMITS
// ======================================================

function initializeLimitForm() {
  updateLimitLabel();

  $("limitPeriod")?.addEventListener("change", updateLimitLabel);
}

function updateLimitLabel() {
  const period = $("limitPeriod")?.value || "daily";
  const names = {
    daily: "Harian",
    weekly: "Mingguan",
    monthly: "Bulanan"
  };

  setText("limitLabel", `Batas Pengeluaran ${names[period]} (Rp)`);
}

function getPeriodName(period) {
  return {
    daily: "Harian",
    weekly: "Mingguan",
    monthly: "Bulanan"
  }[period] || "Pengeluaran";
}

function saveLimit() {
  if (!currentUser) return;

  const period = $("limitPeriod")?.value || "daily";
  const amount = Number($("limitAmount")?.value);

  if (!Number.isFinite(amount) || amount <= 0) {
    showMessage("limitMessage", "Masukkan nominal batas yang valid.", "error");
    return;
  }

  const existing = currentUser.limits.find(item => item.period === period);

  if (existing) {
    existing.amount = amount;
  } else {
    currentUser.limits.push({ period, amount });
  }

  $("limitAmount").value = "";

  saveCurrentUser();
  showMessage("limitMessage", "Batas pengeluaran berhasil disimpan.", "success");

  renderLimits();
  renderDashboardLimitSummary();
}

function getExpensesForPeriod(period) {
  if (!currentUser) return 0;

  const today = new Date();
  const todayString = getToday();

  const expenses = currentUser.expenses || [];

  if (period === "daily") {
    return getExpenseTotal(expenses.filter(item => item.date === todayString));
  }

  if (period === "weekly") {
    const day = today.getDay() || 7;
    const monday = new Date(today);
    monday.setDate(today.getDate() - day + 1);
    monday.setHours(0, 0, 0, 0);

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    sunday.setHours(23, 59, 59, 999);

    return getExpenseTotal(expenses.filter(item => {
      if (!item.date) return false;

      const date = new Date(`${item.date}T00:00:00`);
      return date >= monday && date <= sunday;
    }));
  }

  if (period === "monthly") {
    return getExpenseTotal(getMonthExpenses());
  }

  return 0;
}

function renderLimits() {
  if (!currentUser) return;

  const container = $("summaryArea");
  if (!container) return;

  const limits = currentUser.limits || [];

  if (!limits.length) {
    container.innerHTML = `
      <div class="card">
        <div class="empty">Belum ada batas pengeluaran yang dibuat.</div>
      </div>
    `;
    return;
  }

  container.innerHTML = limits.map(limit => {
    const amount = Number(limit.amount) || 0;
    const used = getExpensesForPeriod(limit.period);
    const percentage = getUsagePercentage(used, amount);
    const remaining = amount - used;

    let status = "Masih dalam batas";
    if (percentage >= 100) status = "Batas terlampaui";
    else if (percentage >= 80) status = "Mendekati batas";

    return `
      <div class="card limit-card" style="margin-bottom:14px;">
        <div class="section-heading">
          <div>
            <h2>${escapeHTML(getPeriodName(limit.period))}</h2>
            <p>${escapeHTML(status)}</p>
          </div>
          <button class="text-button" onclick="deleteLimit('${escapeHTML(limit.period)}')">Hapus</button>
        </div>

        <div class="limit-summary-heading">
          <strong>${formatRupiah(used)}</strong>
          <span>dari ${formatRupiah(amount)}</span>
        </div>

        <div class="expense-progress">
          <div class="expense-progress-fill" style="width:${Math.min(percentage, 100)}%"></div>
        </div>

        <div class="budget-detail-footer">
          <span>Terpakai ${percentage}%</span>
          <span>${remaining >= 0 ? "Sisa " : "Melebihi "}${formatRupiah(Math.abs(remaining))}</span>
        </div>
      </div>
    `;
  }).join("");
}

function deleteLimit(period) {
  if (!currentUser) return;

  if (!confirm(`Hapus batas pengeluaran ${getPeriodName(period).toLowerCase()}?`)) {
    return;
  }

  currentUser.limits = currentUser.limits.filter(item =>
    item.period !== period
  );

  saveCurrentUser();
  renderLimits();
  renderDashboardLimitSummary();
}

// ======================================================
// CHARTS
// ======================================================

function changeChartPeriod(period, button = null) {
  selectedChartPeriod = period;

  document.querySelectorAll(".chart-period button").forEach(item => {
    item.classList.toggle("active", item.dataset.period === period);
  });

  if (button) button.classList.add("active");

  renderCharts();
}

function renderCharts() {
  if (!currentUser || !$("financeChart")) return;

  const budget = getMonthlyBudget();
  const monthExpenses = getMonthExpenses();
  const expenseTotal = getExpenseTotal(monthExpenses);

  setText("chartIncomeSummary", formatRupiah(budget));
  setText("chartExpenseSummary", formatRupiah(expenseTotal));
  setText("chartBalanceSummary", formatRupiah(budget - expenseTotal));

  const chartData = getChartData(selectedChartPeriod);

  setText("chartPeriodLabel", {
    daily: "Tampilan harian",
    weekly: "Tampilan mingguan",
    monthly: "Tampilan bulanan"
  }[selectedChartPeriod]);

  setText("chartMonthLabel", chartData.description);

  const context = $("financeChart").getContext("2d");

  if (financeChart) {
    financeChart.destroy();
    financeChart = null;
  }

  financeChart = new Chart(context, {
    type: "bar",
    data: {
      labels: chartData.labels,
      datasets: [
        {
          label: "Anggaran",
          data: chartData.income,
          backgroundColor: "rgba(53, 111, 96, 0.18)",
          borderColor: "#356F60",
          borderWidth: 1,
          borderRadius: 6
        },
        {
          label: "Pengeluaran",
          data: chartData.expenses,
          backgroundColor: "rgba(205, 105, 105, 0.65)",
          borderColor: "#CD6969",
          borderWidth: 1,
          borderRadius: 6
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        intersect: false,
        mode: "index"
      },
      plugins: {
        legend: {
          position: "bottom",
          labels: {
            usePointStyle: true,
            padding: 20
          }
        },
        tooltip: {
          callbacks: {
            label: context => `${context.dataset.label}: ${formatRupiah(context.raw)}`
          }
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: value => {
              if (value >= 1000000) return `${(value / 1000000).toFixed(1)} jt`;
              if (value >= 1000) return `${Math.round(value / 1000)} rb`;
              return value;
            }
          },
          grid: {
            color: "rgba(120, 130, 120, 0.10)"
          }
        },
        x: {
          grid: { display: false }
        }
      }
    }
  });
}

function getChartData(period) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const budget = getMonthlyBudget();
  const expenses = currentUser.expenses || [];

  if (period === "daily") {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const labels = [];
    const expenseData = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const date = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

      labels.push(String(day));

      expenseData.push(getExpenseTotal(
        expenses.filter(item => item.date === date)
      ));
    }

    return {
      labels,
      income: labels.map(() => budget / daysInMonth),
      expenses: expenseData,
      description: `Pergerakan keuangan harian — ${getMonthName(now)}.`
    };
  }

  if (period === "weekly") {
    const labels = ["Minggu 1", "Minggu 2", "Minggu 3", "Minggu 4", "Minggu 5"];
    const expenseData = [0, 0, 0, 0, 0];

    expenses.filter(item => isSameMonth(item.date)).forEach(item => {
      const day = Number(String(item.date).slice(8, 10));
      const index = Math.min(Math.floor((day - 1) / 7), 4);
      expenseData[index] += Number(item.amount) || 0;
    });

    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const weeklyBudget = labels.map((_, index) => {
      const days = Math.min(7, Math.max(0, daysInMonth - index * 7));
      return budget * days / daysInMonth;
    });

    return {
      labels,
      income: weeklyBudget,
      expenses: expenseData,
      description: `Pergerakan keuangan mingguan — ${getMonthName(now)}.`
    };
  }

  const labels = [];
  const incomeData = [];
  const expenseData = [];

  for (let offset = 5; offset >= 0; offset--) {
    const date = new Date(year, month - offset, 1);
    const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

    labels.push(date.toLocaleDateString("id-ID", { month: "short" }));

    incomeData.push(
      monthKey === getCurrentMonth()
        ? budget
        : 0
    );

    expenseData.push(getExpenseTotal(
      expenses.filter(item => isSameMonth(item.date, monthKey))
    ));
  }

  return {
    labels,
    income: incomeData,
    expenses: expenseData,
    description: "Perbandingan anggaran dan pengeluaran enam bulan terakhir."
  };
}

// ======================================================
// RECEIPT SCANNER — FILE INPUT
// ======================================================

function initializeReceiptInputs() {
  $("receiptCameraInput")?.addEventListener("change", handleReceiptFile);
  $("receiptGalleryInput")?.addEventListener("change", handleReceiptFile);
}

function handleReceiptFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    showMessage("receiptMessage", "File harus berupa gambar.", "error");
    event.target.value = "";
    return;
  }

  if (file.size > 12 * 1024 * 1024) {
    showMessage("receiptMessage", "Ukuran foto maksimal 12 MB.", "error");
    event.target.value = "";
    return;
  }

  selectedReceiptFile = file;
  selectedReceiptBlob = file;

  const preview = $("receiptPreviewImage");
  const previewSection = $("receiptPreviewSection");

  if (preview) {
    if (preview.dataset.objectUrl) {
      URL.revokeObjectURL(preview.dataset.objectUrl);
    }

    const objectUrl = URL.createObjectURL(file);
    preview.src = objectUrl;
    preview.dataset.objectUrl = objectUrl;
  }

  setText("receiptFileName", file.name);
  setText("receiptFileSize", `${(file.size / 1024).toFixed(1)} KB`);

  previewSection?.classList.remove("hidden");
  $("receiptOCRResult")?.classList.add("hidden");
  $("receiptOCRProgress")?.classList.add("hidden");

  clearMessage("receiptMessage");

  $("receiptCameraInput").value = "";
  $("receiptGalleryInput").value = "";
}

// ======================================================
// RECEIPT SCANNER — OCR
// ======================================================

async function startReceiptOCR() {
  if (!selectedReceiptFile || scannerBusy) return;

  if (typeof Tesseract === "undefined") {
    showMessage("receiptMessage", "Fitur OCR belum berhasil dimuat. Periksa koneksi internet.", "error");
    return;
  }

  scannerBusy = true;

  const button = $("startReceiptScanButton");
  if (button) button.disabled = true;

  $("receiptOCRProgress")?.classList.remove("hidden");
  $("receiptOCRResult")?.classList.add("hidden");

  updateOCRProgress(0, "Mempersiapkan pemindaian...", "Menyiapkan mesin pembaca teks.");

  try {
    if (!scannerWorker) {
      scannerWorker = await Tesseract.createWorker("ind+eng", 1, {
        logger: message => {
          if (message.status) {
            const progress = Math.round((message.progress || 0) * 100);
            updateOCRProgress(
              progress,
              getOCRStatusText(message.status),
              message.status
            );
          }
        }
      });
    }

    updateOCRProgress(5, "Membaca foto struk...", "TemanUang sedang mengenali teks pada gambar.");

    const result = await scannerWorker.recognize(selectedReceiptFile);
    const rawText = result?.data?.text || "";

    if (!rawText.trim()) {
      throw new Error("Teks pada struk tidak berhasil dibaca.");
    }

    processOCRResult(rawText);

    updateOCRProgress(100, "Pemindaian selesai!", "Periksa kembali hasil pembacaan sebelum menyimpan.");

    $("receiptOCRResult")?.classList.remove("hidden");

  } catch (error) {
    console.error("OCR error:", error);

    showMessage(
      "receiptMessage",
      error.message || "Terjadi kesalahan saat membaca struk.",
      "error"
    );
  } finally {
    scannerBusy = false;
    if (button) button.disabled = false;
  }
}

function getOCRStatusText(status) {
  const statuses = {
    "loading tesseract core": "Memuat mesin OCR...",
    "initializing tesseract": "Menyiapkan mesin OCR...",
    "loading language traineddata": "Memuat bahasa...",
    "initializing api": "Menyiapkan pembaca teks...",
    "recognizing text": "Membaca teks pada struk..."
  };

  return statuses[status] || "Memproses foto struk...";
}

function updateOCRProgress(percent, status, detail) {
  const safePercent = Math.max(0, Math.min(100, percent));

  setText("receiptOCRPercent", `${safePercent}%`);
  setText("receiptOCRStatus", status);
  setText("receiptOCRDetail", detail);
  setWidth("receiptOCRProgressFill", safePercent);
}

function processOCRResult(rawText) {
  const parsed = parseReceiptText(rawText);

  setText("receiptRawText", rawText);

  if ($("receiptMerchant")) {
    $("receiptMerchant").value = parsed.merchant || "";
  }

  if ($("receiptAmount")) {
    $("receiptAmount").value = parsed.amount || "";
  }

  if ($("receiptDate")) {
    $("receiptDate").value = parsed.date || getToday();
  }

  if ($("receiptCategory")) {
    $("receiptCategory").value = parsed.category || "";
  }

  if ($("receiptDescription")) {
    $("receiptDescription").value = parsed.merchant
      ? `Pembayaran di ${parsed.merchant}`
      : "Transaksi dari struk";
  }

  if (!parsed.amount) {
    showMessage(
      "receiptMessage",
      "Nominal total belum terbaca dengan yakin. Silakan isi secara manual.",
      "error"
    );
  } else {
    showMessage(
      "receiptMessage",
      "Struk berhasil dibaca. Periksa kembali nominal dan tanggalnya.",
      "success"
    );
  }
}

// ======================================================
// RECEIPT PARSING
// ======================================================

function parseReceiptText(text) {
  const lines = text
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);

  return {
    merchant: detectMerchant(lines),
    amount: detectReceiptTotal(lines),
    date: detectReceiptDate(text),
    category: detectReceiptCategory(text)
  };
}

function detectMerchant(lines) {
  const ignored = [
    "struk", "receipt", "invoice", "nota",
    "tanggal", "date", "kasir", "cashier",
    "alamat", "telp", "telepon", "www."
  ];

  for (const line of lines.slice(0, 8)) {
    const normalized = line.toLowerCase();

    if (line.length < 3 || line.length > 55) continue;
    if (ignored.some(word => normalized.includes(word))) continue;
    if (/^[\d\s.,:/-]+$/.test(line)) continue;

    return line;
  }

  return "";
}

function parseIndonesianAmount(value) {
  if (!value) return 0;

  let cleaned = String(value)
    .replace(/[^\d.,]/g, "")
    .trim();

  if (!cleaned) return 0;

  if (cleaned.includes(".") && cleaned.includes(",")) {
    cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    return Math.round(Number(cleaned) || 0);
  }

  if (cleaned.includes(".")) {
    const parts = cleaned.split(".");
    if (parts.slice(1).every(part => part.length === 3)) {
      cleaned = cleaned.replace(/\./g, "");
    }
  }

  if (cleaned.includes(",")) {
    const parts = cleaned.split(",");
    if (parts.slice(1).every(part => part.length === 3)) {
      cleaned = cleaned.replace(/,/g, "");
    } else {
      cleaned = cleaned.replace(",", ".");
    }
  }

  return Math.round(Number(cleaned) || 0);
}

function detectReceiptTotal(lines) {
  const keywords = [
    "grand total",
    "total pembayaran",
    "total belanja",
    "total",
    "jumlah bayar",
    "jumlah",
    "amount due",
    "net total"
  ];

  const candidates = [];

  lines.forEach((line, index) => {
    const normalized = line.toLowerCase();

    const keyword = keywords.find(word =>
      normalized.includes(word)
    );

    if (!keyword) return;

    const afterKeyword = normalized.slice(
      normalized.indexOf(keyword) + keyword.length
    );

    const numbers = afterKeyword.match(/\d[\d.,]*/g);

    if (numbers?.length) {
      const amount = parseIndonesianAmount(numbers[numbers.length - 1]);

      if (amount > 0) {
        candidates.push({
          amount,
          priority: keywords.indexOf(keyword),
          index
        });
      }
    } else {
      const nextLine = lines[index + 1] || "";
      const nextNumbers = nextLine.match(/\d[\d.,]*/g);

      if (nextNumbers?.length) {
        const amount = parseIndonesianAmount(nextNumbers[nextNumbers.length - 1]);

        if (amount > 0) {
          candidates.push({
            amount,
            priority: keywords.indexOf(keyword),
            index
          });
        }
      }
    }
  });

  if (!candidates.length) return 0;

  candidates.sort((a, b) =>
    a.priority - b.priority || b.index - a.index
  );

  return candidates[0].amount;
}

function detectReceiptDate(text) {
  const patterns = [
    /(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/,
    /(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})/
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) continue;

    let year;
    let month;
    let day;

    if (match[1].length === 4) {
      year = Number(match[1]);
      month = Number(match[2]);
      day = Number(match[3]);
    } else {
      day = Number(match[1]);
      month = Number(match[2]);
      year = Number(match[3]);
    }

    const date = new Date(year, month - 1, day);

    if (
      date.getFullYear() === year &&
      date.getMonth() === month - 1 &&
      date.getDate() === day
    ) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  return getToday();
}

function detectReceiptCategory(text) {
  const value = text.toLowerCase();

  if (/restoran|restaurant|makan|minum|kopi|coffee|cafe|café|food|bakery/.test(value)) {
    return "Makanan & Minuman";
  }

  if (/bensin|pertamina|shell|spbu|parkir|transport|toll|tol|grab|gojek/.test(value)) {
    return "Transportasi";
  }

  if (/supermarket|minimarket|mall|shopping|market|indomaret|alfamart/.test(value)) {
    return "Belanja";
  }

  if (/buku|sekolah|kampus|universitas|pendidikan|course/.test(value)) {
    return "Pendidikan";
  }

  if (/bioskop|cinema|game|entertainment|hiburan/.test(value)) {
    return "Hiburan";
  }

  if (/apotek|pharmacy|klinik|rumah sakit|hospital|obat/.test(value)) {
    return "Kesehatan";
  }

  if (/listrik|pln|internet|wifi|tagihan|bill/.test(value)) {
    return "Tagihan";
  }

  return "";
}

// ======================================================
// RECEIPT DATABASE — INDEXEDDB
// ======================================================

function openReceiptDB() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("Browser tidak mendukung penyimpanan foto."));
      return;
    }

    const request = indexedDB.open(RECEIPT_DB_NAME, RECEIPT_DB_VERSION);

    request.onupgradeneeded = event => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains(RECEIPT_STORE_NAME)) {
        db.createObjectStore(RECEIPT_STORE_NAME, {
          keyPath: "id"
        });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveReceiptToDB(blob) {
  const db = await openReceiptDB();
  const id = createId();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(RECEIPT_STORE_NAME, "readwrite");
    const store = transaction.objectStore(RECEIPT_STORE_NAME);

    store.add({
      id,
      blob,
      createdAt: new Date().toISOString()
    });

    transaction.oncomplete = () => {
      db.close();
      resolve(id);
    };

    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
  });
}

async function getReceiptFromDB(id) {
  const db = await openReceiptDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(RECEIPT_STORE_NAME, "readonly");
    const request = transaction.objectStore(RECEIPT_STORE_NAME).get(id);

    request.onsuccess = () => {
      db.close();
      resolve(request.result || null);
    };

    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
}

async function deleteReceiptFromDB(id) {
  const db = await openReceiptDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(RECEIPT_STORE_NAME, "readwrite");

    transaction.objectStore(RECEIPT_STORE_NAME).delete(id);

    transaction.oncomplete = () => {
      db.close();
      resolve();
    };

    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
  });
}

async function viewReceipt(id) {
  try {
    const receipt = await getReceiptFromDB(id);

    if (!receipt?.blob) {
      alert("Foto struk tidak ditemukan.");
      return;
    }

    const url = URL.createObjectURL(receipt.blob);
    const windowRef = window.open(url, "_blank");

    if (!windowRef) {
      alert("Izinkan pop-up browser untuk melihat foto struk.");
    }

    setTimeout(() => URL.revokeObjectURL(url), 60000);

  } catch (error) {
    console.error(error);
    alert("Foto struk tidak dapat dibuka.");
  }
}

// ======================================================
// SAVE TRANSACTION FROM RECEIPT
// ======================================================

async function saveReceiptTransaction() {
  if (!currentUser) return;

  const merchant = $("receiptMerchant")?.value.trim();
  const amount = Number($("receiptAmount")?.value);
  const date = $("receiptDate")?.value || getToday();
  const category = $("receiptCategory")?.value;
  const description = $("receiptDescription")?.value.trim();

  if (!Number.isFinite(amount) || amount <= 0) {
    showMessage("receiptMessage", "Nominal transaksi belum valid.", "error");
    return;
  }

  if (!category) {
    showMessage("receiptMessage", "Pilih kategori transaksi terlebih dahulu.", "error");
    return;
  }

  if (!date) {
    showMessage("receiptMessage", "Tanggal transaksi belum valid.", "error");
    return;
  }

  const saveButton = $("saveReceiptTransactionButton");
  if (saveButton) saveButton.disabled = true;

  let receiptId = null;

  try {
    if (selectedReceiptBlob) {
      try {
        receiptId = await saveReceiptToDB(selectedReceiptBlob);
      } catch (error) {
        console.warn("Foto tidak berhasil disimpan:", error);
      }
    }

    const transaction = {
      id: createId(),
      type: "expense",
      category,
      amount,
      description: description || merchant || category,
      merchant: merchant || "",
      date,
      receiptId,
      createdAt: new Date().toISOString()
    };

    currentUser.expenses.push(transaction);
    saveCurrentUser();

    showMessage(
      "receiptMessage",
      receiptId
        ? "Transaksi dan foto struk berhasil disimpan."
        : "Transaksi berhasil disimpan, tetapi foto struk tidak dapat disimpan.",
      "success"
    );

    refreshAll();

    setTimeout(() => {
      removeReceiptPhoto();
    }, 900);

  } catch (error) {
    console.error(error);
    showMessage("receiptMessage", "Transaksi gagal disimpan.", "error");
  } finally {
    if (saveButton) saveButton.disabled = false;
  }
}

// ======================================================
// REMOVE / RESET RECEIPT
// ======================================================

function removeReceiptPhoto() {
  selectedReceiptFile = null;
  selectedReceiptBlob = null;

  const preview = $("receiptPreviewImage");

  if (preview) {
    if (preview.dataset.objectUrl) {
      URL.revokeObjectURL(preview.dataset.objectUrl);
      delete preview.dataset.objectUrl;
    }

    preview.src = "";
  }

  if ($("receiptCameraInput")) $("receiptCameraInput").value = "";
  if ($("receiptGalleryInput")) $("receiptGalleryInput").value = "";

  $("receiptPreviewSection")?.classList.add("hidden");
  $("receiptOCRProgress")?.classList.add("hidden");
  $("receiptOCRResult")?.classList.add("hidden");

  if ($("receiptMerchant")) $("receiptMerchant").value = "";
  if ($("receiptAmount")) $("receiptAmount").value = "";
  if ($("receiptDate")) $("receiptDate").value = getToday();
  if ($("receiptCategory")) $("receiptCategory").value = "";
  if ($("receiptDescription")) $("receiptDescription").value = "";
  if ($("receiptRawText")) $("receiptRawText").value = "";

  clearMessage("receiptMessage");

  if ($("startReceiptScanButton")) {
    $("startReceiptScanButton").disabled = false;
  }
}

// ======================================================
// CLEANUP AND DATA SAFETY
// ======================================================

window.addEventListener("beforeunload", () => {
  if (scannerWorker) {
    scannerWorker.terminate().catch(() => {});
    scannerWorker = null;
  }
});

// ======================================================
// KEYBOARD SUPPORT
// ======================================================

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeSidebar();
  }

  if (event.key === "Enter") {
    const active = document.activeElement;

    if (active?.id === "loginPassword") {
      login();
    }

    if (active?.id === "registerPassword") {
      register();
    }
  }
});

// ======================================================
// START APPLICATION
// ======================================================

document.addEventListener("DOMContentLoaded", initializeApp);
