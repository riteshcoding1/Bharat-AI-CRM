import { db } from "hatchable";

export const access = "public";
export const methods = ["GET", "POST"];

const customerSelect = `SELECT id, id AS "customerId", customer_type AS type, name, name AS "fullName", company, email, phone,
  preferred_channel AS "preferredChannel", status,
  last_contacted_at AS "lastContactedAt", notes,
  created_at AS "createdAt", updated_at AS "updatedAt"
  FROM workspace_customers`;

const invoiceSelect = `SELECT id, id AS "invoiceId", invoice_number AS "invoiceNumber",
  customer_id AS "customerId", invoice_date AS "invoiceDate",
  due_date AS "dueDate", items, payment_promises AS "paymentPromises",
  notes, created_at AS "createdAt", updated_at AS "updatedAt"
  FROM workspace_invoices`;

const paymentSelect = `SELECT id AS "paymentId", invoice_id AS "invoiceId",
  amount, payment_date AS "paymentDate", method, reference, notes,
  created_at AS "createdAt"
  FROM workspace_payments`;

const reminderSelect = `SELECT id, id AS "reminderId", customer_id AS "customerId",
  invoice_id AS "invoiceId", customer_name AS "customerName",
  recipient_contact AS "recipientContact", channel, subject, message,
  language, scheduled_for AS "scheduledFor", scheduled_label AS "scheduledLabel",
  status, source_command AS "sourceCommand", approved_at AS "approvedAt",
  handoff_opened_at AS "handoffOpenedAt", sent_at AS "sentAt",
  created_at AS "createdAt", updated_at AS "updatedAt"
  FROM workspace_reminders`;

const activitySelect = `SELECT id, id AS "activityId", category, title, detail, actor, customer_id AS "customerId",
  invoice_id AS "invoiceId", reminder_id AS "reminderId", timestamp
  FROM workspace_activity`;

const settingsSelect = `SELECT workspace_name AS "workspaceName",
  sender_name AS "senderName", sender_email AS "senderEmail",
  default_channel AS "defaultChannel", tone, default_send_time AS "defaultSendTime",
  timezone, require_approval AS "requireApproval", skip_weekends AS "skipWeekends",
  voice_language AS "voiceLanguage"
  FROM workspace_settings WHERE id = 'default'`;

function validChannel(value) {
  return ["whatsapp", "email", "sms"].includes(value);
}

function validReminderStatus(value) {
  return ["draft", "scheduled", "approved", "handoff_opened", "sent", "cancelled"].includes(value);
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || ""));
}

function validDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(value + "T00:00:00Z").getTime());
}

function validIso(value) {
  return typeof value === "string" && !Number.isNaN(new Date(value).getTime());
}

function parseArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : []; } catch (_) { return []; }
  }
  return [];
}

function lineTotal(item) {
  const quantity = Number(item.quantity || 0);
  const unitPrice = Number(item.unitPrice || 0);
  return Math.round(quantity * unitPrice * 100) / 100;
}

function invoiceAmounts(invoice, payments) {
  const items = parseArray(invoice.items);
  const totalAmount = Math.round(items.reduce((sum, item) => sum + lineTotal(item), 0) * 100) / 100;
  const paidAmount = Math.round(payments
    .filter((payment) => payment.invoiceId === invoice.id)
    .reduce((sum, payment) => sum + Number(payment.amount || 0), 0) * 100) / 100;
  const outstanding = Math.max(0, Math.round((totalAmount - paidAmount) * 100) / 100);
  const today = new Date().toISOString().slice(0, 10);
  const status = outstanding <= 0 ? "paid" : invoice.dueDate < today ? "overdue" : paidAmount > 0 ? "partially_paid" : "unpaid";
  return { totalAmount, paidAmount, outstanding, status };
}

