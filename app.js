/*
  Dividend calendar
  -----------------
  The research file (data/dividends.json) is public information about each ticker.
  Share counts are typed on the page and saved only in this browser, under the
  localStorage key below. They are never written back to the research file.

  A payment estimate is: per-share amount × shares you entered.
  Canadian dollars and U.S. dollars are totalled separately. This page does not
  convert between them.
*/

const STORAGE_KEY = "dividend-calendar-v1";

const KIND_LABELS = {
  paid: "Paid",
  declared: "Declared",
  projected: "Projected",
  estimate: "Issuer estimate",
  unverified: "Unverified"
};

const FREQUENCY_LABELS = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  "semi-annual": "Semi-annual",
  annual: "Annual",
  irregular: "Irregular",
  none: "No distribution"
};

// Kinds that should be called out in the summary, because they are softer than
// "the company already announced this" or "this repeats a recent payment".
const SOFTER_KINDS = new Set(["estimate", "unverified"]);

let research = null;
let months = [];
let store = { shares: {}, hidden: [], custom: [] };

const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function todayISO() {
  // en-CA formats the date as YYYY-MM-DD. Toronto time, so a late evening
  // still counts as "today" for someone using the page in Toronto.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

function formatDate(iso) {
  if (!iso) return "";
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString("en-CA", {
    day: "numeric",
    month: "short",
    year: "numeric"
  });
}

function formatMonth(yearMonth) {
  const [year, month] = yearMonth.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("en-CA", {
    month: "long",
    year: "numeric"
  });
}

function shortMonth(yearMonth) {
  const [year, month] = yearMonth.split("-").map(Number);
  const name = new Date(year, month - 1, 1).toLocaleDateString("en-CA", { month: "short" });
  return name + " " + String(year).slice(2);
}

function monthsInWindow(start, end) {
  const list = [];
  let [year, month] = start.split("-").map(Number);
  const [endYear, endMonth] = end.split("-").map(Number);
  while (year < endYear || (year === endYear && month <= endMonth)) {
    list.push(year + "-" + String(month).padStart(2, "0"));
    month += 1;
    if (month === 13) {
      month = 1;
      year += 1;
    }
  }
  return list;
}

function money(cents, currency) {
  const formatted = new Intl.NumberFormat("en-CA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(cents / 100);
  return currency === "USD" ? "US$" + formatted : "C$" + formatted;
}

function perShare(amount, currency) {
  if (amount == null || Number.isNaN(Number(amount))) return "—";
  const formatted = new Intl.NumberFormat("en-CA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6
  }).format(amount);
  return currency === "USD" ? "US$" + formatted : "C$" + formatted;
}

// Round one payment to the nearest cent, then add cents. That way the lines
// on a month add up to the month total.
function toCents(amount) {
  return Math.round((Number(amount) + Number.EPSILON) * 100);
}

function parseShare(raw) {
  if (raw == null || String(raw).trim() === "") return 0;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return 0;
  return value;
}

function loadStore() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    store = {
      shares: saved.shares && typeof saved.shares === "object" ? saved.shares : {},
      hidden: Array.isArray(saved.hidden) ? saved.hidden : [],
      custom: Array.isArray(saved.custom) ? saved.custom : []
    };
  } catch (error) {
    store = { shares: {}, hidden: [], custom: [] };
  }
}

function saveStore() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

function sharesOf(ticker) {
  return parseShare(store.shares[ticker]);
}

function allTickers() {
  const builtIn = research.tickers.filter((ticker) => !store.hidden.includes(ticker.ticker));
  const custom = store.custom.filter((ticker) => ticker && ticker.ticker);
  return builtIn.concat(custom);
}

function isCustom(ticker) {
  return store.custom.some((item) => item.ticker === ticker);
}

function paymentsOf(ticker) {
  return Array.isArray(ticker.payments) ? ticker.payments : [];
}

// Cash for one ticker over the whole window, in cents, plus how much of that
// comes from softer (estimate / unverified) lines.
function windowCents(ticker) {
  let total = 0;
  let soft = 0;
  const shares = sharesOf(ticker.ticker);
  paymentsOf(ticker).forEach((payment) => {
    if (!months.includes(payment.month)) return;
    const cents = toCents(Number(payment.amount) * shares);
    total += cents;
    if (SOFTER_KINDS.has(payment.kind)) soft += cents;
  });
  return { total, soft };
}

