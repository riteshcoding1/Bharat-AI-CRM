import { ai, config, db } from "hatchable";

export const access = "public";
export const methods = ["POST"];

function buildDraft(invoice) {
  const days = Number(invoice.overdue_days || 0);
  const tone = days < 15 ? "friendly" : days <= 30 ? "clear" : "firm";
  const amount = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Number(invoice.amount));
  const greeting = tone === "firm" ? "I’m following up again" : tone === "clear" ? "I’m following up" : "I hope you’re doing well";
  return {
    invoice_id: invoice.id,
    customer_name: invoice.customer_name,
    to: invoice.email,
    amount: invoice.amount,
    currency: invoice.currency,
    overdue_days: days,
    subject: "Payment reminder — pending invoice",
    body: "Hi " + invoice.customer_name.split(" ")[0] + ",\n\n" + greeting + " regarding the pending invoice of ₹" + amount + ". It was due on " + String(invoice.due_date).slice(0, 10) + " and is now " + days + " days overdue.\n\nCould you please share an update on when we can expect the payment? Let me know if you need the invoice details again.\n\nThank you."
  };
}

async function saveCommand(transcript, answer, draft, mode, steps) {
  const intent = draft ? "payment_reminder" : "receivables_query";
  const plan = { draft, agent_mode: mode, steps };
  const saved = await db.query(
    "INSERT INTO commands (transcript, intent, answer, plan, status) VALUES ($1, $2, $3, $4::jsonb, $5) RETURNING id",
    [transcript, intent, answer, JSON.stringify(plan), draft ? "draft_ready" : "analyzed"]
  );
  await db.query(
    "INSERT INTO activities (command_id, invoice_id, event_type, detail) VALUES ($1, $2, $3, $4)",
    [saved.rows[0].id, draft?.invoice_id || null, draft ? "reminder_draft_created" : "agent_command", draft ? "Prepared a payment reminder draft for " + draft.customer_name : "Reviewed command: " + transcript.slice(0, 180)]
  );
  return saved.rows[0].id;
}