async function recordActivity(category, title, detail, actor, refs = {}) {
  const result = await db.query(
    `INSERT INTO workspace_activity
      (id, category, title, detail, actor, customer_id, invoice_id, reminder_id, timestamp)
     VALUES (gen_random_uuid()::text, $1, $2, $3, $4, $5, $6, $7, NOW())
     RETURNING id, id AS "activityId", category, title, detail, actor, customer_id AS "customerId",
       invoice_id AS "invoiceId", reminder_id AS "reminderId", timestamp`,
    [category, title, detail || "", actor || "Owner", refs.customerId || null, refs.invoiceId || null, refs.reminderId || null]
  );
  return result.rows[0];
}

async function loadWorkspace() {
  const [customersResult, invoicesResult, paymentsResult, remindersResult, activityResult, settingsResult] = await Promise.all([
    db.query(customerSelect + " ORDER BY name ASC"),
    db.query(invoiceSelect + " ORDER BY due_date ASC, created_at DESC"),
    db.query(paymentSelect + " ORDER BY payment_date DESC, created_at DESC"),
    db.query(reminderSelect + " ORDER BY created_at DESC"),
    db.query(activitySelect + " ORDER BY timestamp DESC LIMIT 120"),
    db.query(settingsSelect)
  ]);
  const payments = paymentsResult.rows.map((payment) => ({ ...payment, amount: Number(payment.amount || 0) }));
  const invoices = invoicesResult.rows.map((invoice) => {
    const normalized = { ...invoice, items: parseArray(invoice.items), paymentPromises: parseArray(invoice.paymentPromises) };
    return { ...normalized, ...invoiceAmounts(normalized, payments) };
  });
  const customers = customersResult.rows.map((customer) => {
    const customerInvoices = invoices.filter((invoice) => invoice.customerId === customer.id);
    const openInvoices = customerInvoices.filter((invoice) => invoice.outstanding > 0);
    return {
      ...customer,
      company: customer.company || "",
      openBalance: Math.round(openInvoices.reduce((sum, invoice) => sum + invoice.outstanding, 0) * 100) / 100,
      openInvoice: openInvoices[0]?.invoiceNumber || null
    };
  });
  return {
    customers,
    invoices,
    payments,
    reminders: remindersResult.rows,
    activity: activityResult.rows,
    settings: settingsResult.rows[0] || {}
  };
}

async function createCustomer(input) {
  const name = String(input.fullName || input.name || "").trim();
  const type = input.type === "company" ? "company" : "individual";
  const company = String(input.company || "").trim();
  const email = String(input.email || "").trim();
  const phone = String(input.phone || "").trim();
  const channel = validChannel(input.preferredChannel) ? input.preferredChannel : "whatsapp";
  const status = input.status === "inactive" ? "inactive" : "active";
  if (!name || !validEmail(email) || !phone) {
    return { error: "Enter the customer's full name, valid email address, and phone number.", status: 400 };
  }
  const result = await db.query(
    `INSERT INTO workspace_customers
      (id, customer_type, name, company, email, phone, preferred_channel, status,
       open_invoice, open_balance, notes, created_at, updated_at)
     VALUES (gen_random_uuid()::text, $1, $2, $3, $4, $5, $6, $7, NULL, 0, $8, NOW(), NOW())
     RETURNING id, id AS "customerId", customer_type AS type, name, name AS "fullName", company, email, phone,
       preferred_channel AS "preferredChannel", status, NULL::text AS "openInvoice",
       0::numeric AS "openBalance", last_contacted_at AS "lastContactedAt",
       notes, created_at AS "createdAt", updated_at AS "updatedAt"`,
    [type, name, company, email, phone, channel, status, String(input.notes || "").trim()]
  );
  const customer = { ...result.rows[0], openBalance: 0 };
  const activity = await recordActivity("customer", "Added customer " + name, (company ? company + " · " : "") + email, "Owner", { customerId: customer.id });
  return { customer, activity };
}

