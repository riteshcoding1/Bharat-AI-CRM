import { db } from "hatchable";

export const access = "public";
export const methods = ["POST"];

export default async function (req, res) {
  const commandId = req.body?.command_id;
  if (typeof commandId !== "string" || !/^[0-9a-f-]{36}$/i.test(commandId)) {
    return res.status(400).json({ error: "A valid command ID is required." });
  }

  try {
    const found = await db.query(
      "SELECT id, plan, status FROM commands WHERE id = $1",
      [commandId]
    );
    if (!found.rows.length) return res.status(404).json({ error: "Command not found." });
    const command = found.rows[0];
    const plan = typeof command.plan === "string" ? JSON.parse(command.plan) : command.plan;
    const draft = plan?.draft;
    if (!draft?.invoice_id) return res.status(409).json({ error: "This command has no reminder draft to approve." });
    if (command.status !== "draft_ready") return res.status(409).json({ error: "This draft has already been reviewed." });

    const invoice = await db.query(
      "SELECT id, status, disputed FROM invoices WHERE id = $1",
      [draft.invoice_id]
    );
    if (!invoice.rows.length || invoice.rows[0].status !== "outstanding") {
      return res.status(409).json({ error: "This invoice is no longer outstanding. Refresh the dashboard." });
    }
    if (invoice.rows[0].disputed) return res.status(409).json({ error: "This invoice is disputed and cannot be approved for a reminder." });

    await db.query(
      "UPDATE commands SET status = 'demo_sent' WHERE id = $1",
      [commandId]
    );
    await db.query(
      "UPDATE invoices SET last_reminded_at = NOW() WHERE id = $1",
      [draft.invoice_id]
    );
    await db.query(
      "INSERT INTO activities (command_id, invoice_id, event_type, detail) VALUES ($1, $2, 'reminder_demo_sent', $3)",
      [commandId, draft.invoice_id, "Demo approval recorded for " + draft.customer_name + ". No email or WhatsApp message was sent."]
    );

    return res.json({
      ok: true,
      status: "demo_sent",
      message: "Approval recorded in demo mode. No message was sent to the customer."
    });
  } catch (error) {
    console.error("approve_error", error?.message || "unknown");
    return res.status(500).json({ error: "Could not record the approval. Please retry." });
  }
}