function currencyTotals() {
  const totals = {
    CAD: { total: 0, soft: 0 },
    USD: { total: 0, soft: 0 }
  };
  allTickers().forEach((ticker) => {
    if (!ticker.pays) return;
    const bucket = totals[ticker.currency] || totals.CAD;
    const cents = windowCents(ticker);
    bucket.total += cents.total;
    bucket.soft += cents.soft;
  });
  return totals;
}

function sortKey(payment) {
  if (payment.pay_date) return payment.pay_date;
  // No declared day yet: sort it in the middle of its month.
  return payment.month + "-15";
}

function isUpcoming(payment, today) {
  if (payment.kind === "paid") return false;
  if (payment.pay_date) return payment.pay_date >= today;
  return payment.month >= today.slice(0, 7);
}

function upcomingEvents(today) {
  const events = [];
  allTickers().forEach((ticker) => {
    if (!ticker.pays) return;
    paymentsOf(ticker).forEach((payment) => {
      if (!months.includes(payment.month)) return;
      if (!isUpcoming(payment, today)) return;
      events.push({
        ticker,
        payment,
        shares: sharesOf(ticker.ticker),
        when: sortKey(payment)
      });
    });
  });
  events.sort((a, b) => a.when.localeCompare(b.when) || a.ticker.ticker.localeCompare(b.ticker.ticker));
  return events;
}

function describeWhen(payment) {
  if (payment.pay_date) return formatDate(payment.pay_date);
  return "around mid-" + formatMonth(payment.month);
}

function renderDisclaimer() {
  const asOf = formatDate(research.as_of);
  $("disclaimer").hidden = false;
  $("disclaimer").textContent =
    "Estimates based on past payments, as of " + asOf +
    ". Where a company has already declared a dividend, that amount is used. " +
    "Lines marked “issuer estimate” or “unverified” are not final. " +
    "Canadian and U.S. dollars are kept separate. This page does not convert currencies, " +
    "and it is not investment or tax advice.";
}

function renderSummary() {
  const box = $("summary");
  box.hidden = false;
  box.replaceChildren();

  const totals = currencyTotals();
  const today = todayISO();

  ["CAD", "USD"].forEach((currency) => {
    const card = el("article", "card");
    card.append(
      el("p", "label", currency === "CAD" ? "Estimated cash, Canadian dollars" : "Estimated cash, U.S. dollars"),
      el("p", "figure", money(totals[currency].total, currency))
    );
    const fine = el("p", "fine", "December 2026 through November 2027, including anything already paid in December.");
    if (totals[currency].soft > 0) {
      fine.textContent += " " + money(totals[currency].soft, currency) + " of this is an issuer estimate or unverified.";
    }
    card.append(fine);
    box.append(card);
  });

  const next = el("article", "card next");
  next.append(el("p", "label", "Next upcoming payment"));
  const events = upcomingEvents(today);
  const owned = events.filter((event) => event.shares > 0);
  const anyShares = allTickers().some((ticker) => sharesOf(ticker.ticker) > 0);
  const shown = owned.length > 0 ? owned : events;

  if (!anyShares) {
    next.append(el("p", "figure", "Enter share counts"));
    if (events[0]) {
      next.append(el("p", "fine",
        "The next date in the research file is " + events[0].ticker.ticker +
        " (" + describeWhen(events[0].payment) + ")."
      ));
    }
  } else if (owned.length === 0) {
    next.append(el("p", "figure", "None left in this window"));
    next.append(el("p", "fine", "None of the holdings with a share count have another payment in this 12-month view."));
  } else {
    const first = shown[0];
    // Group only payments that really share a date. A guessed "mid-month"
    // placeholder must not be lumped in with a dividend that was declared
    // for that same calendar day.
    const sameDay = shown.filter((event) => {
      if (event.when !== first.when) return false;
      return Boolean(event.payment.pay_date) === Boolean(first.payment.pay_date);
    });
    next.append(el("p", "figure", describeWhen(sameDay[0].payment)));
    sameDay.forEach((event) => {
      const line = el("p", "fine");
      const cents = toCents(Number(event.payment.amount) * event.shares);
      line.textContent =
        event.ticker.name + " (" + event.ticker.ticker + ") · about " +
        money(cents, event.ticker.currency);
      const badge = el("span", "badge " + (event.payment.kind || "projected"), KIND_LABELS[event.payment.kind] || "Projected");
      line.append(badge);
      next.append(line);
    });
  }

  box.append(next);
}