async function updateCustomer(input) {
  const id = String(input.id || "");
  const found = await db.query(customerSelect + " WHERE id = $1", [id]);
  if (!found.rows.length) return { error: "Customer not found.", status: 404 };
  const old = found.rows[0];
  const merged = { ...old, ...input };
  const name = String(merged.fullName || merged.name || "").trim();
  const type = merged.type === "company" ? "company" : "individual";
  const company = String(merged.company || "").trim();
  const email = String(merged.email || "").trim();
  const phone = String(merged.phone || "").trim();
  const channel = validChannel(merged.preferredChannel) ? merged.preferredChannel : "whatsapp";
  const status = merged.status === "inactive" ? "inactive" : "active";
  if (!name || !validEmail(email) || !phone) {
    return { error: "Enter the customer's full name, valid email address, and phone number.", status: 400 };
  }
  const result = await db.query(
    `UPDATE workspace_customers SET customer_type=$2, name=$3, company=$4, email=$5, phone=$6,
       preferred_channel=$7, status=$8, notes=$9, updated_at=NOW()
     WHERE id=$1
     RETURNING id, id AS "customerId", customer_type AS type, name, name AS "fullName", company, email, phone,
       preferred_channel AS "preferredChannel", status, last_contacted_at AS "lastContactedAt",
       notes, created_at AS "createdAt", updated_at AS "updatedAt"`,
    [id, type, name, company, email, phone, channel, status, String(merged.notes || "").trim()]
  );
  const customer = { ...result.rows[0], openBalance: Number(old.openBalance || 0), openInvoice: old.openInvoice || null };
  const activity = await recordActivity("customer", "Updated customer " + name, (company ? company + " · " : "") + email, "Owner", { customerId: id });
  return { customer, activity };
}

async function deleteCustomer(input) {
  const id = String(input.id || "");
  const found = await db.query("SELECT id, name, company FROM workspace_customers WHERE id=$1", [id]);
  if (!found.rows.length) return { error: "Customer not found.", status: 404 };
  await db.query("DELETE FROM workspace_customers WHERE id=$1", [id]);
  const customer = found.rows[0];
  const activity = await recordActivity("customer", "Removed customer " + customer.name, (customer.company || "Customer") + " removed from directory", "Owner");
  return { deletedId: id, activity };
}

function normalizeItems(input) {
  if (!Array.isArray(input) || !input.length || input.length > 50) return { error: "Add at least one invoice item (maximum 50)." };
  const items = [];
  for (let index = 0; index < input.length; index += 1) {
    const raw = input[index] || {};
    const name = String(raw.name || "").trim();
    const quantity = Number(raw.quantity);
    const unitPrice = Number(raw.unitPrice);
    if (!name || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
      return { error: "Each item needs a name, positive quantity, and non-negative unit price." };
    }
    const total = Math.round(quantity * unitPrice * 100) / 100;
    items.push({
      itemId: String(raw.itemId || ("ITEM-" + (Date.now().toString(36)) + "-" + (index + 1))),
      name, quantity, unitPrice, lineTotal: total
    });
  }
  return { items };
}

function normalizePromise(raw) {
  if (!raw || (!raw.promisedDate && !raw.promisedAmount && !raw.note)) return null;
  const promisedDate = String(raw.promisedDate || "");
  const promisedAmount = Number(raw.promisedAmount);
  if (!validDate(promisedDate) || !Number.isFinite(promisedAmount) || promisedAmount <= 0) {
    return { error: "A payment promise needs a valid date and a positive promised amount." };
  }
  return {
    promiseId: "PROM-" + Date.now().toString(36),
    promisedAmount,
    promisedDate,
    status: "active",
    note: String(raw.note || "").trim(),
    recordedAt: new Date().toISOString()
  };
}

