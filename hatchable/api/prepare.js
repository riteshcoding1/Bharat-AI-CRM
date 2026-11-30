import { db } from "hatchable";

export const access = "public";
export const methods = ["POST"];

function clean(value) {
  return String(value || "").trim();
}

function money(value) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value || 0));
}

function parseArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : []; } catch (_) { return []; }
  }
  return [];
}

function makeMessage(customer, invoice, command, channel, tone, senderName) {
  const first = customer.name.split(/\s+/)[0] || "there";
  const greeting = tone === "formal" ? "Dear " + first + "," : "Hi " + first + ",";
  const invoiceLabel = invoice.invoiceNumber;
  const amount = money(invoice.outstanding);
  const dueDate = new Date(invoice.dueDate + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const paymentLine = "This is a gentle reminder that " + amount + " is pending against invoice " + invoiceLabel + ", due on " + dueDate + ".";
  const requestLine = tone === "formal"
    ? "Please let us know the expected payment date."
    : tone === "warm"
      ? "When convenient, could you share when we may expect the payment?"
      : "Please let us know when we can expect the payment.";
  const signoff = tone === "formal" ? "Kind regards,\n" + senderName : "Thank you,\n" + senderName;
  const message = greeting + "\n\n" + paymentLine + "\n" + requestLine + "\n\n" + signoff;
  return {
    subject: "Payment reminder · " + invoiceLabel,
    message: channel === "sms" ? greeting + " " + paymentLine + " " + requestLine + " — " + senderName : message
  };
}

export default async function (req, res) {
  const command = clean(req.body?.command);
  if (!command || command.length > 1200) {
    return res.status(400).json({ error: "Enter a voice or text command (maximum 1,200 characters)." });
  }

  try {
    const [customersResult, invoicesResult, paymentsResult, remindersResult, settingsResult] = await Promise.all([
      db.query(`SELECT id, name, company, email, phone, preferred_channel AS "preferredChannel"
        FROM workspace_customers WHERE status='active' ORDER BY name ASC`),
      db.query(`SELECT i.id, i.invoice_number AS "invoiceNumber", i.customer_id AS "customerId",
        i.invoice_date AS "invoiceDate", i.due_date AS "dueDate", i.items, i.payment_promises AS "paymentPromises",
        c.name AS "customerName"
        FROM workspace_invoices i JOIN workspace_customers c ON c.id=i.customer_id
        WHERE c.status='active' ORDER BY i.due_date ASC`),
      db.query("SELECT invoice_id AS \"invoiceId\", SUM(amount)::numeric AS paid_amount FROM workspace_payments GROUP BY invoice_id"),
      db.query("SELECT id, invoice_id AS \"invoiceId\", status, created_at AS \"createdAt\" FROM workspace_reminders WHERE created_at > NOW() - INTERVAL '3 days'"),
      db.query(`SELECT sender_name AS "senderName", default_channel AS "defaultChannel",
        tone, default_send_time AS "defaultSendTime", require_approval AS "requireApproval",
        skip_weekends AS "skipWeekends", voice_language AS "voiceLanguage"
        FROM workspace_settings WHERE id='default'`)
    ]);

    const customers = customersResult.rows;
    const lower = command.toLowerCase();
    const matched = customers.find((customer) => {
      const fullName = clean(customer.name).toLowerCase();
      const company = clean(customer.company).toLowerCase();
      const first = fullName.split(/\s+/)[0] || "";
      return (fullName && lower.includes(fullName)) ||
        (company && lower.includes(company)) ||
        (first.length > 2 && lower.includes(first));
    });
    if (!matched) {
      return res.status(404).json({ error: "I couldn’t match that name to an active customer. Add the customer first, or check the name and try again." });
    }

    const paymentsByInvoice = new Map(paymentsResult.rows.map((row) => [row.invoiceId, Number(row.paid_amount || 0)]));
    const customerInvoices = invoicesResult.rows.map((raw) => {
      const items = parseArray(raw.items);
      const totalAmount = items.reduce((sum, item) => {
        const lineTotal = Number(item.lineTotal ?? (Number(item.quantity || 0) * Number(item.unitPrice || 0)));
        return sum + (Number.isFinite(lineTotal) ? lineTotal : 0);
      }, 0);
      const paidAmount = paymentsByInvoice.get(raw.id) || 0;
      const outstanding = Math.max(0, Math.round((totalAmount - paidAmount) * 100) / 100);
      return { ...raw, items, paymentPromises: parseArray(raw.paymentPromises), totalAmount, paidAmount, outstanding };
    }).filter((invoice) => invoice.customerId === matched.id && invoice.outstanding > 0);

    if (!customerInvoices.length) {
      return res.status(404).json({ error: matched.name + " has no outstanding invoices in the ledger. Add an invoice or record the latest payment first." });
    }

    const explicitInvoice = customerInvoices.find((invoice) => lower.includes(invoice.invoiceNumber.toLowerCase()));
    const invoice = explicitInvoice || customerInvoices[0];

    const activePromise = invoice.paymentPromises
      .filter((promise) => promise.status === "active" && promise.promisedDate >= new Date().toISOString().slice(0, 10))
      .sort((a, b) => String(b.recordedAt || "").localeCompare(String(a.recordedAt || "")))[0];
    if (activePromise) {
      return res.status(409).json({
        error: matched.name + " has an active payment promise of " + money(activePromise.promisedAmount) +
          " by " + activePromise.promisedDate + ". Hold the reminder until that date, unless the owner explicitly decides otherwise."
      });
    }

    const recentReminder = remindersResult.rows.find((reminder) =>
      reminder.invoiceId === invoice.id && reminder.status !== "cancelled"
    );
    if (recentReminder) {
      return res.status(409).json({ error: "A reminder for invoice " + invoice.invoiceNumber + " was already created in the last 3 days. Check reminder history before creating another." });
    }

    const wantsSms = /\b(sms|text message|text them|via text)\b/i.test(command);
    const wantsEmail = /\b(email|via email)\b/i.test(command);
    const wantsWhatsApp = /\b(whatsapp|wa message|via whatsapp)\b/i.test(command);
    const channel = wantsSms ? "sms" : wantsEmail ? "email" : wantsWhatsApp ? "whatsapp" : (matched.preferredChannel || "whatsapp");
    const recipientContact = channel === "email" ? clean(matched.email) : clean(matched.phone);
    if (!recipientContact) {
      return res.status(400).json({ error: "No " + (channel === "email" ? "email address" : "phone number") + " is saved for " + matched.name + ". Update the customer record first." });
    }

    const settings = settingsResult.rows[0] || {};
    const tone = settings.tone || "concise";
    const copy = makeMessage(matched, invoice, command, channel, tone, settings.senderName || "Owner");
    const scheduledFor = req.body?.scheduledFor;
    if (typeof scheduledFor !== "string" || Number.isNaN(new Date(scheduledFor).getTime())) {
      return res.status(400).json({ error: "Choose a valid reminder date and time." });
    }
    const scheduledLabel = clean(req.body?.scheduledLabel) || new Date(scheduledFor).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
    const priorCount = remindersResult.rows.filter((reminder) => reminder.invoiceId === invoice.id).length;

    const draft = {
      command,
      customerId: matched.id,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      amount: invoice.outstanding,
      language: "en",
      customerName: matched.name,
      company: matched.company || "",
      recipientContact,
      channel,
      subject: copy.subject,
      message: copy.message,
      scheduledFor: new Date(scheduledFor).toISOString(),
      scheduledLabel,
      matchedCustomer: true,
      steps: [
        { id: "understand", label: "Understanding command", detail: "Prepared a " + channel.toUpperCase() + " payment reminder · " + scheduledLabel },
        { id: "lookup", label: "Looking up customer", detail: "Matched " + matched.name + (matched.company ? " · " + matched.company : "") },
        { id: "ledger", label: "Checking invoice ledger", detail: "Invoice " + invoice.invoiceNumber + " · Outstanding " + money(invoice.outstanding) + " · Due " + invoice.dueDate },
        { id: "history", label: "Checking payment promises and reminders", detail: priorCount + " reminder(s) in the recent history; no active payment promise" },
        { id: "draft", label: "Preparing reminder draft", detail: "Drafted a " + tone + " " + channel + " message for owner review" }
      ]
    };

    const activityResult = await db.query(
      `INSERT INTO workspace_activity (id, category, title, detail, actor, customer_id, invoice_id, timestamp)
       VALUES (gen_random_uuid()::text, 'voice', 'Voice command processed', $1, 'Voice Agent', $2, $3, NOW())
       RETURNING id, category, title, detail, actor, customer_id AS "customerId", invoice_id AS "invoiceId", timestamp`,
      ['"' + command + '" → prepared ' + channel.toUpperCase() + ' reminder for ' + matched.name + ' on ' + invoice.invoiceNumber, matched.id, invoice.id]
    );

    return res.json({ draft, activity: activityResult.rows[0] });
  } catch (error) {
    console.error("prepare_error", (error?.message || "unknown").slice(0, 180));
    return res.status(500).json({ error: "WhisperFlow could not prepare this reminder. Please retry." });
  }
}