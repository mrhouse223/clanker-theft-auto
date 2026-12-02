// Sends the sign-in code. Uses Resend (https://resend.com) when RESEND_API_KEY is set.
// In local dev (CTA_DEV=1) the code is printed to the server console instead.
export const mailReady = () => !!process.env.RESEND_API_KEY || process.env.CTA_DEV === '1';

export async function sendCode(email, username, code) {
  if (process.env.CTA_DEV === '1' && !process.env.RESEND_API_KEY) { console.log(`[dev mail] code for ${email}: ${code}`); return true; }
  const from = process.env.MAIL_FROM || 'Cockstar Games <play@cockstargames.io>';
  const safeName = String(username || 'clanker').replace(/[^A-Za-z0-9_]/g, '');
  const html = `<div style="font-family:Inter,Arial,sans-serif;background:#0b0b0c;color:#fff;padding:32px">
  <div style="max-width:440px;margin:0 auto;background:#16161a;border-radius:14px;padding:28px;border:1px solid #2a2a30">
    <div style="font-weight:900;font-style:italic;font-size:18px;color:#00e6e6">Cockstar Games</div>
    <h1 style="font-size:22px;margin:18px 0 6px">Your CTA I sign-in code</h1>
    <p style="color:#bbb;margin:0 0 18px">Hey ${safeName}, enter this code to confirm your email and start playing.</p>
    <div style="font-size:38px;letter-spacing:10px;font-weight:900;background:#0b0b0c;border-radius:10px;padding:16px;text-align:center;color:#00e6e6">${code}</div>
    <p style="color:#888;font-size:13px;margin:18px 0 0">It expires in 15 minutes. If you didn't ask for it, ignore this email.</p>
  </div></div>`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [email], subject: `${code} is your Clanker Theft Auto code`, html, text: `Your CTA I sign-in code is ${code}. It expires in 15 minutes.` }),
  });
  if (!res.ok) { console.error('mail failed', res.status, await res.text().catch(() => '')); return false; }
  return true;
}
