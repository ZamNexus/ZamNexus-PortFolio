import type { Lead } from "@/lib/leads";

export interface EmailSendResult {
  ok: boolean;
  error?: string;
}

interface EmailField {
  label: string;
  value: string | undefined;
}

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const DEFAULT_FROM = "ZamNexus Leads <onboarding@resend.dev>";

function sourceLabel(source: Lead["source"]): string {
  switch (source) {
    case "contact":
      return "Contact Form Submission";
    case "demo":
      return "Product Demo Request";
    case "newsletter":
      return "Newsletter Signup";
    case "chat":
      return "Chat Lead";
  }
}

function fieldsForLead(lead: Lead): EmailField[] {
  switch (lead.source) {
    case "contact":
      return [
        { label: "Services of interest", value: lead.interests?.join(", ") },
        { label: "Desired start", value: lead.timeline },
        { label: "Full name", value: lead.name },
        { label: "Work email", value: lead.email },
        { label: "Company", value: lead.company },
        { label: "Phone or WhatsApp", value: lead.phone },
        { label: "Project details", value: lead.message },
      ];
    case "demo":
      return [
        { label: "Full name", value: lead.name },
        { label: "Work email", value: lead.email },
        { label: "Company", value: lead.company },
        { label: "Role", value: lead.role },
        { label: "Product requested", value: lead.product },
        { label: "Business details", value: lead.message },
      ];
    case "newsletter":
      return [{ label: "Email", value: lead.email }];
    case "chat":
      return [
        { label: "Name", value: lead.name },
        { label: "Email", value: lead.email },
        { label: "Company", value: lead.company },
        { label: "Phone", value: lead.phone },
        { label: "Services of interest", value: lead.interests?.join(", ") },
        { label: "Desired start", value: lead.timeline },
        { label: "Product", value: lead.product },
        { label: "Role", value: lead.role },
        { label: "Message", value: lead.message },
      ];
  }
}

function subjectValue(value: string | undefined, fallback: string): string {
  return value?.replace(/[\r\n]+/g, " ").trim().slice(0, 100) || fallback;
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return character;
    }
  });
}

function emailRows(lead: Lead): string {
  return fieldsForLead(lead)
    .filter(({ value }) => value?.trim())
    .map(
      ({ label, value }) => `<tr>
        <td style="padding:8px 16px;color:#64748b;font-size:12px;text-transform:uppercase;letter-spacing:0.05em;width:180px;vertical-align:top;">${escapeHtml(label)}</td>
        <td style="padding:8px 16px;color:#0f172a;font-size:14px;font-weight:600;white-space:pre-wrap;overflow-wrap:anywhere;">${escapeHtml(value ?? "")}</td>
      </tr>`,
    )
    .join("");
}

export function buildLeadEmailHtml(lead: Lead): string {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">
    <div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
      <div style="background:#0f766e;color:#ffffff;padding:20px 24px;">
        <h1 style="margin:0;font-size:18px;">New ${escapeHtml(sourceLabel(lead.source))}</h1>
        <p style="margin:4px 0 0;font-size:13px;opacity:0.85;">zamnexus.com</p>
      </div>
      <table style="width:100%;border-collapse:collapse;">${emailRows(lead)}</table>
      <div style="padding:16px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
        Reply directly to this email to contact the submitter.
      </div>
    </div>
  </body>
</html>`;
}

export function buildLeadEmailText(lead: Lead): string {
  return [
    `NEW ${sourceLabel(lead.source).toUpperCase()} — zamnexus.com`,
    "",
    ...fieldsForLead(lead)
      .filter(({ value }) => value?.trim())
      .map(({ label, value }) => `${label}: ${value}`),
  ].join("\n");
}

export async function sendLeadNotificationEmail(lead: Lead): Promise<EmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const to = process.env.LEADS_NOTIFICATION_EMAIL?.trim();

  if (!apiKey || !to) {
    return {
      ok: false,
      error: "Email is not configured; set RESEND_API_KEY and LEADS_NOTIFICATION_EMAIL.",
    };
  }

  const from = process.env.LEADS_FROM_EMAIL?.trim() || DEFAULT_FROM;
  const name = subjectValue(lead.name, "Unknown name");
  const subject =
    lead.source === "contact"
      ? `New Lead — ${subjectValue(lead.interests?.[0], "General")} — ${name}`
      : `New ${sourceLabel(lead.source)} — ${name}`;

  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        ...(lead.email ? { reply_to: lead.email } : {}),
        subject,
        html: buildLeadEmailHtml(lead),
        text: buildLeadEmailText(lead),
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      return { ok: false, error: `Resend returned HTTP ${response.status}.` };
    }

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Unknown email delivery error.",
    };
  }
}