async function createInvoice(input) {
  const customerId = String(input.customerId || "");
  const invoiceNumber = String(input.invoiceNumber || "").trim();
  const invoiceDate = String(input.invoiceDate || "");
  const dueDate = String(input.dueDate || "");
  const itemsResult = normalizeItems(input.items);
  if (!customerId || !invoiceNumber || !validDate(invoiceDate) || !validDate(dueDate)) {
    return { error: "Choose a customer, invoice ID, invoice date, and due date.", status: 400 };
  }
  if (dueDate < invoiceDate) return { error: "The due date cannot be before the invoice date.", status: 400 };
  if (itemsResult.error) return { error: itemsResult.error, status: 400 };
  const customer = await db.query("SELECT id, name FROM workspace_customers WHERE id=$1", [customerId]);
  if (!customer.rows.length) return { error: "Customer not found.", status: 404 };
  const promise = normalizePromise(input.paymentPromise);
  if (promise?.error) return { error: promise.error, status: 400 };
  const invoiceTotal = itemsResult.items.reduce((sum, item) => sum + Number(item.lineTotal || 0), 0);
  if (promise && promise.promisedAmount > invoiceTotal) return { error: "The promised amount cannot exceed the invoice total.", status: 400 };
  const promises = promise ? [promise] : [];
  const result = await db.query(
    `INSERT INTO workspace_invoices
      (id, invoice_number, customer_id, invoice_date, due_date, items, payment_promises, notes, created_at, updated_at)
     VALUES (gen_random_uuid()::text, $1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, NOW(), NOW())
     RETURNING id, id AS "invoiceId", invoice_number AS "invoiceNumber", customer_id AS "customerId",
       invoice_date AS "invoiceDate", due_date AS "dueDate", items, payment_promises AS "paymentPromises",
       notes, created_at AS "createdAt", updated_at AS "updatedAt"`,
    [invoiceNumber, customerId, invoiceDate, dueDate, JSON.stringify(itemsResult.items), JSON.stringify(promises), String(input.notes || "").trim()]
  );
  const invoice = result.rows[0];
  invoice.items = parseArray(invoice.items);
  invoice.paymentPromises = parseArray(invoice.paymentPromises);
  invoice.totalAmount = invoice.items.reduce((sum, item) => sum + Number(item.lineTotal || 0), 0);
  invoice.paidAmount = 0;
  invoice.outstanding = invoice.totalAmount;
  invoice.status = invoice.dueDate < new Date().toISOString().slice(0, 10) ? "overdue" : "unpaid";
  const activity = await recordActivity("invoice", "Added invoice " + invoiceNumber, "Invoice created for " + customer.rows[0].name, "Owner", { customerId, invoiceId: invoice.id });
  return { invoice, activity };
}

async function recordPayment(input) {
  const invoiceId = String(input.invoiceId || "");
  const amount = Number(input.amount);
  const paymentDate = String(input.paymentDate || "");
  const method = ["cash", "upi", "bank_transfer", "card", "cheque", "other"].includes(input.method) ? input.method : "cash";
  if (!invoiceId || !Number.isFinite(amount) || amount <= 0 || !validDate(paymentDate)) {
    return { error: "Enter a valid payment amount and payment date.", status: 400 };
  }
  const invoiceResult = await db.query(invoiceSelect + " WHERE id=$1", [invoiceId]);
  if (!invoiceResult.rows.length) return { error: "Invoice not found.", status: 404 };
  const invoice = invoiceResult.rows[0];
  const paymentsResult = await db.query(paymentSelect + " WHERE invoice_id=$1", [invoiceId]);
  const total = parseArray(invoice.items).reduce((sum, item) => sum + lineTotal(item), 0);
  const paid = paymentsResult.rows.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const outstanding = Math.max(0, Math.round((total - paid) * 100) / 100);
  if (amount > outstanding + 0.001) return { error: "Payment exceeds the outstanding invoice balance of ₹" + outstanding.toLocaleString("en-IN") + ".", status: 400 };
  const paymentResult = await db.query(
    `INSERT INTO workspace_payments
      (id, invoice_id, amount, payment_date, method, reference, notes, created_at)
     VALUES (gen_random_uuid()::text, $1, $2, $3, $4, $5, $6, NOW())
     RETURNING id AS "paymentId", invoice_id AS "invoiceId", amount,
       payment_date AS "paymentDate", method, reference, notes, created_at AS "createdAt"`,
    [invoiceId, amount, paymentDate, method, String(input.reference || "").trim() || null, String(input.notes || "").trim()]
  );
  const payment = { ...paymentResult.rows[0], amount: Number(paymentResult.rows[0].amount) };
  const activity = await recordActivity("payment", "Recorded payment for " + invoice.invoiceNumber, "₹" + amount.toLocaleString("en-IN") + " received via " + method.replace("_", " "), "Owner", { customerId: invoice.customerId, invoiceId });
  return { payment, activity };
}