function renderLegend() {
  const list = $("legend");
  list.replaceChildren();
  Object.entries(KIND_LABELS).forEach(([kind, label]) => {
    const item = el("li");
    item.append(el("span", "badge " + kind, label));
    list.append(item);
  });
}

function renderCalendar() {
  const root = $("calendar");
  $("calendar-section").hidden = false;
  root.replaceChildren();

  months.forEach((month) => {
    const article = el("article", "month");
    const header = el("header");
    header.append(el("h3", null, formatMonth(month)));

    const lines = [];
    const monthTotals = { CAD: 0, USD: 0 };

    allTickers().forEach((ticker) => {
      if (!ticker.pays) return;
      paymentsOf(ticker).forEach((payment) => {
        if (payment.month !== month) return;
        const shares = sharesOf(ticker.ticker);
        const cents = toCents(Number(payment.amount) * shares);
        monthTotals[ticker.currency] = (monthTotals[ticker.currency] || 0) + cents;
        lines.push({ ticker, payment, shares, cents });
      });
    });

    const totalBits = [];
    const currencies = [...new Set(lines.map((line) => line.ticker.currency))];
    currencies.forEach((currency) => {
      totalBits.push(money(monthTotals[currency] || 0, currency));
    });
    header.append(el("p", "month-totals", totalBits.length ? totalBits.join(" · ") : "Nothing expected"));
    article.append(header);

    const list = el("ul", "pay-list");
    if (lines.length === 0) {
      list.append(el("li", null, "No payment expected."));
    } else {
      lines.forEach((line) => {
        const item = el("li", line.shares === 0 ? "zero" : "");
        const who = el("div");
        const name = el("div", "who", line.ticker.ticker + " · " + line.ticker.name);
        who.append(name);
        const metaBits = [];
        if (line.payment.pay_date) metaBits.push(formatDate(line.payment.pay_date));
        else metaBits.push("Date not declared");
        if (line.shares === 0) metaBits.push("0 shares entered");
        const meta = el("div", "meta", metaBits.join(" · "));
        const badge = el("span", "badge " + (line.payment.kind || "projected"), KIND_LABELS[line.payment.kind] || "Projected");
        meta.append(badge);
        who.append(meta);

        const cash = el("div", "cash", money(line.cents, line.ticker.currency));
        item.append(who, cash);
        list.append(item);
      });
    }

    article.append(list);
    root.append(article);
  });
}

