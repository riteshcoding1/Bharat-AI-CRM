import { db } from "hatchable";

export const access = "public";
export const methods = ["POST"];

export default async function (req, res) {
  const commandId = req.body?.command_id;
  const action = req.body?.action;
  if (typeof commandId !== "string" || !/^[0-9a-f-]{36}$/i.test(commandId)) {
    return res.status(400).json({ error: "A valid command ID is required." });
  }
  if (!["edit", "cancel"].includes(action)) {
    return res.status(400).json({ error: "Choose edit or cancel." });
  }

  try {
    const found = await db.query(
      "SELECT id, plan, status FROM commands WHERE id = $1",
      [commandId]
    );
    if (!found.rows.length) return res.status(404).json({ error: "Command not found." });
    const command = found.rows[0];
    if (command.status !== "draft_ready") {
      return res.status(409).json({ error: "This reminder draft has already been reviewed." });
    }

    const plan = typeof command.plan === "string" ? JSON.parse(command.plan) : command.plan;
    const draft = plan?.draft;
    if (!draft?.invoice_id) return res.status(409).json({ error: "This command has no reminder draft to review." });

    const invoice = await db.query(
      "SELECT id, status, disputed FROM invoices WHERE id = $1",
      [draft.invoice_id]
    );
    if (!invoice.rows.length || invoice.rows[0].status !== "outstanding") {
      return res.status(409).json({ error: "This invoice is no longer outstanding." });
    }
    if (invoice.rows[0].disputed) {
      return res.status(409).json({ error: "This invoice is disputed and needs human review." });
    }

    if (action === "edit") {
      const subject = req.body?.subject;
      const body = req.body?.body;
      if (typeof subject !== "string" || !subject.trim() || subject.length > 180) {
        return res.status(400).json({ error: "Enter a subject of up to 180 characters." });
      }
      if (typeof body !== "string" || !body.trim() || body.length > 4000) {
        return res.status(400).json({ error: "Enter a message of up to 4,000 characters." });
      }
      draft.subject = subject.trim();
      draft.body = body.trim();
      plan.draft = draft;
      await db.query("UPDATE commands SET plan = $2::jsonb WHERE id = $1", [commandId, JSON.stringify(plan)]);
      await db.query(
        "INSERT INTO activities (command_id, invoice_id, event_type, detail) VALUES ($1, $2, 'reminder_draft_edited', $3)",
        [commandId, draft.invoice_id, "Reminder draft edited for " + draft.customer_name]
      );
      return res.json({ ok: true, status: "draft_ready", message: "Draft changes saved." });
    }

    await db.query("UPDATE commands SET status = 'cancelled' WHERE id = $1", [commandId]);
    await db.query(
      "INSERT INTO activities (command_id, invoice_id, event_type, detail) VALUES ($1, $2, 'reminder_draft_cancelled', $3)",
      [commandId, draft.invoice_id, "Reminder draft cancelled for " + draft.customer_name + ". No message was sent."]
    );
    return res.json({ ok: true, status: "cancelled", message: "Reminder draft cancelled. No message was sent." });
  } catch (error) {
    console.error("review_error", error?.message || "unknown");
    return res.status(500).json({ error: "Could not update this reminder draft. Please retry." });
  }
}