export default async function (req, res) {
  const transcript = req.body?.transcript;
  if (typeof transcript !== "string" || !transcript.trim() || transcript.length > 1200) {
    return res.status(400).json({ error: "Enter a voice or text command (maximum 1,200 characters)." });
  }

  const cleanTranscript = transcript.trim();
  const lower = cleanTranscript.toLowerCase();
  const rawProvider = await config.get("AI_PROVIDER");
  const provider = String(rawProvider || "anthropic").trim().toLowerCase();
  const providerModels = { anthropic: "sonnet", claude: "sonnet", openai: "gpt", gpt: "gpt", google: "gemini", gemini: "gemini" };
  const selectedModel = providerModels[provider];
  if (!selectedModel) return res.status(400).json({ error: "AI_PROVIDER must be anthropic, openai, or google." });
  let latestDraft = null;
  let answer = "";
  let mode = "ai_tools";
  let stepCount = 0;

  try {
    try {
      const result = await ai.generateText({
        model: selectedModel,
        purpose: "whisperflow-payment-recovery",
        maxSteps: 6,
        system: `You are WhisperFlow, a careful payment-recovery assistant for a small business.
Inspect invoice records and help the owner follow up professionally.
Use find_overdue_invoices when asked who owes money, what is overdue, or for a receivables summary.
Use draft_payment_reminder only after finding the correct invoice and confirming it is not disputed.
Never invent invoice details, payment promises, email addresses, or amounts.
A disputed invoice must never receive an automatic reminder. Explain that a human should resolve it first.
Choose a respectful tone: friendly under 15 days overdue, clear and firm for 15-30 days, firmer but professional after 30 days.
If the customer is ambiguous, ask a clarifying question.
Do not claim an email or message was sent. This prototype prepares drafts only.
Keep responses concise and explain the next safe action.`,
        prompt: cleanTranscript,
        tools: {
          find_overdue_invoices: {
            description: "Find unpaid invoices. An optional customer_name filters to that customer. Use this before drafting a reminder.",
            inputSchema: {
              type: "object",
              properties: { customer_name: { type: "string", description: "Optional partial customer name." } },
              required: []
            },
            execute: async ({ customer_name }) => {
              let query;
              let params = [];
              if (customer_name && customer_name.trim()) {
                query = "SELECT id, customer_name, email, amount, currency, due_date, status, disputed, GREATEST(0, CURRENT_DATE - due_date) AS overdue_days FROM invoices WHERE status = 'outstanding' AND customer_name ILIKE $1 ORDER BY due_date ASC LIMIT 20";
                params = ["%" + customer_name.trim().slice(0, 100) + "%"];
              } else {
                query = "SELECT id, customer_name, email, amount, currency, due_date, status, disputed, GREATEST(0, CURRENT_DATE - due_date) AS overdue_days FROM invoices WHERE status = 'outstanding' AND due_date < CURRENT_DATE ORDER BY due_date ASC LIMIT 20";
              }
              const found = await db.query(query, params);
              return { invoices: found.rows, count: found.rows.length };
            }
          },
          draft_payment_reminder: {
            description: "Prepare a reminder for one invoice after verifying it exists and is not disputed. Never sends anything.",
            inputSchema: {
              type: "object",
              properties: {
                invoice_id: { type: "string", description: "UUID of an invoice returned by find_overdue_invoices." },
                tone: { type: "string", enum: ["friendly", "clear", "firm"] }
              },
              required: ["invoice_id", "tone"]
            },
            execute: async ({ invoice_id }) => {
              const found = await db.query(
                "SELECT id, customer_name, email, amount, currency, due_date, status, disputed, GREATEST(0, CURRENT_DATE - due_date) AS overdue_days FROM invoices WHERE id = $1",
                [invoice_id]
              );
              if (!found.rows.length) return { error: "Invoice not found." };
              const invoice = found.rows[0];
              if (invoice.disputed) return { error: "This invoice is disputed. Do not draft a reminder; route it for human review." };
              if (invoice.status !== "outstanding") return { error: "This invoice is not outstanding." };
              latestDraft = buildDraft(invoice);
              return { draft: latestDraft, note: "Draft prepared for review. Nothing has been sent." };
            }
          }
        }
      });
      answer = result.text || "I checked the request but couldn't produce a response. Try a more specific command.";
      stepCount = (result.steps || []).length;
    } catch (aiError) {
      const message = (aiError?.message || "").toLowerCase();
      const setupMissing = aiError?.hint === "setup_required" || message.includes("setup") || message.includes("no anthropic") || message.includes("no provider");
      if (!setupMissing) throw aiError;

      // Explicit deterministic fallback keeps this prototype usable until an LLM provider is configured.
      mode = "demo_rules";
      const found = await db.query(
        "SELECT id, customer_name, email, amount, currency, due_date, status, disputed, GREATEST(0, CURRENT_DATE - due_date) AS overdue_days FROM invoices WHERE status = 'outstanding' ORDER BY due_date ASC LIMIT 30"
      );
      const invoices = found.rows;
      const matched = invoices.find((invoice) => {
        const full = invoice.customer_name.toLowerCase();
        const first = full.split(" ")[0];
        return lower.includes(full) || (first.length > 2 && lower.includes(first));
      });
      const wantsReminder = /remind|reminder|follow.?up|draft|chase|nudge/.test(lower);
      const wantsSummary = /who|overdue|list|show|summary|pending|outstanding|receivable/.test(lower);

      if (matched && wantsReminder) {
        if (matched.disputed) {
          answer = matched.customer_name + " has a disputed invoice for " + new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(matched.amount)) + ". I have not drafted a reminder. Resolve the dispute before contacting the customer.";
        } else {
          latestDraft = buildDraft(matched);
          answer = "I found " + matched.customer_name + "’s invoice for " + new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(matched.amount)) + ", which is " + matched.overdue_days + " days overdue. I prepared a " + (matched.overdue_days < 15 ? "friendly" : matched.overdue_days <= 30 ? "clear" : "firm but polite") + " reminder. Review it before recording the demo approval.";
        }
      } else if (matched) {
        answer = matched.customer_name + " has an outstanding invoice for " + new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(matched.amount)) + ", " + matched.overdue_days + " days overdue." + (matched.disputed ? " It is disputed and needs human review." : " Ask me to draft a reminder when you're ready.");
      } else if (wantsSummary) {
        const overdue = invoices.filter((invoice) => Number(invoice.overdue_days) > 0);
        answer = overdue.length ? "There are " + overdue.length + " overdue invoices: " + overdue.map((invoice) => invoice.customer_name + " (" + new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(invoice.amount)) + ", " + invoice.overdue_days + " days late" + (invoice.disputed ? ", disputed" : "") + ")").join("; ") + "." : "There are no overdue invoices.";
      } else {
        answer = "Demo mode is active because no AI provider is configured. Try “Who is overdue?” or “Draft a reminder for Rahul Sharma.”";
      }
    }

    const commandId = await saveCommand(cleanTranscript, answer, latestDraft, mode, stepCount);
    return res.json({
      command_id: commandId,
      answer,
      draft: latestDraft,
      trace: mode === "demo_rules"
        ? ["Demo mode active · AI provider not configured", "Invoice records checked", latestDraft ? "Reminder draft prepared" : "No external action taken"]
        : latestDraft
          ? ["Command understood", "Invoice checked", "Reminder drafted"]
          : ["Command understood", "Receivables reviewed"],
      status: latestDraft ? "draft_ready" : "analyzed",
      agent_mode: mode
    });
  } catch (error) {
    console.error("agent_error", (error?.message || "unknown").slice(0, 180));
    return res.status(502).json({ error: "WhisperFlow could not complete this command. Check the invoice data and AI setup, then try again." });
  }
}