function renderHoldings() {
  $("holdings-section").hidden = false;
  const body = $("holdings-body");
  body.replaceChildren();
  $("restore-button").hidden = store.hidden.length === 0;

  allTickers().forEach((ticker) => {
    const row = el("tr", ticker.pays ? "" : "silent");

    const holding = el("td", "holding");
    holding.dataset.label = "Holding";
    const title = el("div", "ticker", ticker.ticker);
    if (ticker.status === "unverified") {
      title.append(el("span", "badge unverified", "Unverified"));
    } else if (paymentsOf(ticker).some((payment) => SOFTER_KINDS.has(payment.kind))) {
      title.append(el("span", "badge estimate", "See notes"));
    }
    if (isCustom(ticker.ticker)) {
      title.append(el("span", "badge custom", "Added by you"));
    }
    if (!ticker.pays) {
      title.append(el("span", "badge none", "No distribution"));
    }
    holding.append(title);
    const exchange = ticker.exchange ? ticker.exchange + " · " : "";
    holding.append(el("span", "sub", ticker.name + " · " + exchange + ticker.currency));
    if (ticker.notes || ticker.source) {
      const details = el("details", "notes");
      details.append(el("summary", null, "Notes and source"));
      if (ticker.notes) details.append(el("p", null, ticker.notes));
      if (typeof ticker.source === "string" && ticker.source.startsWith("https://")) {
        const link = el("a", null, "Source");
        link.href = ticker.source;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        details.append(link);
      }
      holding.append(details);
    }

    const pays = el("td");
    pays.dataset.label = "Pays";
    pays.textContent = ticker.pays ? (FREQUENCY_LABELS[ticker.frequency] || ticker.frequency) : "No distribution";

    const amount = el("td");
    amount.dataset.label = "Per share";
    amount.textContent = ticker.pays ? perShare(ticker.latest_amount, ticker.currency) : "—";

    const sharesCell = el("td");
    sharesCell.dataset.label = "Shares";
    const input = el("input", "shares");
    input.type = "number";
    input.min = "0";
    input.step = "any";
    input.inputMode = "decimal";
    input.autocomplete = "off";
    input.dataset.share = ticker.ticker;
    input.setAttribute("aria-label", "Shares of " + ticker.ticker);
    input.value = store.shares[ticker.ticker] != null ? store.shares[ticker.ticker] : 0;
    sharesCell.append(input);

    const windowCell = el("td", "window-total");
    windowCell.dataset.label = "This window";
    windowCell.dataset.windowFor = ticker.ticker;
    fillWindowCell(windowCell, ticker);

    const actions = el("td", "actions");
    actions.dataset.label = "";
    const button = el("button", "quiet");
    button.type = "button";
    if (isCustom(ticker.ticker)) {
      button.dataset.remove = ticker.ticker;
      button.textContent = "Remove";
    } else {
      button.dataset.hide = ticker.ticker;
      button.textContent = "Hide";
    }
    actions.append(button);

    row.append(holding, pays, amount, sharesCell, windowCell, actions);
    body.append(row);
  });
}

function fillWindowCell(cell, ticker) {
  if (!ticker.pays) {
    cell.textContent = "—";
    return;
  }
  const cents = windowCents(ticker).total;
  cell.textContent = money(cents, ticker.currency);
}

function refreshNumbers() {
  // Update totals without rebuilding the share boxes, so the cursor stays put
  // while someone is typing.
  renderSummary();
  renderCalendar();
  allTickers().forEach((ticker) => {
    const cell = document.querySelector('[data-window-for="' + CSS.escape(ticker.ticker) + '"]');
    if (cell) fillWindowCell(cell, ticker);
  });
}

function buildMonthChecks() {
  const box = $("month-checks");
  box.replaceChildren();
  months.forEach((month) => {
    const label = el("label");
    const input = el("input");
    input.type = "checkbox";
    input.name = "month";
    input.value = month;
    label.append(input, document.createTextNode(shortMonth(month)));
    box.append(label);
  });
}

function setMessage(id, text) {
  $(id).textContent = text;
}

function exportShares() {
  const backup = {
    version: 1,
    exported_at: new Date().toISOString(),
    shares: store.shares,
    hidden: store.hidden,
    custom: store.custom
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = el("a");
  link.href = url;
  link.download = "dividend-shares-backup.json";
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  setMessage("backup-message", "Backup downloaded. Keep that file somewhere private. It is not part of this project.");
}

function importShares(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result));
      if (data && Array.isArray(data.tickers)) {
        setMessage("backup-message", "That looks like the research file, not a share-count backup. Nothing was changed.");
        return;
      }
      if (!data || typeof data.shares !== "object" || data.shares == null) {
        setMessage("backup-message", "That file does not look like a share-count backup. Nothing was changed.");
        return;
      }
      const shares = {};
      Object.entries(data.shares).forEach(([ticker, value]) => {
        const amount = Number(value);
        if (Number.isFinite(amount) && amount >= 0) shares[String(ticker)] = amount;
      });
      store.shares = shares;
      store.hidden = Array.isArray(data.hidden) ? data.hidden.map(String) : [];
      store.custom = Array.isArray(data.custom) ? data.custom.filter((item) => item && item.ticker) : [];
      saveStore();
      renderHoldings();
      refreshNumbers();
      setMessage("backup-message", "Backup imported. Share counts on this browser were replaced.");
    } catch (error) {
      setMessage("backup-message", "Could not read that file. Nothing was changed.");
    }
  };
  reader.readAsText(file);
}