async function addPaymentPromise(input) {
  const invoiceId = String(input.invoiceId || "");
  const promise = normalizePromise(input.paymentPromise || input);
  if (!invoiceId) return { error: "Invoice ID is required.", status: 400 };
  if (promise?.error) return { error: promise.error, status: 400 };
  if (!promise) return { error: "Enter a promised amount and promised date.", status: 400 };
  const found = await db.query(invoiceSelect + " WHERE id=$1", [invoiceId]);
  if (!found.rows.length) return { error: "Invoice not found.", status: 404 };
  const invoice = found.rows[0];
  const existingPayments = await db.query(paymentSelect + " WHERE invoice_id=$1", [invoiceId]);
  const totalAmount = parseArray(invoice.items).reduce((sum, item) => sum + lineTotal(item), 0);
  const paidAmount = existingPayments.rows.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const outstanding = Math.max(0, Math.round((totalAmount - paidAmount) * 100) / 100);
  if (promise.promisedAmount > outstanding) return { error: "The promised amount cannot exceed the outstanding invoice balance of ₹" + outstanding.toLocaleString("en-IN") + ".", status: 400 };
  const history = parseArray(invoice.paymentPromises).map((entry) => entry.status === "active" ? { ...entry, status: "cancelled" } : entry);
  history.push(promise);
  await db.query(
    "UPDATE workspace_invoices SET payment_promises=$2::jsonb, updated_at=NOW() WHERE id=$1",
    [invoiceId, JSON.stringify(history)]
  );
  const activity = await recordActivity("payment_promise", "Recorded payment promise for " + invoice.invoiceNumber, "₹" + promise.promisedAmount.toLocaleString("en-IN") + " promised by " + promise.promisedDate, "Owner", { customerId: invoice.customerId, invoiceId });
  return { paymentPromise: promise, activity };
}

