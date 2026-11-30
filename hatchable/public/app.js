(() => {
  const API = (window.__HATCHABLE__ && window.__HATCHABLE__.api) || "/api";
  const $ = (id) => document.getElementById(id);
  const BUSINESS_KEY = "bharat_ai_crm_business";
  function showBusinessPicker() {
    if(state.voiceCapture)void finishVoice(false);
    closeMobileNavigation();
    $("workspaceApp").hidden = true;
    $("businessPicker").hidden = false;
    document.body.classList.remove("workspace-visible");
    document.title = "Bharat AI CRM — Choose your business";
    try { localStorage.removeItem(BUSINESS_KEY); } catch (_) {}
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function openBusinessWorkspace(type) {
    if (type !== "kirana") {
      const button = document.querySelector('[data-business="' + type + '"]');
      const label = button?.querySelector(".business-copy strong")?.textContent || "This business";
      window.alert(label + " is coming soon. The Kirana shop workspace is the working demo today.");
      return;
    }
    try { localStorage.setItem(BUSINESS_KEY, "kirana"); } catch (_) {}
    $("businessPicker").hidden = true;
    $("workspaceApp").hidden = false;
    document.body.classList.add("workspace-visible");
    document.title = "Bharat AI CRM — Kirana workspace";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function nextInitialGreetingIndex() {
    try {
      const key = "bharat_ai_crm_greeting_idx";
      const previous = Number.parseInt(window.sessionStorage.getItem(key) ?? "-1", 10);
      const next = Number.isNaN(previous) ? 0 : previous + 1;
      window.sessionStorage.setItem(key, String(next));
      return next;
    } catch (_) {
      return 0;
    }
  }

  const state = {
    customers: [], invoices: [], payments: [], reminders: [], activity: [], settings: {},
    customerFilter: "all", reminderFilter: "all", activityFilter: "all",
    expandedReminder: null, currentDraft: null, recognition: null,
    voiceHasText: false, busy: false, saving: false,
    greetingIndex: nextInitialGreetingIndex(), activeGreetingId: null
  };

  const node = (tag, className, text) => {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (text !== undefined && text !== null) item.textContent = String(text);
    return item;
  };

  function money(value) {
    return new Intl.NumberFormat("en-IN", {
      style: "currency", currency: "INR", maximumFractionDigits: 2
    }).format(Number(value || 0));
  }

  function safeDate(value) {
    if (!value) return "—";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric" });
  }

  function formatTime(value, timezone) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "Time unavailable";
    const options = { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };
    if (timezone) options.timeZone = timezone;
    try { return d.toLocaleString("en-US", options); }
    catch (_) { return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }
  }

  function relativeTime(value) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    const diff = Date.now() - d.getTime();
    const minutes = Math.round(diff / 60000);
    if (minutes < 1) return "Just now";
    if (minutes < 60) return minutes + "m ago";
    const hours = Math.round(minutes / 60);
    if (hours < 24) return hours + "h ago";
    const days = Math.round(hours / 24);
    if (days === 1) return "Yesterday";
    if (days < 7) return days + "d ago";
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  function formatScheduleLabel(date) {
    const now = new Date();
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const targetStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const diff = Math.round((targetStart - dayStart) / 86400000);
    const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    if (diff === 0) return "Today, " + time;
    if (diff === 1) return "Tomorrow, " + time;
    if (diff > 1 && diff < 7) return date.toLocaleDateString("en-US", { weekday: "short" }) + ", " + time;
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" }) + ", " + time;
  }

  async function request(path, options) {
    const response = await fetch(API + path, {
      method: (options && options.method) || "GET",
      headers: options && options.body ? { "Content-Type": "application/json" } : {},
      body: options && options.body ? JSON.stringify(options.body) : undefined
    });
    let data = {};
    try { data = await response.json(); } catch (_) {}
    if (!response.ok) throw new Error(data.error || "Request failed (" + response.status + ").");
    return data;
  }

  async function workspaceAction(action, payload) {
    return request("/workspace", { method: "POST", body: Object.assign({ action: action }, payload || {}) });
  }

  function toast(message) {
    const el = $("toast");
    el.textContent = message;
    el.classList.add("show");
    window.clearTimeout(toast.timer);
    toast.timer = window.setTimeout(() => el.classList.remove("show"), 3600);
  }

  function setActiveView(view) {
    const target = document.querySelector('[data-view-panel="' + view + '"]');
    if (!target) return;
    document.querySelectorAll("[data-view-panel]").forEach((panel) => panel.classList.toggle("active", panel === target));
    document.querySelectorAll("[data-view]").forEach((button) => {
      const active = button.dataset.view === view;
      button.classList.toggle("active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    closeMobileNavigation();
    if(view!=="home" && state.voiceCapture)void finishVoice(false);
    document.body.classList.toggle("home-active", view === "home");
    if (view === "home") renderHomeHeader(false);
    $("pageContext").textContent = view.charAt(0).toUpperCase() + view.slice(1);
    if (window.matchMedia("(max-width: 720px)").matches) window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function statusChip(status) {
    const labels = {
      active: "Active",
      needs_followup: "Needs follow-up",
      inactive: "Inactive",
      scheduled: "Scheduled",
      draft: "Draft",
      approved: "Approved",
      handoff_opened: "Handoff opened",
      unpaid: "Unpaid",
      partially_paid: "Partially paid",
      overdue: "Overdue",
      paid: "Paid",
      sent: "Sent",
      cancelled: "Cancelled"
    };
    return node("span", "status-chip " + status, labels[status] || status);
  }

  function renderProfile() {
    const settings = state.settings || {};
    $("profileInitial").textContent = (settings.senderName || "R").trim().charAt(0).toUpperCase();
    $("profileName").textContent = settings.senderName || "Workspace owner";
    $("profileWorkspace").textContent = settings.workspaceName || "Workspace";
  }

  function renderMetrics() {
    const customers = state.customers || [];
    const reminders = state.reminders || [];
    const openBalance = customers.reduce((sum, c) => sum + Number(c.openBalance || 0), 0);
    const needingFollowup = customers.filter((c) => Number(c.openBalance || 0) > 0 && c.status === "active").length;
    const scheduled = reminders.filter((r) => r.status === "scheduled").length;
    $("totalOutstanding").textContent = money(openBalance);
    $("followupCount").textContent = String(needingFollowup);
    $("scheduledMetric").textContent = String(scheduled);
    $("scheduledCount").textContent = String(scheduled);
  }

  function renderFollowups() {
    const list = $("followupList");
    list.replaceChildren();
    const contacts = state.customers
      .filter((c) => c.status === "active" && Number(c.openBalance || 0) > 0)
      .sort((a, b) => Number(b.openBalance || 0) - Number(a.openBalance || 0))
      .slice(0, 5);
    if (!contacts.length) {
      list.append(node("div", "empty", "No customers need a follow-up right now."));
      return;
    }
    contacts.forEach((customer) => {
      const row = node("div", "invoice");
      const left = node("div");
      left.append(node("div", "customer", customer.name));
      left.append(node("div", "invoice-sub", customer.company + (customer.openInvoice ? " · Invoice " + customer.openInvoice : "")));
      left.append(statusChip(customer.status));
      const right = node("div", "invoice-right");
      right.append(node("div", "money", money(customer.openBalance)));
      const contact = node("div", "invoice-sub", "Last contact " + relativeTime(customer.lastContactedAt));
      right.append(contact);
      row.append(left, right);
      row.addEventListener("click", () => openCustomerDetails(customer.id));
      row.style.cursor = "pointer";
      list.append(row);
    });
  }

  function renderActivityItems(list, items, emptyText, compact) {
    list.replaceChildren();
    if (!items || !items.length) {
      list.append(node("div", "empty", emptyText));
      return;
    }
    items.forEach((item) => {
      const row = node("div", compact ? "activity-item" : "activity-row");
      if (compact) {
        row.append(node("span", "activity-dot"));
        const main = node("div");
        const title = node("div", "activity-text", item.title);
        const detail = node("div", "activity-time", relativeTime(item.timestamp) + (item.detail ? " — " + item.detail : ""));
        main.append(title, detail);
        row.append(main);
      } else {
        const main = node("div", "activity-main");
        const titleLine = node("div", "activity-titleline");
        titleLine.append(node("strong", "", item.title));
        titleLine.append(node("span", "activity-category", "· " + categoryLabel(item.category)));
        main.append(titleLine, node("div", "activity-detail", item.detail));
        const byline = node("div", "activity-byline");
        byline.append(node("span", "", item.actor || "—"));
        byline.append(node("span", "", "·"));
        byline.append(node("time", "", formatTime(item.timestamp, state.settings.timezone)));
        row.append(main, byline);
      }
      list.append(row);
    });
  }

  function categoryLabel(category) {
    return ({ voice: "Voice run", reminder: "Reminder", customer: "Customer", invoice: "Invoice", payment: "Payment", payment_promise: "Payment promise", settings: "Settings" })[category] || "Activity";
  }

  const GREETING_TEMPLATES = {
    morning: [
      { id: "morning-1", prefix: "Good morning, ", subtitle: "Ready to manage today’s khata?" },
      { id: "morning-2", prefix: "A calm start, ", subtitle: "Your business, one voice away." },
      { id: "morning-3", prefix: "Ready for the day, ", suffix: "?", subtitle: "Check balances or add today’s credit sales." },
      { id: "morning-4", prefix: "Good to see you, ", subtitle: "Speak naturally to manage your customers." }
    ],
    afternoon: [
      { id: "afternoon-1", prefix: "Good afternoon, ", subtitle: "What’s happening in your shop today?" },
      { id: "afternoon-2", prefix: "Right on cue, ", subtitle: "Speak or type to manage your khata." },
      { id: "afternoon-3", prefix: "Welcome back, ", subtitle: "Keep every customer record up to date." },
      { id: "afternoon-4", prefix: "What’s next, ", suffix: "?", subtitle: "Tell me which customer you want to work with." }
    ],
    evening: [
      { id: "evening-1", prefix: "Good evening, ", subtitle: "Wrap up the day with a quick ledger check." },
      { id: "evening-2", prefix: "Wrapping up, ", suffix: "?", subtitle: "Review the day’s credit sales before you sign off." },
      { id: "evening-3", prefix: "Still in flow, ", subtitle: "Your khata is just a voice command away." },
      { id: "evening-4", prefix: "Clear the desk, ", subtitle: "Speak a credit sale before you call it a day." }
    ],
    night: [
      { id: "night-1", prefix: "Working late, ", suffix: "?", subtitle: "Check your khata or prepare a credit sale." },
      { id: "night-2", prefix: "Quiet hours, ", subtitle: "Your business, one voice away." },
      { id: "night-3", prefix: "Good to see you, ", subtitle: "Capture a credit sale while it’s fresh in your mind." }
    ]
  };

  function getTimePeriod(now) {
    const hour = now.getHours();
    if (hour >= 5 && hour < 12) return "morning";
    if (hour >= 12 && hour < 17) return "afternoon";
    if (hour >= 17 && hour < 22) return "evening";
    return "night";
  }

  function formatHeroContextLine(now, followupCount, scheduledCount) {
    const datePart = now.toLocaleDateString("en-US", {
      weekday: "long",
      month: "short",
      day: "numeric"
    });
    const parts = [datePart];
    if (followupCount > 0) {
      parts.push(followupCount + " follow-up" + (followupCount === 1 ? "" : "s") + " pending");
    }
    if (scheduledCount > 0) parts.push(scheduledCount + " scheduled");
    return parts.join(" · ");
  }

  function getDynamicGreeting(now) {
    const period = getTimePeriod(now);
    const templates = GREETING_TEMPLATES[period];
    const index = ((state.greetingIndex % templates.length) + templates.length) % templates.length;
    const template = templates[index];
    return {
      id: template.id,
      prefix: template.prefix,
      highlightName: (state.settings.senderName || "").trim() || "there",
      suffix: template.suffix || "",
      subtitle: template.subtitle,
      contextLine: formatHeroContextLine(
        now,
        state.customers.filter((customer) => customer.status === "active" && Number(customer.openBalance || 0) > 0).length,
        state.reminders.filter((reminder) => reminder.status === "scheduled").length
      )
    };
  }

  function shouldPauseGreetingRotation() {
    return state.busy ||
      Boolean(state.currentDraft) ||
      Boolean($("draftArea").children.length) ||
      $("micBtn").classList.contains("listening") ||
      $("commandInput").value.trim().length > 0;
  }

  function renderHomeHeader(animate) {
    const greeting = getDynamicGreeting(new Date());
    $("homeMeta").textContent = greeting.contextLine;
    $("homeGreetingPrefix").textContent = greeting.prefix;
    $("homeGreetingName").textContent = greeting.highlightName;
    $("homeGreetingEnd").textContent = greeting.suffix;
    $("homeSubheading").textContent = greeting.subtitle;

    if (animate && state.activeGreetingId !== greeting.id) {
      const motion = $("homeGreetingMotion");
      motion.classList.remove("is-entering");
      void motion.offsetWidth;
      motion.classList.add("is-entering");
    }
    state.activeGreetingId = greeting.id;
  }

  function renderHome() {
    renderHomeHeader(true);
    renderFollowups();
    renderActivityItems($("activityList"), state.activity.slice(0, 7), "No activity yet. Try a voice command.", true);
    renderMetrics();
    renderHomeContext();
  }

  function renderCustomers() {
    const query = $("customerSearch").value.trim().toLowerCase();
    const filtered = state.customers.filter((customer) => {
      if (state.customerFilter === "needs_followup" && (customer.status !== "active" || Number(customer.openBalance || 0) <= 0)) return false;
      if (state.customerFilter === "active" && customer.status !== "active") return false;
      if (state.customerFilter === "inactive" && customer.status !== "inactive") return false;
      if (!query) return true;
      return [
        customer.name, customer.company, customer.email, customer.phone,
        customer.openInvoice || "", customer.type || ""
      ].join(" ").toLowerCase().includes(query);
    });
    $("customerCount").textContent = filtered.length + (filtered.length === 1 ? " customer" : " customers");
    const tbody = $("customerRows");
    tbody.replaceChildren();
    if (!filtered.length) {
      const tr = node("tr");
      const td = node("td", "empty-cell", "No matching customers. Try a different filter or search.");
      td.colSpan = 7;
      tr.append(td);
      tbody.append(tr);
      return;
    }
    filtered.forEach((customer) => {
      const tr = node("tr");
      const nameCell = node("td");
      nameCell.append(node("div", "customer", customer.name));
      nameCell.append(node("div", "table-muted", customer.company));
      const contactCell = node("td");
      contactCell.append(node("div", "contact-main", customer.email || "No email saved"));
      if (customer.phone) contactCell.append(node("div", "contact-phone", customer.phone));
      const channelLabel = customer.preferredChannel === "whatsapp" ? "WhatsApp" : customer.preferredChannel === "sms" ? "SMS" : "Email";
      const channelCell = node("td", "", channelLabel);
      const statusCell = node("td");
      statusCell.append(statusChip(customer.openBalance > 0 && customer.status === "active" ? "needs_followup" : customer.status));
      const balanceCell = node("td", "align-right", money(customer.openBalance));
      if (customer.openInvoice) balanceCell.append(node("div", "table-muted", customer.openInvoice));
      const lastCell = node("td", "align-right", relativeTime(customer.lastContactedAt));
      const actionsCell = node("td");
      const actions = node("div", "row-actions");
      const draft = node("button", "small-action", "Draft");
      draft.type = "button";
      draft.addEventListener("click", (event) => {
        event.stopPropagation();
        draftForCustomer(customer);
      });
      actions.append(draft);
      actionsCell.append(actions);
      tr.append(nameCell, contactCell, channelCell, statusCell, balanceCell, lastCell, actionsCell);
      tr.addEventListener("click", () => openCustomerDetails(customer.id));
      tbody.append(tr);
    });
  }

  function renderReminders() {
    const query = $("reminderSearch").value.trim().toLowerCase();
    const filtered = state.reminders.filter((reminder) => {
      if (state.reminderFilter !== "all" && reminder.status !== state.reminderFilter) return false;
      if (!query) return true;
      return [
        reminder.customerName, reminder.subject, reminder.message, reminder.recipientContact
      ].join(" ").toLowerCase().includes(query);
    });
    $("reminderCount").textContent = filtered.length + (filtered.length === 1 ? " record" : " records");
    const list = $("reminderRows");
    list.replaceChildren();
    if (!filtered.length) {
      list.append(node("div", "empty", state.reminders.length ? "No reminders match this filter." : "No reminders yet. Use the voice assistant or create one manually."));
      return;
    }
    filtered.forEach((reminder) => {
      const row = node("div", "reminder-row");
      const main = node("div", "reminder-main");
      const primary = node("button", "reminder-primary");
      primary.type = "button";
      primary.setAttribute("aria-expanded", String(state.expandedReminder === reminder.id));
      const title = node("div", "reminder-title");
      title.append(node("span", "", reminder.customerName));
      title.append(node("span", "reminder-subject", "· " + reminder.subject));
      const meta = node("div", "reminder-meta");
      meta.append(node("span", "", reminder.channel === "whatsapp" ? "WhatsApp" : reminder.channel === "email" ? "Email" : "SMS"));
      meta.append(node("span", "", "·"));
      meta.append(node("span", "", reminder.recipientContact));
      meta.append(node("span", "", "·"));
      meta.append(node("span", "", reminder.scheduledLabel || formatTime(reminder.scheduledFor, state.settings.timezone)));
      primary.append(title, meta);
      primary.addEventListener("click", () => {
        state.expandedReminder = state.expandedReminder === reminder.id ? null : reminder.id;
        renderReminders();
      });
      const actions = node("div", "reminder-actions");
      actions.append(statusChip(reminder.status));
      if (["draft", "scheduled", "approved", "handoff_opened"].includes(reminder.status)) {
        const handoffLabel = reminder.channel === "whatsapp" ? (reminder.status === "handoff_opened" ? "Open WhatsApp again" : "Open WhatsApp") :
          reminder.channel === "email" ? "Open email draft" : "Open SMS";
        const handoff = node("button", "small-action", handoffLabel);
        handoff.type = "button";
        handoff.addEventListener("click", () => openReminderHandoff(reminder));
        actions.append(handoff);
      }
      if (reminder.status === "handoff_opened") {
        const mark = node("button", "small-action", "Confirm sent");
        mark.type = "button";
        mark.title = "Use only after pressing Send in the messaging app";
        mark.addEventListener("click", () => changeReminderStatus(reminder, "sent"));
        actions.append(mark);
      }
      const edit = node("button", "small-action", "Edit");
      edit.type = "button";
      edit.addEventListener("click", () => openReminderModal(reminder));
      actions.append(edit);
      if (["scheduled", "draft", "approved", "handoff_opened"].includes(reminder.status)) {
        const cancel = node("button", "small-action danger", "Cancel");
        cancel.type = "button";
        cancel.addEventListener("click", () => changeReminderStatus(reminder, "cancelled"));
        actions.append(cancel);
      } else {
        const remove = node("button", "small-action danger", "Delete");
        remove.type = "button";
        remove.addEventListener("click", () => deleteReminder(reminder.id));
        actions.append(remove);
      }
      main.append(primary, actions);
      row.append(main);
      if (state.expandedReminder === reminder.id) {
        const detail = node("div", "reminder-expanded");
        detail.textContent = reminder.message;
        if (reminder.sourceCommand) detail.append(node("div", "reminder-source", "Voice command: “" + reminder.sourceCommand + "”"));
        row.append(detail);
      }
      list.append(row);
    });
  }

  function renderActivity() {
    const query = $("activitySearch").value.trim().toLowerCase();
    const filtered = state.activity.filter((item) => {
      if (state.activityFilter !== "all" && item.category !== state.activityFilter) return false;
      if (!query) return true;
      return [item.title, item.detail, item.actor].join(" ").toLowerCase().includes(query);
    });
    renderActivityItems($("activityFullList"), filtered, "No activity entries. Actions across the workspace will appear here.", false);
  }

  function renderSettings() {
    const s = state.settings || {};
    $("setWorkspace").value = s.workspaceName || "";
    $("setSender").value = s.senderName || "";
    $("setSenderEmail").value = s.senderEmail || "";
    $("setLanguage").value = s.voiceLanguage || "hi-IN";
    $("setSendTime").value = s.defaultSendTime || "09:00";
    $("setTimezone").value = s.timezone || "Asia/Kolkata";
    $("setRequireApproval").checked = s.requireApproval !== false;
    $("setSkipWeekends").checked = s.skipWeekends !== false;
    document.querySelectorAll("#defaultChannelControl button").forEach((b) => b.classList.toggle("selected", b.dataset.value === (s.defaultChannel || "whatsapp")));
    document.querySelectorAll("#toneControl button").forEach((b) => b.classList.toggle("selected", b.dataset.value === (s.tone || "concise")));
  }

  function renderAll() {
    renderProfile();
    renderHome();
    renderCustomers();
    renderReminders();
    renderActivity();
    renderSettings();
  }

  function setFilterButtons(containerId, value) {
    document.querySelectorAll("#" + containerId + " button").forEach((button) => {
      button.classList.toggle("selected", button.dataset.filter === value);
    });
  }

  function openModal(id) {
    $(id).classList.add("open");
    $(id).setAttribute("aria-hidden", "false");
  }

  function closeModal(id) {
    $(id).classList.remove("open");
    $(id).setAttribute("aria-hidden", "true");
  }

  function closeAllModals() {
    document.querySelectorAll(".modal-layer.open").forEach((modal) => closeModal(modal.id));
  }

  function openCustomerModal(customer) {
    $("customerForm").reset();
    $("customerId").value = customer ? customer.id : "";
    $("customerModalTitle").textContent = customer ? "Edit customer" : "Add customer";
    $("customerType").value = customer ? (customer.type || "individual") : "individual";
    $("customerName").value = customer ? customer.name : "";
    $("customerCompany").value = customer ? customer.company : "";
    $("customerEmail").value = customer ? customer.email : "";
    $("customerPhone").value = customer ? customer.phone : "";
    $("customerChannel").value = customer ? customer.preferredChannel : "whatsapp";
    $("customerStatus").value = customer ? customer.status : "active";
    $("customerNotes").value = customer ? customer.notes : "";
    openModal("customerModal");
    $("customerName").focus();
  }

  function openCustomerDetails(id) {
    const customer = state.customers.find((c) => c.id === id);
    if (!customer) return;
    const body = $("customerDetailBody");
    body.replaceChildren();
    const top = node("div", "detail-grid");
    const entries = [
      ["Customer type", customer.type === "company" ? "Company" : "Individual"],
      ["Company", customer.company || "—"],
      ["Status", customer.status === "inactive" ? "Inactive" : "Active"],
      ["Email", customer.email],
      ["Phone", customer.phone || "—"],
      ["Preferred channel", customer.preferredChannel === "whatsapp" ? "WhatsApp" : customer.preferredChannel === "sms" ? "SMS" : "Email"],
      ["Open balance", money(customer.openBalance)],
      ["Last contact", relativeTime(customer.lastContactedAt)]
    ];
    entries.forEach((entry) => {
      const cell = node("div", "detail-cell");
      cell.append(node("small", "", entry[0]), node("strong", "", entry[1]));
      top.append(cell);
    });
    body.append(top);

    const notes = node("div", "detail-notes");
    notes.append(node("strong", "", "Notes and preferences"), node("p", "", customer.notes || "No notes added."));
    body.append(notes);

    const customerInvoices = state.invoices.filter((invoice) => invoice.customerId === customer.id);
    const invoiceWrap = node("div", "detail-reminders");
    const invoiceHeading = node("div", "section-heading");
    invoiceHeading.append(node("strong", "", "Invoices (" + customerInvoices.length + ")"));
    const addInvoice = node("button", "small-action", "Add invoice");
    addInvoice.type = "button";
    addInvoice.addEventListener("click", () => openInvoiceModal(customer));
    invoiceHeading.append(addInvoice);
    invoiceWrap.append(invoiceHeading);
    if (customerInvoices.length) {
      customerInvoices.forEach((invoice) => {
        const card = node("div", "detail-invoice");
        const header = node("div", "detail-reminder");
        header.append(node("strong", "", invoice.invoiceNumber), statusChip(invoice.status));
        card.append(header);
        card.append(node("div", "invoice-sub", "Issued " + safeDate(invoice.invoiceDate) + " · Due " + safeDate(invoice.dueDate)));
        (invoice.items || []).forEach((item) => {
          card.append(node("div", "invoice-sub", item.name + " · " + item.quantity + " × " + money(item.unitPrice)));
        });
        const totals = node("div", "invoice-sub", "Total " + money(invoice.totalAmount) + " · Paid " + money(invoice.paidAmount) + " · Outstanding " + money(invoice.outstanding));
        card.append(totals);
        const invoicePayments = state.payments.filter((payment) => payment.invoiceId === invoice.id);
        if (invoicePayments.length) {
          const paymentLines = node("div", "invoice-sub", "Payments: " + invoicePayments.map((p) => money(p.amount) + " on " + safeDate(p.paymentDate)).join(" · "));
          card.append(paymentLines);
        }
        const promises = invoice.paymentPromises || [];
        promises.forEach((promise) => {
          const promiseLine = node("div", "invoice-sub", "Promise: " + money(promise.promisedAmount) + " by " + safeDate(promise.promisedDate) + " · " + (promise.status || "active"));
          card.append(promiseLine);
        });
        const invoiceActions = node("div", "row-actions");
        if (invoice.outstanding > 0) {
          const paymentButton = node("button", "small-action", "Record payment");
          paymentButton.type = "button";
          paymentButton.addEventListener("click", () => openPaymentModal(invoice));
          const promiseButton = node("button", "small-action", "Add promise");
          promiseButton.type = "button";
          promiseButton.addEventListener("click", () => openPromiseModal(invoice));
          invoiceActions.append(paymentButton, promiseButton);
        }
        card.append(invoiceActions);
        invoiceWrap.append(card);
      });
    } else {
      invoiceWrap.append(node("p", "invoice-sub", "No invoices recorded for this customer."));
    }
    body.append(invoiceWrap);

    const related = state.reminders.filter((r) => r.customerId === customer.id);
    const relatedWrap = node("div", "detail-reminders");
    relatedWrap.append(node("strong", "", "Reminder history (" + related.length + ")"));
    if (related.length) {
      related.forEach((r) => {
        const item = node("div", "detail-reminder");
        item.append(node("span", "", r.subject), statusChip(r.status));
        relatedWrap.append(item);
      });
    } else {
      relatedWrap.append(node("p", "invoice-sub", "No reminders have been created for this customer yet."));
    }
    body.append(relatedWrap);

    const actions = node("div", "modal-actions");
    const draft = node("button", "primary-action", "Draft reminder");
    draft.type = "button";
    draft.addEventListener("click", () => {
      closeModal("customerDetailModal");
      draftForCustomer(customer);
    });
    const edit = node("button", "secondary-button", "Edit");
    edit.type = "button";
    edit.addEventListener("click", () => {
      closeModal("customerDetailModal");
      openCustomerModal(customer);
    });
    const remove = node("button", "small-action danger", "Delete customer");
    remove.type = "button";
    remove.addEventListener("click", () => {
      closeModal("customerDetailModal");
      deleteCustomer(customer.id);
    });
    actions.append(remove, edit, draft);
    body.append(actions);
    $("customerDetailTitle").textContent = customer.name;
    openModal("customerDetailModal");
  }

  function localDateValue(date) {
    const value = date || new Date();
    const pad = (part) => String(part).padStart(2, "0");
    return value.getFullYear() + "-" + pad(value.getMonth() + 1) + "-" + pad(value.getDate());
  }

  function openInvoiceModal(customer) {
    $("invoiceForm").reset();
    $("invoiceCustomerId").value = customer.id;
    $("invoiceDate").value = localDateValue();
    $("invoiceDueDate").value = localDateValue(new Date(Date.now() + 7 * 86400000));
    $("invoiceModalTitle").textContent = "Add invoice for " + customer.name;
    openModal("invoiceModal");
    $("invoiceNumber").focus();
  }

  async function submitInvoice(event) {
    event.preventDefault();
    const lines = $("invoiceItems").value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const items = lines.map((line) => {
      const parts = line.split("|").map((part) => part.trim());
      return { name: parts[0], quantity: Number(parts[1]), unitPrice: Number(parts[2]) };
    });
    if (!items.length || items.some((item) => !item.name || !Number.isFinite(item.quantity) || !Number.isFinite(item.unitPrice))) {
      toast("Enter each item as: item name | quantity | unit price.");
      return;
    }
    const promiseAmount = $("invoicePromiseAmount").value;
    const promiseDate = $("invoicePromiseDate").value;
    const payload = {
      customerId: $("invoiceCustomerId").value,
      invoiceNumber: $("invoiceNumber").value.trim(),
      invoiceDate: $("invoiceDate").value,
      dueDate: $("invoiceDueDate").value,
      items,
      notes: $("invoiceNotes").value.trim()
    };
    if (promiseAmount || promiseDate || $("invoicePromiseNote").value.trim()) {
      payload.paymentPromise = {
        promisedAmount: Number(promiseAmount),
        promisedDate: promiseDate,
        note: $("invoicePromiseNote").value.trim()
      };
    }
    const button = $("saveInvoiceBtn");
    button.disabled = true;
    button.textContent = "Saving…";
    try {
      const data = await workspaceAction("create_invoice", { invoice: payload });
      closeModal("invoiceModal");
      state.activity.unshift(data.activity);
      await refreshWorkspaceData();
      openCustomerDetails(payload.customerId);
      toast("Invoice and items saved.");
    } catch (error) {
      toast(error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Save invoice";
    }
  }

  function openPaymentModal(invoice) {
    $("paymentForm").reset();
    $("paymentInvoiceId").value = invoice.id;
    $("paymentAmount").value = invoice.outstanding;
    $("paymentAmount").max = invoice.outstanding;
    $("paymentDate").value = localDateValue();
    $("paymentModalTitle").textContent = "Record payment · " + invoice.invoiceNumber;
    openModal("paymentModal");
    $("paymentAmount").focus();
  }

  async function submitPayment(event) {
    event.preventDefault();
    const invoiceId = $("paymentInvoiceId").value;
    const payload = {
      invoiceId,
      amount: Number($("paymentAmount").value),
      paymentDate: $("paymentDate").value,
      method: $("paymentMethod").value,
      reference: $("paymentReference").value.trim(),
      notes: $("paymentNotes").value.trim()
    };
    const button = $("savePaymentBtn");
    button.disabled = true;
    button.textContent = "Saving…";
    try {
      const data = await workspaceAction("record_payment", { payment: payload });
      closeModal("paymentModal");
      state.activity.unshift(data.activity);
      await refreshWorkspaceData();
      const invoice = state.invoices.find((entry) => entry.id === invoiceId);
      if (invoice) openCustomerDetails(invoice.customerId);
      toast("Payment recorded. Outstanding balance recalculated.");
    } catch (error) {
      toast(error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Record payment";
    }
  }

  function openPromiseModal(invoice) {
    $("promiseForm").reset();
    $("promiseInvoiceId").value = invoice.id;
    $("promiseAmount").value = invoice.outstanding;
    $("promiseDate").value = localDateValue(new Date(Date.now() + 7 * 86400000));
    $("promiseModalTitle").textContent = "Payment promise · " + invoice.invoiceNumber;
    openModal("promiseModal");
    $("promiseAmount").focus();
  }

  async function submitPromise(event) {
    event.preventDefault();
    const invoiceId = $("promiseInvoiceId").value;
    const payload = {
      invoiceId,
      promisedAmount: Number($("promiseAmount").value),
      promisedDate: $("promiseDate").value,
      note: $("promiseNote").value.trim()
    };
    const button = $("savePromiseBtn");
    button.disabled = true;
    button.textContent = "Saving…";
    try {
      const data = await workspaceAction("add_payment_promise", { paymentPromise: payload });
      closeModal("promiseModal");
      state.activity.unshift(data.activity);
      await refreshWorkspaceData();
      const invoice = state.invoices.find((entry) => entry.id === invoiceId);
      if (invoice) openCustomerDetails(invoice.customerId);
      toast("Payment promise saved to invoice history.");
    } catch (error) {
      toast(error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Save promise";
    }
  }

  function draftForCustomer(customer) {
    const invoice = customer.openInvoice ? " about invoice " + customer.openInvoice : "";
    const channel = customer.preferredChannel === "email" ? " via email" : customer.preferredChannel === "sms" ? " via SMS" : " via WhatsApp";
    const time = state.settings.defaultSendTime || "09:00";
    const hour24 = Number(time.split(":")[0]);
    const minute = time.split(":")[1] || "00";
    const ampm = hour24 >= 12 ? "PM" : "AM";
    const hour12 = (hour24 % 12) || 12;
    $("commandInput").value = "Remind " + customer.name + invoice + " tomorrow at " + hour12 + ":" + minute + " " + ampm + channel;
    setActiveView("home");
    $("commandInput").focus();
    toast("Command prepared for " + customer.name + ".");
  }

  async function submitCustomer(event) {
    event.preventDefault();
    const id = $("customerId").value;
    const customer = {
      id: id || undefined,
      type: $("customerType").value,
      fullName: $("customerName").value.trim(),
      company: $("customerCompany").value.trim(),
      email: $("customerEmail").value.trim(),
      phone: $("customerPhone").value.trim(),
      preferredChannel: $("customerChannel").value,
      status: $("customerStatus").value,
      notes: $("customerNotes").value.trim()
    };
    const button = $("saveCustomerBtn");
    button.disabled = true;
    button.textContent = "Saving…";
    try {
      const data = await workspaceAction(id ? "update_customer" : "create_customer", { customer: customer });
      closeModal("customerModal");
      await refreshWorkspaceData();
      toast(id ? "Customer updated." : "Customer added.");
    } catch (error) {
      toast(error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Save customer";
    }
  }

  async function deleteCustomer(id) {
    const customer = state.customers.find((c) => c.id === id);
    if (!customer || !window.confirm("Delete " + customer.name + " from the customer directory?")) return;
    try {
      const data = await workspaceAction("delete_customer", { id: id });
      await refreshWorkspaceData();
      toast("Customer removed.");
    } catch (error) { toast(error.message); }
  }

  function toLocalInput(iso) {
    const date = iso ? new Date(iso) : new Date(Date.now() + 86400000);
    if (Number.isNaN(date.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) + "T" + pad(date.getHours()) + ":" + pad(date.getMinutes());
  }

  function populateReminderCustomerSelect(selected) {
    const select = $("reminderCustomer");
    select.replaceChildren();
    select.append(new Option("Custom recipient…", ""));
    state.customers.forEach((customer) => {
      select.append(new Option(customer.name + (customer.company ? " — " + customer.company : ""), customer.id));
    });
    select.value = selected || "";
  }

  function applyReminderCustomer(id) {
    const customer = state.customers.find((c) => c.id === id);
    if (!customer) return;
    $("reminderCustomerName").value = customer.name;
    $("reminderChannel").value = customer.preferredChannel || "whatsapp";
    $("reminderContact").value = customer.preferredChannel === "email" ? customer.email : customer.phone;
    $("reminderSubject").value = customer.openInvoice ? "Payment reminder: Invoice " + customer.openInvoice : "";
    updateRecipientLabel();
  }

  function updateRecipientLabel() {
    const channel = $("reminderChannel").value;
    $("recipientLabel").firstChild.textContent = channel === "email" ? "Email address" : "Phone number";
    $("reminderSubject").closest("label").classList.toggle("hidden", channel !== "email");
  }

  function openReminderModal(reminder) {
    $("reminderForm").reset();
    $("reminderId").value = reminder ? reminder.id : "";
    $("reminderModalTitle").textContent = reminder ? "Edit reminder" : "New reminder";
    populateReminderCustomerSelect(reminder ? reminder.customerId : (state.customers[0] ? state.customers[0].id : ""));
    if (reminder) {
      $("reminderCustomerName").value = reminder.customerName;
      $("reminderContact").value = reminder.recipientContact;
      $("reminderChannel").value = reminder.channel;
      $("reminderSchedule").value = toLocalInput(reminder.scheduledFor);
      $("reminderSubject").value = reminder.subject;
      $("reminderMessage").value = reminder.message;
      $("reminderStatus").value = reminder.status;
    } else {
      const first = state.customers[0];
      if (first) applyReminderCustomer(first.id);
      $("reminderSchedule").value = toLocalInput(null);
      $("reminderMessage").value = "";
      $("reminderStatus").value = "scheduled";
    }
    updateRecipientLabel();
    openModal("reminderModal");
  }

  async function submitReminder(event) {
    event.preventDefault();
    const id = $("reminderId").value;
    const schedule = $("reminderSchedule").value;
    const date = new Date(schedule);
    if (!schedule || Number.isNaN(date.getTime())) {
      toast("Choose a valid schedule date and time.");
      return;
    }
    const payload = {
      id: id || undefined,
      customerId: $("reminderCustomer").value || null,
      customerName: $("reminderCustomerName").value.trim(),
      recipientContact: $("reminderContact").value.trim(),
      channel: $("reminderChannel").value,
      subject: $("reminderSubject").value.trim() || "Payment reminder",
      message: $("reminderMessage").value.trim(),
      language: "en",
      invoiceId: (state.invoices.find((invoice) => invoice.customerId === ($("reminderCustomer").value || null) && invoice.outstanding > 0) || {}).id || null,
      scheduledFor: date.toISOString(),
      scheduledLabel: formatScheduleLabel(date),
      status: $("reminderStatus").value,
      sourceCommand: id ? (state.reminders.find((r) => r.id === id) || {}).sourceCommand : "Created manually"
    };
    const button = $("saveReminderBtn");
    button.disabled = true;
    button.textContent = "Saving…";
    try {
      const data = await workspaceAction(id ? "update_reminder" : "create_reminder", { reminder: payload });
      if (id) state.reminders = state.reminders.map((r) => r.id === id ? data.reminder : r);
      else state.reminders.unshift(data.reminder);
      state.activity.unshift(data.activity);
      closeModal("reminderModal");
      renderAll();
      toast(id ? "Reminder updated." : "Reminder saved to the queue. No message was sent.");
    } catch (error) { toast(error.message); }
    finally {
      button.disabled = false;
      button.textContent = id ? "Save changes" : "Schedule reminder";
    }
  }

  async function openReminderHandoff(reminder) {
    const message = encodeURIComponent(reminder.message || "");
    const phone = String(reminder.recipientContact || "").replace(/\D/g, "");
    let target = "";
    if (reminder.channel === "whatsapp") {
      if (phone.length < 10) { toast("Add a valid phone number before opening WhatsApp."); return; }
      target = "https://wa.me/" + phone + "?text=" + message;
    } else if (reminder.channel === "email") {
      target = "mailto:" + encodeURIComponent(reminder.recipientContact) +
        "?subject=" + encodeURIComponent(reminder.subject || "Payment reminder") + "&body=" + message;
    } else {
      if (phone.length < 10) { toast("Add a valid phone number before opening SMS."); return; }
      target = "sms:" + phone + "?body=" + message;
    }
    if (!window.confirm("Open the " + reminder.channel + " app with this prefilled reminder? You must press Send there. Nothing is sent automatically.")) return;
    window.open(target, "_blank", "noopener,noreferrer");
    await changeReminderStatus(reminder, "handoff_opened");
    toast("Messaging app opened. Press Send there to contact the customer.");
  }

  async function changeReminderStatus(reminder, status) {
    const payload = Object.assign({}, reminder, { status: status });
    if (status === "sent") {
      if (!window.confirm("Confirm that you personally pressed Send in the messaging app? This records your confirmation; delivery is not independently verified.")) return;
    }
    try {
      const data = await workspaceAction("update_reminder", { reminder: payload });
      state.reminders = state.reminders.map((r) => r.id === reminder.id ? data.reminder : r);
      state.activity.unshift(data.activity);
      renderAll();
      toast(status === "sent" ? "Your send confirmation was recorded." : "Reminder cancelled.");
    } catch (error) { toast(error.message); }
  }

  async function deleteReminder(id) {
    const reminder = state.reminders.find((r) => r.id === id);
    if (!reminder || !window.confirm("Delete this reminder record?")) return;
    try {
      const data = await workspaceAction("delete_reminder", { id: id });
      state.reminders = state.reminders.filter((r) => r.id !== id);
      state.activity.unshift(data.activity);
      renderAll();
      toast("Reminder deleted.");
    } catch (error) { toast(error.message); }
  }

  function parseSchedule(command) {
    const now = new Date();
    let target = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const lower = command.toLowerCase();
    if (lower.includes("tomorrow")) target.setDate(target.getDate() + 1);
    else if (lower.includes("today")) target.setDate(target.getDate());
    else {
      const dayNames = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
      const match = lower.match(/(?:next|on)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)/);
      if (match) {
        const wanted = dayNames.indexOf(match[1]);
        let delta = (wanted - target.getDay() + 7) % 7;
        if (delta === 0 || lower.includes("next ")) delta += 7;
        target.setDate(target.getDate() + delta);
      } else {
        const inDays = lower.match(/in\s+(\d+)\s+days?/);
        target.setDate(target.getDate() + (inDays ? Number(inDays[1]) : 1));
      }
    }
    const defaultTime = (state.settings.defaultSendTime || "09:00").split(":");
    let hour = Number(defaultTime[0] || 9);
    let minute = Number(defaultTime[1] || 0);
    const timeMatch = lower.match(/\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
    if (timeMatch) {
      hour = Number(timeMatch[1]);
      minute = Number(timeMatch[2] || 0);
      const suffix = (timeMatch[3] || "").toLowerCase();
      if (suffix === "pm" && hour < 12) hour += 12;
      if (suffix === "am" && hour === 12) hour = 0;
    }
    target.setHours(hour, minute, 0, 0);
    if (state.settings.skipWeekends) {
      if (target.getDay() === 6) target.setDate(target.getDate() + 2);
      if (target.getDay() === 0) target.setDate(target.getDate() + 1);
    }
    return { scheduledFor: target.toISOString(), scheduledLabel: formatScheduleLabel(target) };
  }

  function renderDraft(draft) {
    const area = $("draftArea");
    area.replaceChildren();
    if (!draft) return;
    state.currentDraft = draft;
    const card = node("div", "draft");
    const header = node("div", "drafthead");
    header.append(node("span", "", "Reminder preview · " + draft.customerName));
    header.append(node("span", "panelmeta", draft.channel.toUpperCase()));
    card.append(header);
    const meta = node("div", "draft-kv");
    const kvs = [
      ["Recipient", draft.recipientContact],
      ["Scheduled time", draft.scheduledLabel],
      ["Company", draft.company],
      ["Channel", draft.channel.toUpperCase()]
    ];
    kvs.forEach((pair) => {
      const item = node("span");
      item.append(node("strong", "", pair[0] + ": "), document.createTextNode(pair[1]));
      meta.append(item);
    });
    card.append(meta);
    const subject = node("div", "draft-subject", "Subject: " + draft.subject);
    const message = node("div", "draftbody", draft.message);
    card.append(subject, message);
    const note = node("div", "draft-note", "Review and edit before saving. This creates a reminder record; no message is sent from this preview.");
    card.append(note);

    const actions = node("div", "actions");
    const edit = node("button", "secondary", "Edit draft");
    edit.type = "button";
    edit.addEventListener("click", () => {
      const existing = card.querySelector(".draft-editor");
      if (existing) { existing.remove(); edit.textContent = "Edit draft"; return; }
      const editor = node("div", "draft-editor");
      const subjectLabel = node("label", "", "Subject");
      const subjectInput = node("input");
      subjectInput.value = draft.subject;
      subjectLabel.append(subjectInput);
      const messageLabel = node("label", "", "Message");
      const messageInput = node("textarea");
      messageInput.value = draft.message;
      messageLabel.append(messageInput);
      const save = node("button", "save-draft", "Save changes");
      save.type = "button";
      save.addEventListener("click", () => {
        draft.subject = subjectInput.value.trim();
        draft.message = messageInput.value.trim();
        if (!draft.subject || !draft.message) { toast("Add a subject and message first."); return; }
        subject.textContent = "Subject: " + draft.subject;
        message.textContent = draft.message;
        editor.remove();
        edit.textContent = "Edit again";
        toast("Draft preview updated.");
      });
      editor.append(subjectLabel, messageLabel, save);
      card.insertBefore(editor, actions);
      edit.textContent = "Editing…";
    });
    const approve = node("button", "approve", "Approve & schedule");
    approve.type = "button";
    approve.addEventListener("click", () => savePreparedDraft(draft, "scheduled"));
    const saveDraft = node("button", "secondary", "Save as draft");
    saveDraft.type = "button";
    saveDraft.addEventListener("click", () => savePreparedDraft(draft, "draft"));
    const cancel = node("button", "cancel-draft", "Cancel");
    cancel.type = "button";
    cancel.addEventListener("click", () => {
      area.replaceChildren();
      state.currentDraft = null;
      $("agentStatus").textContent = "Draft cancelled";
    });
    actions.append(edit, saveDraft, approve, cancel);
    card.append(actions);
    area.append(card);
  }

  async function savePreparedDraft(draft, status) {
    const payload = {
      customerId: draft.customerId,
      invoiceId: draft.invoiceId || null,
      language: draft.language || "en",
      customerName: draft.customerName,
      recipientContact: draft.recipientContact,
      channel: draft.channel,
      subject: draft.subject,
      message: draft.message,
      scheduledFor: draft.scheduledFor,
      scheduledLabel: draft.scheduledLabel,
      status: status,
      sourceCommand: draft.command
    };
    try {
      const data = await workspaceAction("create_reminder", { reminder: payload });
      state.reminders.unshift(data.reminder);
      state.activity.unshift(data.activity);
      renderAll();
      $("draftArea").replaceChildren();
      state.currentDraft = null;
      $("agentStatus").textContent = status === "scheduled" ? "Scheduled in workspace" : "Draft saved";
      toast(status === "scheduled" ? "Reminder scheduled in your workspace. No message was sent." : "Reminder draft saved.");
      setActiveView("reminders");
    } catch (error) { toast(error.message); }
  }

  const CHAT_KEY = "bharat_kirana_conversation_v1";
  let conversationId;
  try { conversationId = sessionStorage.getItem(CHAT_KEY); } catch (_) {}
  if (!conversationId) { conversationId = crypto.randomUUID(); try { sessionStorage.setItem(CHAT_KEY,conversationId); } catch (_) {} }
  let chatTurns = [];
  let contextCustomerId = "";
  try { contextCustomerId = sessionStorage.getItem(CHAT_KEY + ":customer:" + conversationId) || ""; } catch (_) {}
  function selectContextCustomer(customer) {
    if (!customer || !customer.id) return;
    contextCustomerId=customer.id;
    try { sessionStorage.setItem(CHAT_KEY + ":customer:" + conversationId, contextCustomerId); } catch (_) {}
    renderHomeContext();
  }
  function renderHomeContext() {
    const panel=$("homeBusinessContext");
    if(!panel)return;
    panel.replaceChildren();
    const customer=state.customers.find(c=>c.id===contextCustomerId);
    $("compactContextCustomer").textContent=customer?customer.name+" · "+money(customer.openBalance):"Business context";
    if(!customer){
      panel.append(node("p","","Ask about a customer to see their current balance and ledger here."));
      return;
    }
    const person=node("div","home-context-person");
    const avatar=node("span","home-context-avatar",customer.name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join("").toUpperCase());
    const copy=node("div");
    copy.append(node("strong","",customer.name),node("small","",customer.status==="inactive"?"Inactive customer":"Active customer"));
    person.append(avatar,copy);
    const count=state.invoices.filter(i=>i.customerId===customer.id && Number(i.outstanding)>0).length;
    const link=node("button","home-context-link","View customer record →");
    link.type="button";
    link.addEventListener("click",()=>openCustomerDetails(customer.id));
    panel.append(person,node("div","home-context-label","Current outstanding"),node("div","home-context-balance",money(customer.openBalance)),node("div","home-context-label",count+" outstanding invoice"+(count===1?"":"s")),link);
  }
  function scrollChat() {
    requestAnimationFrame(()=>{const el=$("homeChatScroll");if(el)el.scrollTop=el.scrollHeight;});
  }
  function setAgentTrace(entries) {
    $("agentTrace").replaceChildren(...entries.map(e=>node("span",e[1]||"",e[0])));
  }
  function renderChatHistory() {
    const el = $("chatHistory");
    el.replaceChildren();
    for (const turn of chatTurns) {
      const row = node("div","chat-turn");
      row.append(node("div","chat-user",turn.transcript),node("div","chat-assistant",turn.answer));
      el.append(row);
    }
    el.hidden = !chatTurns.length;
    $("homeChatEmpty").hidden=Boolean(chatTurns.length);
    scrollChat();
  }
  async function restoreConversation() {
    const id = conversationId;
    try {
      const data = await request("/kirana-agent",{method:"POST",body:{action:"history",conversation_id:id}});
      if (conversationId !== id || state.busy) return;
      chatTurns = data.turns || [];
      renderChatHistory();
      if(chatTurns.length) {
        const last=chatTurns[chatTurns.length-1];
        const approved=last.status==="approved",sent=last.status==="sent";
        const status=data.preview?(data.preview.kind==="email_reminder"?"Review payment reminder":"Review credit sale"):sent?"Email sent":approved?"Sale recorded":last.status==="cancelled"?"Cancelled":last.status==="sending"?"Sending email":last.status==="send_failed"||last.status==="send_unknown"?"Needs attention":"Conversation restored";
        showAgentOutput(last.answer,status);
        $("draftArea").replaceChildren();
        if(data.preview) {
          selectContextCustomer(data.preview.customer);
          renderKiranaPreview(data.preview);
          setAgentTrace(data.preview.kind==="email_reminder"?[["Customer identified"],["Outstanding balance verified"],["Email prepared"],["Awaiting approval","waiting"]]:[["Customer identified"],["Catalogue prices checked"],["Sale prepared"],["Awaiting confirmation","waiting"]]);
        } else {
          setAgentTrace(sent?[["Email provider accepted"],["Reminder recorded"],["Check inbox for delivery","waiting"]]:[[approved?"Sale recorded":last.status==="cancelled"?"Draft cancelled":last.status==="send_failed"||last.status==="send_unknown"?"Send not confirmed":last.status==="sending"?"Sending email":"Conversation restored"]]);
        }
        scrollChat();
      }
    } catch (_) {}
  }
  function renderEmailPreview(preview) {
    const area=$("draftArea");
    area.replaceChildren();
    area.dataset.commandId=preview.command_id;
    selectContextCustomer(preview.customer);
    const card=node("div","draft-card");
    card.append(node("div","draft-meta","PAYMENT REMINDER · EMAIL"),node("div","draft-subject",preview.customer.name+" · "+money(preview.balance)));
    const details=node("div","draft-note");
    details.append(node("div","","To: "+preview.recipient),node("div","","Subject: "+preview.subject));
    card.append(details);
    const message=node("div","draftbody",preview.message);
    message.style.whiteSpace="pre-wrap";
    message.style.overflowWrap="anywhere";
    card.append(message,node("div","draft-note",preview.send_note||"Review the recipient and message before sending."));
    const actions=node("div","actions");
    const confirm=node("button","approve","Approve & send email");
    confirm.type="button";confirm.disabled=!preview.can_send;
    confirm.addEventListener("click",async()=>{
      if(state.busy||!preview.can_send)return;
      state.busy=true;confirm.disabled=true;confirm.textContent="Sending…";
      $("runBtn").disabled=true;$("micBtn").disabled=true;
      showAgentOutput("Submitting your approved reminder to the email provider…","Sending email");
      setAgentTrace([["Customer identified"],["Balance verified"],["Email approved"],["Submitting to provider","current"]]);
      try{
        const result=await request("/kirana-email-send",{method:"POST",body:{command_id:preview.command_id,conversation_id:conversationId}});
        area.replaceChildren();
        showAgentOutput(result.message,"Email sent");
        setAgentTrace([["Email provider accepted"],["Reminder recorded"],["Check inbox for delivery","waiting"]]);
        toast("Email submitted. Check the recipient inbox.");
        await refreshWorkspaceData();
      }catch(error){toast(error.message);showAgentOutput(error.message,"Needs attention");}
      finally{
        state.busy=false;$("runBtn").disabled=false;$("micBtn").disabled=!state.voiceSupported;
        confirm.textContent="Approve & send email";confirm.disabled=!preview.can_send;
        await restoreConversation();
      }
    });
    const cancel=node("button","cancel-draft","Cancel");
    cancel.type="button";
    cancel.addEventListener("click",async()=>{
      if(state.busy)return;
      state.busy=true;
      try{
        const data=await request("/kirana-agent",{method:"POST",body:{action:"cancel",conversation_id:conversationId,command_id:preview.command_id}});
        area.replaceChildren();showAgentOutput(data.answer,"Reminder cancelled");
      }catch(error){toast(error.message);}
      finally{state.busy=false;await restoreConversation();}
    });
    actions.append(confirm,cancel);card.append(actions);area.append(card);scrollChat();
  }
  function renderKiranaPreview(preview) {
    if(preview?.kind==="email_reminder"){renderEmailPreview(preview);return;}
    const area = $("draftArea");
    area.replaceChildren();
    if (!preview || !preview.command_id) return;
    area.dataset.commandId=preview.command_id;
    selectContextCustomer(preview.customer);
    const card = node("div", "draft-card");
    const meta = node("div", "draft-meta", "CREDIT SALE · " + preview.customer.name);
    card.append(meta);
    const heading = node("div", "draft-subject", "Items to add to khata");
    card.append(heading);
    const list = node("div", "draftbody");
    (preview.items || []).forEach((item) => {
      const row = node("div", "trace-line");
      row.append(
        node("strong", "", item.quantity + " " + item.unit + " " + item.name),
        node("small", "", "₹" + Number(item.unitPrice).toFixed(2) + " / " + item.unit + " · ₹" + Number(item.lineTotal).toFixed(2))
      );
      list.append(row);
    });
    card.append(list);
    const total = node("div", "draft-subject", "Sale total: ₹" + Number(preview.total).toFixed(2));
    const balance = node("div", "draft-note", "Previous balance: ₹" + Number(preview.previous_balance).toFixed(2) + " · New balance after confirmation: ₹" + Number(preview.new_balance).toFixed(2));
    const note = node("div", "draft-note", "Nothing has been saved yet. Confirm only if the customer, quantities and prices are correct.");
    card.append(total, balance, note);
    const actions = node("div", "actions");
    const confirm = node("button", "approve", "Confirm & add to khata");
    confirm.type = "button";
    confirm.addEventListener("click", async () => {
      if (state.busy) return;
      state.busy = true;
      confirm.disabled = true;
      confirm.textContent = "Saving…";
      try {
        const saved = await request("/kirana-approve", { method: "POST", body: { command_id: preview.command_id, conversation_id: conversationId } });
        area.replaceChildren();
        showAgentOutput("Recorded " + saved.invoice_number + " for " + saved.customer_name + ". Sale: ₹" + Number(saved.total).toFixed(2) + ". New outstanding balance: ₹" + Number(saved.new_balance).toFixed(2) + ".", "Sale recorded");
        $("agentTrace").replaceChildren(node("span", "", "Invoice saved · Ledger updated · Activity recorded"));
        $("commandInput").value = "";
        await refreshWorkspaceData();
        toast("Credit sale added to the customer's khata.");
      } catch (error) {
        confirm.disabled = false;
        confirm.textContent = "Confirm & add to khata";
        toast(error.message);
      } finally { state.busy = false; await restoreConversation(); }
    });
    const cancel = node("button", "cancel-draft", "Cancel");
    cancel.type = "button";
    cancel.addEventListener("click", async () => {
      if(state.busy) return;
      state.busy=true;
      try {
        await request("/kirana-agent",{method:"POST",body:{action:"cancel",conversation_id:conversationId,command_id:preview.command_id}});
        area.replaceChildren();
        showAgentOutput("Sale cancelled. No invoice was created.","Sale cancelled");
      } catch(error) { toast(error.message); }
      finally { state.busy=false; await restoreConversation(); }
    });
    actions.append(confirm, cancel);
    card.append(actions);
    area.append(card);
    scrollChat();
  }

  function showAgentOutput(answer, status) {
    $("agentOutput").classList.add("show");
    const answerEl=$("agentAnswer");
    answerEl.textContent=answer||"";
    answerEl.hidden=!answer || chatTurns[chatTurns.length-1]?.answer===answer;
    $("homeChatEmpty").hidden=true;
    $("agentStatus").textContent=status||"Working";
    scrollChat();
  }

  async function runCommand(value, audio) {
    const command = audio ? "" : (value || $("commandInput").value).trim();
    if ((!command && !audio) || state.busy || state.voiceCapture) {
      if (!command && !audio) toast("Speak or type a command to get started.");
      return;
    }
    state.busy = true;
    state.currentDraft = null;
    $("runBtn").disabled = true;
    $("micBtn").disabled = true;
    setAgentTrace([["Understanding your request","current"]]);
    showAgentOutput(audio ? "Transcribing and understanding your voice…" : "Understanding your conversation…", "Working");
    try {
      const data = await request("/kirana-agent", { method: "POST", body: { ...(audio?{audio_b64:audio}:{transcript:command}), conversation_id: conversationId } });
      chatTurns.push({transcript:data.transcript || command,answer:data.answer});
      if(audio) $("voiceStatus").textContent="Command processed.";
      renderChatHistory();
      showAgentOutput(data.answer, data.status === "draft_ready" ? (data.preview?.kind==="email_reminder"?"Review payment reminder":"Review credit sale") : data.status === "needs_clarification" ? "Clarification needed" : "Answered");
      if(data.customer)selectContextCustomer(data.customer);
      $("draftArea").replaceChildren();
      if (data.preview) renderKiranaPreview(data.preview);
      if(data.status==="draft_ready" && data.preview){
        setAgentTrace(data.preview.kind==="email_reminder"?[["Customer identified"],["Outstanding balance verified"],["Email prepared"],["Awaiting approval","waiting"]]:[["Customer identified"],["Catalogue prices checked"],["Sale prepared"],["Awaiting confirmation","waiting"]]);
      }else if(typeof data.balance==="number"){
        setAgentTrace([["Customer identified"],["Ledger verified"],...(data.preview?[[data.preview.kind==="email_reminder"?"Email awaiting approval":"Sale awaiting confirmation","waiting"]]:[])]);
      }else if(data.status==="needs_clarification"){
        setAgentTrace([["Waiting for clarification","waiting"]]);
      }else{
        setAgentTrace([["Request answered"]]);
      }
      scrollChat();
      if(!audio) $("commandInput").value = "";
    } catch (error) {
      $("agentStatus").textContent = "Needs attention";
      $("agentAnswer").textContent = error.message;
      $("agentAnswer").hidden=false;
      if(audio) $("voiceStatus").textContent=error.message;
      setAgentTrace([["Request could not be completed","error"]]);
      scrollChat();
      toast(error.message);
    } finally {
      state.busy = false;
      $("runBtn").disabled = false;
      $("micBtn").disabled = !state.voiceSupported;
      if(audio) $("voiceTitle").textContent="Click to speak";
    }
  }

  async function refreshWorkspaceData() {
    const data = await request("/workspace");
    state.customers = data.customers || [];
    state.invoices = data.invoices || [];
    state.payments = data.payments || [];
    state.reminders = data.reminders || [];
    state.activity = data.activity || [];
    state.settings = data.settings || {};
    renderAll();
    return data;
  }

  async function loadWorkspace() {
    try {
      await refreshWorkspaceData();
      initVoice();
    } catch (error) {
      $("followupList").replaceChildren(node("div", "empty", error.message));
      toast(error.message);
    }
  }

  // Capture the original audio, without forcing the browser to recognize one language.
  // Only the explicit recording is sent; local audio is discarded when capture ends.
  function initVoice() {
    state.voiceSupported=Boolean(navigator.mediaDevices?.getUserMedia && (window.AudioContext||window.webkitAudioContext));
    $("micBtn").disabled=!state.voiceSupported;
    if(!state.voiceSupported){
      $("voiceTitle").textContent="Microphone unavailable";
      $("voiceStatus").textContent="Use Wispr Flow or type a command below.";
    }else{
      $("voiceTitle").textContent="Click to speak";
      $("voiceStatus").textContent="Hindi, English or Hinglish · auto-send after a pause";
    }
  }
  function encodeVoiceWav(chunks, inputRate){
    const length=chunks.reduce((n,c)=>n+c.length,0);
    const input=new Float32Array(length);
    let offset=0;for(const c of chunks){input.set(c,offset);offset+=c.length;}
    const rate=16000,ratio=inputRate/rate,count=Math.floor(length/ratio);
    const bytes=new Uint8Array(44+count*2),view=new DataView(bytes.buffer);
    const label=(o,s)=>{for(let i=0;i<s.length;i++)bytes[o+i]=s.charCodeAt(i);};
    label(0,"RIFF");view.setUint32(4,bytes.length-8,true);label(8,"WAVE");label(12,"fmt ");
    view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
    view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
    label(36,"data");view.setUint32(40,count*2,true);
    for(let i=0;i<count;i++){
      const a=Math.floor(i*ratio),b=Math.min(length,Math.max(a+1,Math.floor((i+1)*ratio)));
      let v=0;for(let j=a;j<b;j++)v+=input[j];v=Math.max(-1,Math.min(1,v/(b-a)));
      view.setInt16(44+i*2,v<0?v*32768:v*32767,true);
    }
    let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(binary);
  }
  function releaseVoice(capture){
    if(capture.timer)clearTimeout(capture.timer);
    if(capture.processor){capture.processor.onaudioprocess=null;try{capture.processor.disconnect()}catch(_){}}
    try{capture.source?.disconnect()}catch(_){}
    try{capture.mute?.disconnect()}catch(_){}
    capture.stream?.getTracks().forEach(t=>t.stop());
    if(capture.context && capture.context.state!=="closed")capture.context.close().catch(()=>{});
    if(state.voiceCapture===capture)state.voiceCapture=null;
    $("micBtn").classList.remove("listening");
    $("micBtn").setAttribute("aria-label","Start voice command");
    $("runBtn").disabled=state.busy;
  }
  async function finishVoice(send=true){
    const c=state.voiceCapture;
    if(!c||c.finishing)return;
    c.finishing=true;
    releaseVoice(c);
    if(!send || !c.speech || c.voicedMs<180 || c.conversation!==conversationId){
      $("voiceTitle").textContent="Click to speak";
      $("voiceStatus").textContent=send?"No clear speech detected. Please try again.":"Recording cancelled.";
      return;
    }
    const audio=encodeVoiceWav(c.chunks,c.rate);
    c.chunks=[];
    $("voiceTitle").textContent="Processing…";
    $("voiceStatus").textContent="Detecting language and processing your command.";
    await runCommand("",audio);
  }
  async function startVoice(){
    if(state.busy||state.voiceCapture)return;
    if(!state.voiceSupported){toast("Microphone unavailable. Use Wispr Flow or type below.");return;}
    const Context=window.AudioContext||window.webkitAudioContext;
    const c={context:null,stream:null,source:null,processor:null,mute:null,chunks:[],speech:false,voicedMs:0,silentMs:0,elapsedMs:0,finishing:false,conversation:conversationId};
    state.voiceCapture=c;
    $("micBtn").classList.add("listening");$("micBtn").setAttribute("aria-label","Stop and submit voice command");
    $("voiceTitle").textContent="Opening microphone…";$("voiceStatus").textContent="Allow microphone access to continue.";
    $("runBtn").disabled=true;
    try{
      c.context=new Context();
      await c.context.resume();
      c.stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      if(c.finishing||state.voiceCapture!==c){c.stream.getTracks().forEach(t=>t.stop());return;}
      c.rate=c.context.sampleRate;
      c.source=c.context.createMediaStreamSource(c.stream);
      c.processor=c.context.createScriptProcessor(2048,1,1);
      c.mute=c.context.createGain();c.mute.gain.value=0;
      c.source.connect(c.processor);c.processor.connect(c.mute);c.mute.connect(c.context.destination);
      $("voiceTitle").textContent="Listening…";
      $("voiceStatus").textContent="Speak naturally. Pause for 2 seconds to send, or tap to finish.";
      c.processor.onaudioprocess=(e)=>{
        if(c.finishing)return;
        const frame=e.inputBuffer.getChannelData(0);
        const duration=frame.length/c.rate*1000;
        c.chunks.push(new Float32Array(frame));
        c.elapsedMs+=duration;
        let energy=0;for(let i=0;i<frame.length;i++)energy+=frame[i]*frame[i];
        const rms=Math.sqrt(energy/frame.length);
        if(rms>=0.014){
          c.voicedMs+=duration;
          if(c.voicedMs>=180)c.speech=true;
          c.silentMs=0;
        }else if(c.speech)c.silentMs+=duration;
        if((c.speech&&c.silentMs>=2000)||(!c.speech&&c.elapsedMs>=12000)||c.elapsedMs>=59000)void finishVoice(true);
      };
      c.timer=setTimeout(()=>void finishVoice(true),60000);
      c.stream.getAudioTracks().forEach(t=>t.addEventListener("ended",()=>{if(!c.finishing&&state.voiceCapture===c)void finishVoice(false);},{once:true}));
    }catch(error){
      if(c.finishing)return;
      c.finishing=true;releaseVoice(c);
      $("voiceTitle").textContent="Click to speak";
      $("voiceStatus").textContent=error.name==="NotAllowedError"?"Microphone permission denied. Allow access or use Wispr Flow.":"Could not open microphone. Use Wispr Flow or type below.";
    }
  }

  async function saveSettings(event) {
    event.preventDefault();
    const settings = {
      workspaceName: $("setWorkspace").value.trim(),
      senderName: $("setSender").value.trim(),
      senderEmail: $("setSenderEmail").value.trim(),
      defaultChannel: document.querySelector("#defaultChannelControl .selected")?.dataset.value || "whatsapp",
      tone: document.querySelector("#toneControl .selected")?.dataset.value || "concise",
      voiceLanguage: $("setLanguage").value,
      defaultSendTime: $("setSendTime").value || "09:00",
      timezone: $("setTimezone").value,
      requireApproval: $("setRequireApproval").checked,
      skipWeekends: $("setSkipWeekends").checked
    };
    $("saveSettingsBtn").disabled = true;
    $("settingsNotice").textContent = "Saving…";
    try {
      const data = await workspaceAction("save_settings", { settings: settings });
      state.settings = data.settings;
      state.activity.unshift(data.activity);
      renderProfile();
      $("settingsNotice").textContent = "Settings saved";
      toast("Workspace settings saved.");
      renderHome();
    } catch (error) {
      $("settingsNotice").textContent = error.message;
      toast(error.message);
    } finally {
      $("saveSettingsBtn").disabled = false;
    }
  }

  function closeMobileNavigation(){
    $("workspaceSidebar").classList.remove("nav-open");
    $("mobileNavBtn").setAttribute("aria-expanded","false");
    $("mobileNavBtn").setAttribute("aria-label","Open navigation");
  }
  $("mobileNavBtn").addEventListener("click",()=>{
    const open=$("workspaceSidebar").classList.toggle("nav-open");
    $("mobileNavBtn").setAttribute("aria-expanded",String(open));
    $("mobileNavBtn").setAttribute("aria-label",open?"Close navigation":"Open navigation");
  });
  document.addEventListener("click",e=>{
    if(!$("workspaceSidebar").contains(e.target))closeMobileNavigation();
  });
  document.addEventListener("keydown",e=>{
    if(e.key==="Escape"){
      if($("workspaceSidebar").classList.contains("nav-open")){$("mobileNavBtn").focus();closeMobileNavigation();}
      if($("compactContextToggle").getAttribute("aria-expanded")==="true"){
        $("compactContextToggle").setAttribute("aria-expanded","false");$("homeContextDetails").classList.remove("is-expanded");$("compactContextToggle").focus();
      }
    }
  });
  $("compactContextToggle").addEventListener("click",()=>{
    const open=$("compactContextToggle").getAttribute("aria-expanded")!=="true";
    $("compactContextToggle").setAttribute("aria-expanded",String(open));
    $("homeContextDetails").classList.toggle("is-expanded",open);
  });
  const syncCompactStatus=()=>{$("compactContextStatus").textContent=$("agentStatus").textContent;};
  new MutationObserver(syncCompactStatus).observe($("agentStatus"),{childList:true,characterData:true,subtree:true});
  syncCompactStatus();
  const compactBreakpoint=window.matchMedia("(max-width: 1050px)");
  compactBreakpoint.addEventListener("change",()=>{
    $("compactContextToggle").setAttribute("aria-expanded","false");
    $("homeContextDetails").classList.remove("is-expanded");
    closeMobileNavigation();
    if(chatTurns.length)scrollChat();
  });
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => setActiveView(button.dataset.view));
  });
  document.querySelectorAll("[data-close-modal]").forEach((button) => {
    button.addEventListener("click", () => closeModal(button.dataset.closeModal));
  });
  document.querySelectorAll(".modal-layer").forEach((modal) => {
    modal.addEventListener("click", (event) => { if (event.target === modal) closeModal(modal.id); });
  });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeAllModals(); });

  $("customerSearch").addEventListener("input", renderCustomers);
  $("reminderSearch").addEventListener("input", renderReminders);
  $("activitySearch").addEventListener("input", renderActivity);
  $("customerFilters").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-filter]");
    if (!button) return;
    state.customerFilter = button.dataset.filter;
    setFilterButtons("customerFilters", state.customerFilter);
    renderCustomers();
  });
  $("reminderFilters").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-filter]");
    if (!button) return;
    state.reminderFilter = button.dataset.filter;
    setFilterButtons("reminderFilters", state.reminderFilter);
    renderReminders();
  });
  $("activityFilters").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-filter]");
    if (!button) return;
    state.activityFilter = button.dataset.filter;
    setFilterButtons("activityFilters", state.activityFilter);
    renderActivity();
  });

  $("addCustomerBtn").addEventListener("click", () => openCustomerModal(null));
  $("newReminderBtn").addEventListener("click", () => openReminderModal(null));
  $("customerForm").addEventListener("submit", submitCustomer);
  $("invoiceForm").addEventListener("submit", submitInvoice);
  $("paymentForm").addEventListener("submit", submitPayment);
  $("promiseForm").addEventListener("submit", submitPromise);
  $("reminderForm").addEventListener("submit", submitReminder);
  $("settingsForm").addEventListener("submit", saveSettings);
  $("reminderCustomer").addEventListener("change", (event) => applyReminderCustomer(event.target.value));
  $("reminderChannel").addEventListener("change", updateRecipientLabel);
  $("defaultChannelControl").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-value]");
    if (!button) return;
    document.querySelectorAll("#defaultChannelControl button").forEach((b) => b.classList.toggle("selected", b === button));
  });
  $("toneControl").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-value]");
    if (!button) return;
    document.querySelectorAll("#toneControl button").forEach((b) => b.classList.toggle("selected", b === button));
  });
  $("newChatBtn").addEventListener("click", async () => {
    if(state.busy || state.voiceCapture) return;
    if($("draftArea").children.length && !window.confirm("Start a new conversation? Your pending draft will be cancelled.")) return;
    const draft = $("draftArea").dataset.commandId;
    if(draft && $("draftArea").children.length){
      state.busy=true;
      try { await request("/kirana-agent",{method:"POST",body:{action:"cancel",conversation_id:conversationId,command_id:draft}}); }
      catch(error){toast(error.message);return;}
      finally {state.busy=false;}
    }
    conversationId=crypto.randomUUID();
    try { sessionStorage.setItem(CHAT_KEY,conversationId); } catch (_) {}
    chatTurns=[]; contextCustomerId=""; renderHomeContext(); renderChatHistory(); $("draftArea").replaceChildren();
    $("agentOutput").classList.remove("show");
    $("agentAnswer").hidden=true;
    $("agentStatus").textContent="Ready";
    setAgentTrace([["Waiting for your request","waiting"]]);
    $("commandInput").value=""; $("commandInput").focus();
  });
  restoreConversation();
  $("runBtn").addEventListener("click", () => runCommand());
  $("commandInput").addEventListener("keydown", (event) => { if (event.key === "Enter") runCommand(); });
  $("suggestions").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-command]");
    if (button) runCommand(button.dataset.command);
  });
  $("micBtn").addEventListener("click", () => {
    if(state.busy)return;
    if(state.voiceCapture)void finishVoice(true);
    else void startVoice();
  });
  window.addEventListener("pagehide",()=>{if(state.voiceCapture)void finishVoice(false);});

  document.body.classList.add("home-active");
  window.setInterval(() => {
    if (!document.body.classList.contains("home-active")) return;
    const paused = shouldPauseGreetingRotation();
    if (!paused) state.greetingIndex += 1;
    renderHomeHeader(!paused);
  }, 9000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && document.body.classList.contains("home-active")) {
      renderHomeHeader(!shouldPauseGreetingRotation());
    }
  });

  $("businessPicker").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-business]");
    if (!button) return;
    openBusinessWorkspace(button.dataset.business);
  });
  $("changeBusinessBtn").addEventListener("click", (event) => {
    event.preventDefault();
    showBusinessPicker();
  });
  document.querySelectorAll(".business-option.is-soon").forEach((button) => {
    button.addEventListener("click", () => {
      const label = button.querySelector(".business-copy strong")?.textContent || "This business";
      window.alert(label + " is coming soon. The Kirana shop is the only working demo workspace at this stage.");
    });
  });

  loadWorkspace();
  let selectedBusiness = "";
  try { selectedBusiness = localStorage.getItem(BUSINESS_KEY) || ""; } catch (_) {}
  if (selectedBusiness === "kirana") openBusinessWorkspace("kirana");
})();