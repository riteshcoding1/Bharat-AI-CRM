import { db } from "hatchable";

export const access = "public";
export const methods = ["GET"];

export default async function (req, res) {
  try {
    const countResult = await db.query("SELECT COUNT(*)::int AS count FROM invoices");
    if (countResult.rows[0].count === 0) {
      const samples = [
        ["Rahul Sharma", "rahul@example.com", 5000, 14, false],
        ["Priya Mehta", "priya@example.com", 12500, 3, false],
        ["Arjun Rao", "arjun@example.com", 8000, 36, false],
        ["Neha Desai", "neha@example.com", 32000, 48, true],
        ["Kabir Shah", "kabir@example.com", 4500, 1, false]
      ];
      for (const row of samples) {
        await db.query(
          "INSERT INTO invoices (customer_name, email, amount, currency, due_date, status, disputed) VALUES ($1, $2, $3, 'INR', CURRENT_DATE - ($4::int * INTERVAL '1 day'), 'outstanding', $5)",
          row
        );
      }
    }

    const invoiceResult = await db.query(
      "SELECT id, customer_name, email, amount, currency, due_date, status, disputed, last_reminded_at, GREATEST(0, CURRENT_DATE - due_date) AS overdue_days FROM invoices WHERE status <> 'paid' ORDER BY due_date ASC LIMIT 30"
    );
    const metricsResult = await db.query(
      "SELECT COALESCE(SUM(amount), 0)::numeric(12,2) AS total_outstanding, COUNT(*) FILTER (WHERE due_date < CURRENT_DATE AND status = 'outstanding')::int AS overdue_count, COUNT(*) FILTER (WHERE status = 'outstanding' AND (disputed = TRUE OR due_date <= CURRENT_DATE - INTERVAL '30 days'))::int AS attention_count FROM invoices"
    );
    const followupsResult = await db.query(
      "SELECT COUNT(*)::int AS count FROM activities WHERE event_type = 'reminder_demo_sent'"
    );
    const activityResult = await db.query(
      "SELECT a.id, a.event_type, a.detail, a.created_at, i.customer_name FROM activities a LEFT JOIN invoices i ON i.id = a.invoice_id ORDER BY a.created_at DESC LIMIT 8"
    );

    return res.json({
      invoices: invoiceResult.rows,
      metrics: {
        total_outstanding: metricsResult.rows[0].total_outstanding,
        overdue_count: metricsResult.rows[0].overdue_count,
        attention_count: metricsResult.rows[0].attention_count,
        followup_count: followupsResult.rows[0].count,
        invoice_count: invoiceResult.rows.length
      },
      activities: activityResult.rows
    });
  } catch (error) {
    console.error("dashboard_error", error?.message || "unknown");
    return res.status(500).json({ error: "Could not load the dashboard. Check the project database setup." });
  }
}