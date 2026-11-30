import { db, config, email } from "hatchable";
export const access = "public";
export const methods = ["POST"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function round(v){return Math.round(Number(v||0)*100)/100}
function escapeHtml(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}
function format(v){return new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(v)}
async function balanceFor(customerId){
 const r=await db.query("SELECT i.items,COALESCE((SELECT SUM(p.amount) FROM workspace_payments p WHERE p.invoice_id=i.id),0) AS paid FROM workspace_invoices i WHERE i.customer_id=$1",[customerId]);
 return round(r.rows.reduce((total,i)=>{const items=typeof i.items==="string"?JSON.parse(i.items):i.items;const gross=round((items||[]).reduce((sum,x)=>sum+Number(x.lineTotal||Number(x.quantity||0)*Number(x.unitPrice||0)),0));return total+Math.max(0,round(gross-Number(i.paid)));},0));
}
export default async function(req,res){
 const commandId=req.body?.command_id, sessionId=req.body?.conversation_id;
 if(typeof commandId!=="string"||typeof sessionId!=="string"||!UUID.test(commandId)||!UUID.test(sessionId))return res.status(400).json({error:"A valid reminder draft and conversation are required."});
 let claimed=false,accepted=false, providerId="";
 try{
  const found=await db.query("SELECT plan,status FROM commands WHERE id=$1 AND conversation_id=$2",[commandId,sessionId]);
  const row=found.rows[0];
  if(!row)return res.status(404).json({error:"Reminder draft not found."});
  const plan=typeof row.plan==="string"?JSON.parse(row.plan):row.plan;
  if(plan?.kind!=="kirana_email_reminder"||row.status!=="draft_ready")return res.status(409).json({error:"This reminder is no longer pending. Check Activity before creating another."});
  const allowed=String(await config.get("demo_reminder_email")||"").trim().toLowerCase();
  const recipient=String(plan.recipient||"").trim().toLowerCase();
  if(!allowed||recipient!==allowed)return res.status(403).json({error:"Email sending is disabled for this contact. Configure an eligible demo inbox and use that address on the customer record."});
  const customer=(await db.query("SELECT id,name,email FROM workspace_customers WHERE id=$1 AND status<>'inactive'",[plan.customerId])).rows[0];
  if(!customer||customer.name!==plan.customerName||String(customer.email||"").trim().toLowerCase()!==recipient)return res.status(409).json({error:"Customer details changed. Prepare a new reminder before sending."});
  const balance=await balanceFor(customer.id);
  if(balance<=0||balance!==Number(plan.balance))return res.status(409).json({error:"The outstanding balance changed. Prepare a fresh reminder before sending."});
  if(!plan.subject||!plan.message||String(plan.subject).length>200||String(plan.message).length>3000)return res.status(409).json({error:"Invalid reminder preview."});
  const claim=await db.query("UPDATE commands SET status='sending',answer='Sending approved payment reminder…' WHERE id=$1 AND conversation_id=$2 AND status='draft_ready' RETURNING id",[commandId,sessionId]);
  if(!claim.rows.length)return res.status(409).json({error:"This reminder was already handled."});
  claimed=true;
  const quota=await db.query("INSERT INTO kirana_email_quota(day,attempts,last_attempt_at) VALUES ((NOW() AT TIME ZONE 'Asia/Kolkata')::date,1,NOW()) ON CONFLICT(day) DO UPDATE SET attempts=kirana_email_quota.attempts+1,last_attempt_at=NOW() WHERE kirana_email_quota.attempts<5 AND kirana_email_quota.last_attempt_at<NOW()-INTERVAL '30 seconds' RETURNING attempts");
  if(!quota.rows.length){
    await db.query("UPDATE commands SET status='send_failed',answer='Email not sent: demo limit or 30-second cooldown reached.' WHERE id=$1 AND status='sending'",[commandId]);
    return res.status(429).json({error:"Demo email limit reached (5 attempts/day or 30-second cooldown). No email sent. Prepare a new reminder later."});
  }
  const result=await email.send({to:recipient,subject:plan.subject,text:plan.message,html:"<p>"+escapeHtml(plan.message).replace(/\n/g,"<br>")+"</p>"});
  if(result?.success!==true)throw new Error("Email provider did not confirm acceptance");
  accepted=true;providerId=String(result.ses_message_id||result.message_id||"");
  const reminderId="email-"+commandId;
  const answer="Email submitted for delivery to "+customer.name+" · "+format(balance)+". Check the recipient inbox to verify arrival.";
  await db.transaction([
    {sql:"INSERT INTO workspace_reminders(id,customer_id,customer_name,recipient_contact,channel,subject,message,language,scheduled_for,scheduled_label,status,source_command,approved_at,sent_at,created_at,updated_at) VALUES($1,$2,$3,$4,'email',$5,$6,$7,NOW(),'Sent now','sent',$8,NOW(),NOW(),NOW(),NOW())",params:[reminderId,customer.id,customer.name,recipient,plan.subject,plan.message,plan.language,commandId]},
    {sql:"UPDATE workspace_customers SET last_contacted_at=NOW(),updated_at=NOW() WHERE id=$1",params:[customer.id]},
    {sql:"INSERT INTO workspace_activity(id,category,title,detail,actor,customer_id,reminder_id,timestamp) VALUES($1,'reminder',$2,$3,'Voice Agent',$4,$5,NOW())",params:[crypto.randomUUID(),"Payment reminder email sent to "+customer.name,"Email provider accepted · "+format(balance)+" · Inbox delivery not yet verified",customer.id,reminderId]},
    {sql:"UPDATE commands SET status='sent',answer=$2,plan=plan || $3::jsonb WHERE id=$1 AND status='sending'",params:[commandId,answer,JSON.stringify({providerMessageId:providerId})]}
  ]);
  return res.json({ok:true,status:"sent",message:answer,reminder_id:reminderId,customer_name:customer.name,balance,provider_accepted:true});
 }catch(error){
  console.error("kirana_email_send_error",String(error?.message||"unknown").slice(0,160));
  if(claimed){
   try{await db.query("UPDATE commands SET status=$2,answer=$3,plan=plan || $4::jsonb WHERE id=$1 AND status='sending'",[commandId,accepted?"send_unknown":"send_failed",accepted?"Provider accepted the email, but recording failed. Do not resend; check inbox.":"Email sending could not be confirmed. Check the inbox and provider settings before creating another reminder.",JSON.stringify({providerMessageId:providerId})]);}catch(_){}
  }
  return res.status(502).json({error:accepted?"Email provider accepted the request, but the CRM record could not be saved. Check the inbox; do not resend.":"Email send was not confirmed. Check the inbox, demo recipient allowlist and email settings before trying a new reminder."});
 }
}