async function saveReminder(input) {
  const isUpdate = Boolean(input.id);
  const id = isUpdate ? String(input.id) : null;
  let existing = null;
  if (isUpdate) {
    const found = await db.query(reminderSelect + " WHERE id=$1", [id]);
    if (!found.rows.length) return { error: "Reminder not found.", status: 404 };
    existing = found.rows[0];
  }
  const merged = { ...(existing || {}), ...input };
  const customerName = String(merged.customerName || "").trim();
  const recipientContact = String(merged.recipientContact || "").trim();
  const channel = validChannel(merged.channel) ? merged.channel : "whatsapp";
  const subject = String(merged.subject || "Payment reminder").trim();
  const message = String(merged.message || "").trim();
  const scheduledFor = merged.scheduledFor;
  const status = validReminderStatus(merged.status) ? merged.status : "draft";
  const customerId = String(merged.customerId || "").trim() || null;
  const invoiceId = String(merged.invoiceId || "").trim() || null;
  const language = String(merged.language || "en").trim();
  if (!customerName || !recipientContact || !message || !validIso(scheduledFor)) {
    return { error: "Enter a customer, recipient contact, message, and valid schedule time.", status: 400 };
  }
  if (channel === "email" && !validEmail(recipientContact)) {
    return { error: "Enter a valid email address for email reminders.", status: 400 };
  }
  if ((channel === "whatsapp" || channel === "sms") && recipientContact.replace(/\D/g, "").length < 10) {
    return { error: "Enter a valid phone number for WhatsApp or SMS reminders.", status: 400 };
  }
  const scheduledLabel = String(merged.scheduledLabel || new Date(scheduledFor).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }));
  let row;
  if (isUpdate) {
    const result = await db.query(
      `UPDATE workspace_reminders SET customer_id=$2, invoice_id=$3, customer_name=$4,
       recipient_contact=$5, channel=$6, subject=$7, message=$8, language=$9,
       scheduled_for=$10, scheduled_label=$11, status=$12, source_command=$13,
       approved_at=CASE WHEN $12 IN ('approved','handoff_opened') THEN COALESCE(approved_at,NOW()) ELSE approved_at END,
       handoff_opened_at=CASE WHEN $12='handoff_opened' THEN COALESCE(handoff_opened_at,NOW()) ELSE handoff_opened_at END,
       sent_at=CASE WHEN $12='sent' THEN COALESCE(sent_at,NOW()) ELSE sent_at END,
       updated_at=NOW()
       WHERE id=$1
       RETURNING id, id AS "reminderId", customer_id AS "customerId", invoice_id AS "invoiceId",
        customer_name AS "customerName", recipient_contact AS "recipientContact",
        channel, subject, message, language, scheduled_for AS "scheduledFor",
        scheduled_label AS "scheduledLabel", status, source_command AS "sourceCommand",
        approved_at AS "approvedAt", handoff_opened_at AS "handoffOpenedAt",
        sent_at AS "sentAt", created_at AS "createdAt", updated_at AS "updatedAt"`,
      [id, customerId, invoiceId, customerName, recipientContact, channel, subject, message, language,
        scheduledFor, scheduledLabel, status, String(merged.sourceCommand || "").trim() || null]
    );
    row = result.rows[0];
  } else {
    const result = await db.query(
      `INSERT INTO workspace_reminders
       (id, customer_id, invoice_id, customer_name, recipient_contact, channel, subject, message,
        language, scheduled_for, scheduled_label, status, source_command, created_at, updated_at,
        approved_at, handoff_opened_at, sent_at)
       VALUES (gen_random_uuid()::text, $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW(),NOW(),
        CASE WHEN $11='approved' THEN NOW() ELSE NULL END,
        CASE WHEN $11='handoff_opened' THEN NOW() ELSE NULL END,
        CASE WHEN $11='sent' THEN NOW() ELSE NULL END)
       RETURNING id, id AS "reminderId", customer_id AS "customerId", invoice_id AS "invoiceId",
        customer_name AS "customerName", recipient_contact AS "recipientContact",
        channel, subject, message, language, scheduled_for AS "scheduledFor",
        scheduled_label AS "scheduledLabel", status, source_command AS "sourceCommand",
        approved_at AS "approvedAt", handoff_opened_at AS "handoffOpenedAt",
        sent_at AS "sentAt", created_at AS "createdAt", updated_at AS "updatedAt"`,
      [customerId, invoiceId, customerName, recipientContact, channel, subject, message, language,
        scheduledFor, scheduledLabel, status, String(merged.sourceCommand || "").trim() || null]
    );
    row = result.rows[0];
  }
  if (customerId && status === "sent") await db.query("UPDATE workspace_customers SET last_contacted_at=NOW(), updated_at=NOW() WHERE id=$1", [customerId]);
  const title = status === "sent" ? "Owner confirmed reminder sent to " + customerName :
    status === "draft" ? "Saved reminder draft for " + customerName :
    status === "cancelled" ? "Cancelled reminder for " + customerName :
    (isUpdate ? "Updated reminder for " : "Created reminder for ") + customerName;
  const channelLabel = channel === "whatsapp" ? "WhatsApp" : channel.toUpperCase();
  const detail = channelLabel + " · " + subject + " · " + scheduledLabel +
    (status === "sent" ? " · Owner confirmed send; delivery was not independently verified" : "");
  const activity = await recordActivity("reminder", title, detail, "Owner", { customerId, invoiceId, reminderId: row.id });
  return { reminder: row, activity };
}

