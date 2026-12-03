/** Plain, readable notification messages. No tracking pixels, no remote images. */

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")

export const SMS_MAX_LENGTH = 306 // two SMS segments

export function renderSms(title: string, body: string) {
  const text = `TumaLink: ${title}. ${body}`.replace(/\s+/g, " ").trim()
  return text.length <= SMS_MAX_LENGTH ? text : `${text.slice(0, SMS_MAX_LENGTH - 1).trimEnd()}…`
}

export function renderEmail(input: { subject: string; body: string; webUrl: string }) {
  const url = input.webUrl.replace(/\/$/, "")
  const text = `${input.subject}\n\n${input.body}\n\nOpen TumaLink: ${url}\n\nYou can turn off email notifications in TumaLink under Account settings.`
  const html = `<!doctype html>
<html lang="en"><body style="margin:0;background:#f8f9f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#142238">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f9f7;padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
<tr><td style="font-size:18px;font-weight:700;color:#3267d6;padding-bottom:24px">TumaLink</td></tr>
<tr><td style="background:#ffffff;border:1px solid #e4e7e2;border-radius:12px;padding:28px">
<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3">${escapeHtml(input.subject)}</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#5f6b7e;white-space:pre-line">${escapeHtml(input.body)}</p>
<a href="${escapeHtml(url)}" style="display:inline-block;background:#3267d6;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:10px 18px;border-radius:8px">Open TumaLink</a>
</td></tr>
<tr><td style="font-size:12px;line-height:1.5;color:#5f6b7e;padding-top:20px">You're receiving this because you have a TumaLink account. You can turn off email notifications under Account settings.</td></tr>
</table></td></tr></table></body></html>`
  return { text, html }
}
