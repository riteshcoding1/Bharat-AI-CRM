import { db } from "hatchable";

export const access = "public";
export const methods = ["POST"];

function parsePlan(value) {
  if (value && typeof value === "object") return value;
  try { return JSON.parse(value || "{}"); } catch (_) { return {}; }
}
function roundMoney(value) { return Math.round(Number(value || 0) * 100) / 100; }

async function balanceFor(customerId) {
  const invoices = await db.query("SELECT id, invoice_number, items FROM workspace_invoices WHERE customer_id=$1 ORDER BY invoice_date DESC, created_at DESC", [customerId]);
  const payments = await db.query("SELECT p.invoice_id, p.amount FROM workspace_payments p JOIN workspace_invoices i ON i.id=p.invoice_id WHERE i.customer_id=$1", [customerId]);
  let total = 0;
  const rows = invoices.rows.map((invoice) => {
    let items = invoice.items;
    if (typeof items === "string") { try { items = JSON.parse(items); } catch (_) { items = []; } }
    const invoiceTotal = roundMoney((Array.isArray(items) ? items : []).reduce((sum, item) => sum + Number(item.lineTotal || Number(item.quantity || 0) * Number(item.unitPrice || 0)), 0));
    const paid = roundMoney(payments.rows.filter((p) => p.invoice_id === invoice.id).reduce((sum, p) => sum + Number(p.amount || 0), 0));
    const outstanding = Math.max(0, roundMoney(invoiceTotal - paid));
    total += outstanding;
    return { invoice_number: invoice.invoice_number, outstanding };
  });
  return { balance: roundMoney(total), invoices: rows };
}

export default async function (req, res) {
  const commandId = String(req.body?.command_id || "");
  if (!/^[0-9a-f-]{36}$/i.test(commandId)) return res.status(400).json({ error: "A valid prepared command is required." });
  try {
    const found = await db.query("SELECT id, plan, status, conversation_id FROM commands WHERE id=$1", [commandId]);
    if (!found.rows.length) return res.status(404).json({ error: "Prepared sale not found." });
    const command = found.rows[0];
    if (command.conversation_id && command.conversation_id !== req.body?.conversation_id) return res.status(404).json({error:"Prepared sale not found in this conversation."});
    if (command.status !== "draft_ready") return res.status(409).json({ error: "This sale was already confirmed or is no longer pending." });
    const plan = parsePlan(command.plan);
    if (plan.kind !== "kirana_credit_sale" || !plan.customerId || !Array.isArray(plan.items) || !plan.items.length) {
      return res.status(409).json({ error: "This command is not a valid Kirana credit-sale preview." });
    }
    const customer = await db.query("SELECT id, name FROM workspace_customers WHERE id=$1 AND status <> 'inactive'", [plan.customerId]);
    if (!customer.rows.length) return res.status(409).json({ error: "Customer is no longer active. Prepare the sale again." });
    const items = [];
    for (const draftItem of plan.items) {
      const foundProduct = await db.query("SELECT id, name, unit, unit_price::text AS unit_price FROM workspace_catalogue_items WHERE id=$1 AND active=TRUE", [draftItem.productId || draftItem.itemId]);
      if (!foundProduct.rows.length) return res.status(409).json({ error: "A product is no longer available. Prepare the sale again." });
      const product = foundProduct.rows[0];
      const quantity = Number(draftItem.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 10000) return res.status(409).json({ error: "Invalid item quantity. Prepare the sale again." });
      const unitPrice = Number(product.unit_price);
      if(unitPrice !== Number(draftItem.unitPrice)) return res.status(409).json({error:"A catalogue price changed. Ask to refresh the sale and confirm the updated price."});
      items.push({ itemId: product.id, productId: product.id, name: product.name, quantity, unit: product.unit, unitPrice, lineTotal: roundMoney(quantity * unitPrice) });
    }
    const total = roundMoney(items.reduce((sum, item) => sum + item.lineTotal, 0));
    const previous = (await balanceFor(plan.customerId)).balance;
    const invoiceId = crypto.randomUUID();
    const invoiceNumber = "KIR-" + new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14) + "-" + commandId.slice(0, 6).toUpperCase();
    const today = new Date().toISOString().slice(0, 10);
    const note = "Credit sale created from confirmed voice command " + commandId;
    const saved = await db.query(
      "WITH claimed AS (UPDATE commands SET status='approved',answer=$2 WHERE id=$1 AND status='draft_ready' RETURNING id), new_invoice AS (INSERT INTO workspace_invoices (id,invoice_number,customer_id,invoice_date,due_date,items,payment_promises,notes,source_command_id,created_at,updated_at) SELECT $3,$4,$5,$6,$6,$7::jsonb,'[]'::jsonb,$8,id,NOW(),NOW() FROM claimed RETURNING id,invoice_number), logged AS (INSERT INTO workspace_activity (id,category,title,detail,actor,customer_id,invoice_id,timestamp) SELECT $9,'sale',$10,$11,'Voice Agent',$5,id,NOW() FROM new_invoice RETURNING id) SELECT id,invoice_number FROM new_invoice",
      [commandId,"Confirmed credit sale for "+customer.rows[0].name+" · ₹"+total,invoiceId,invoiceNumber,plan.customerId,today,JSON.stringify(items),note,crypto.randomUUID(),"Credit sale recorded for "+customer.rows[0].name,items.map(x=>x.quantity+" "+x.unit+" "+x.name).join(", ")+" · ₹"+total]
    );
    if (!saved.rows.length) return res.status(409).json({error:"This sale was already recorded, revised or cancelled."});
    const newBalance=(await balanceFor(plan.customerId)).balance;
    return res.json({ok:true,invoice_id:invoiceId,invoice_number:invoiceNumber,customer_name:customer.rows[0].name,total,previous_balance:previous,new_balance:newBalance,message:"Credit sale recorded."});
  } catch (error) {
    console.error("kirana_approve_error", (error?.message || "unknown").slice(0, 200));
    return res.status(500).json({ error: "Could not record this credit sale. No confirmation was returned; refresh the workspace before retrying." });
  }
}