function onAddTicker(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const ticker = String(data.get("ticker") || "").trim().toUpperCase();
  const name = String(data.get("name") || "").trim();
  const pays = form.elements.pays.checked && data.get("frequency") !== "none";
  const amount = parseShare(data.get("amount"));
  const chosenMonths = data.getAll("month");

  if (!ticker || !name) {
    setMessage("add-message", "Add both a ticker and a name.");
    return;
  }
  if (allTickers().some((item) => item.ticker === ticker) || research.tickers.some((item) => item.ticker === ticker)) {
    if (store.hidden.includes(ticker)) {
      store.hidden = store.hidden.filter((item) => item !== ticker);
      saveStore();
      renderHoldings();
      refreshNumbers();
      setMessage("add-message", ticker + " was hidden. It is back on the list.");
      return;
    }
    setMessage("add-message", ticker + " is already on the list.");
    return;
  }

  store.custom.push({
    ticker,
    name,
    exchange: String(data.get("exchange") || "").trim(),
    currency: data.get("currency") === "USD" ? "USD" : "CAD",
    pays,
    frequency: pays ? String(data.get("frequency")) : "none",
    latest_amount: pays ? amount : null,
    latest_ex_date: null,
    latest_pay_date: null,
    payments: pays
      ? chosenMonths.map((month) => ({ month, amount, kind: "projected" }))
      : [],
    source: "",
    as_of: todayISO(),
    status: "custom",
    notes: "You added this ticker on this device. It is saved only in this browser, with your share counts.",
    custom: true
  });
  if (store.shares[ticker] == null) store.shares[ticker] = 0;
  saveStore();
  form.reset();
  form.elements.frequency.value = "quarterly";
  form.elements.amount.value = "0";
  form.elements.pays.checked = true;
  renderHoldings();
  refreshNumbers();
  setMessage("add-message", ticker + " was added on this device only.");
}

function bindControls() {
  document.addEventListener("input", (event) => {
    const input = event.target;
    if (!input.matches || !input.matches("[data-share]")) return;
    const ticker = input.dataset.share;
    store.shares[ticker] = parseShare(input.value);
    saveStore();
    refreshNumbers();
  });

  document.addEventListener("click", (event) => {
    const hide = event.target.closest("[data-hide]");
    const remove = event.target.closest("[data-remove]");
    if (hide) {
      store.hidden.push(hide.dataset.hide);
      saveStore();
      renderHoldings();
      refreshNumbers();
    }
    if (remove) {
      const ticker = remove.dataset.remove;
      store.custom = store.custom.filter((item) => item.ticker !== ticker);
      delete store.shares[ticker];
      saveStore();
      renderHoldings();
      refreshNumbers();
    }
  });

  $("export-button").addEventListener("click", exportShares);
  $("import-button").addEventListener("click", () => $("import-file").click());
  $("import-file").addEventListener("change", () => {
    const file = $("import-file").files && $("import-file").files[0];
    if (file) importShares(file);
    $("import-file").value = "";
  });
  $("clear-button").addEventListener("click", () => {
    const ok = window.confirm("Clear every share count saved in this browser?");
    if (!ok) return;
    store.shares = {};
    saveStore();
    renderHoldings();
    refreshNumbers();
    setMessage("backup-message", "Share counts cleared on this browser.");
  });
  $("restore-button").addEventListener("click", () => {
    store.hidden = [];
    saveStore();
    renderHoldings();
    refreshNumbers();
  });
  $("add-form").addEventListener("submit", onAddTicker);
}

function showLoadError() {
  $("load-error").hidden = false;
}

async function start() {
  loadStore();
  bindControls();
  try {
    const response = await fetch("data/dividends.json");
    if (!response.ok) throw new Error("Could not load dividends.json");
    research = await response.json();
    months = monthsInWindow(research.window_start, research.window_end);
    $("window-label").textContent =
      formatMonth(research.window_start) + " to " + formatMonth(research.window_end);
    buildMonthChecks();
    renderDisclaimer();
    renderLegend();
    renderHoldings();
    refreshNumbers();
  } catch (error) {
    showLoadError();
  }
}

start();