async function deleteReminder(input) {
  const id = String(input.id || "");
  const found = await db.query("SELECT id, customer_name, subject, customer_id, invoice_id FROM workspace_reminders WHERE id=$1", [id]);
  if (!found.rows.length) return { error: "Reminder not found.", status: 404 };
  await db.query("DELETE FROM workspace_reminders WHERE id=$1", [id]);
  const activity = await recordActivity("reminder", "Deleted reminder for " + found.rows[0].customer_name, found.rows[0].subject, "Owner", { customerId: found.rows[0].customer_id, invoiceId: found.rows[0].invoice_id, reminderId: id });
  return { deletedId: id, activity };
}

async function saveSettings(input) {
  const workspaceName = String(input.workspaceName || "").trim();
  const senderName = String(input.senderName || "").trim();
  const senderEmail = String(input.senderEmail || "").trim();
  const defaultChannel = validChannel(input.defaultChannel) ? input.defaultChannel : "whatsapp";
  const tone = ["concise", "warm", "formal"].includes(input.tone) ? input.tone : "concise";
  const defaultSendTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(input.defaultSendTime || "") ? input.defaultSendTime : "09:00";
  const timezone = String(input.timezone || "Asia/Kolkata");
  const voiceLanguage = String(input.voiceLanguage || "hi-IN");
  if (!workspaceName || !senderName || !validEmail(senderEmail)) {
    return { error: "Enter a workspace name, sender name, and valid reply-to email.", status: 400 };
  }
  const result = await db.query(
    `UPDATE workspace_settings SET workspace_name=$1, sender_name=$2, sender_email=$3,
     default_channel=$4, tone=$5, default_send_time=$6, timezone=$7,
     require_approval=$8, skip_weekends=$9, voice_language=$10, updated_at=NOW()
     WHERE id='default'
     RETURNING workspace_name AS "workspaceName", sender_name AS "senderName",
      sender_email AS "senderEmail", default_channel AS "defaultChannel",
      tone, default_send_time AS "defaultSendTime", timezone,
      require_approval AS "requireApproval", skip_weekends AS "skipWeekends",
      voice_language AS "voiceLanguage"`,
    [workspaceName, senderName, senderEmail, defaultChannel, tone, defaultSendTime,
      timezone, Boolean(input.requireApproval), Boolean(input.skipWeekends), voiceLanguage]
  );
  const settings = result.rows[0];
  const activity = await recordActivity("settings", "Updated workspace settings", "Saved voice and delivery preferences", senderName);
  return { settings, activity };
}

export default async function (req, res) {
  try {
    if (req.method === "GET") return res.json(await loadWorkspace());
    const body = req.body || {};
    let result;
    switch (body.action) {
      case "create_customer": result = await createCustomer(body.customer || {}); break;
      case "update_customer": result = await updateCustomer(body.customer || {}); break;
      case "delete_customer": result = await deleteCustomer(body); break;
      case "create_invoice": result = await createInvoice(body.invoice || {}); break;
      case "record_payment": result = await recordPayment(body.payment || {}); break;
      case "add_payment_promise": result = await addPaymentPromise(body.paymentPromise || {}); break;
      case "save_reminder":
      case "create_reminder": result = await saveReminder(body.reminder || {}); break;
      case "update_reminder": result = await saveReminder(body.reminder || {}); break;
      case "delete_reminder": result = await deleteReminder(body); break;
      case "save_settings": result = await saveSettings(body.settings || {}); break;
      default: return res.status(400).json({ error: "Unknown workspace action." });
    }
    if (result.error) return res.status(result.status || 400).json({ error: result.error });
    return res.json(result);
  } catch (error) {
    console.error("workspace_error", (error?.message || "unknown").slice(0, 180));
    if (error?.code === "23505") return res.status(409).json({ error: "That invoice ID already exists. Use a unique invoice ID." });
    return res.status(500).json({ error: "Could not update the workspace. Please retry." });
  }
}