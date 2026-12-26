'use strict';

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildWelcomeEmail({ username, email }) {
  const safeName = String(username || (String(email || '').split('@')[0]) || 'there').trim();
  const cleanEmail = String(email || '').trim();

  const fallbackHtml = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>Welcome to SlickCheats</title></head>
<body style="margin:0;padding:0;background-color:#060911;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f3f6fc;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#060911;padding:32px 14px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#0d1320;border:1px solid #1d2a42;border-radius:18px;overflow:hidden;">
        <tr><td style="padding:20px 28px;border-bottom:1px solid #182338;background-color:#0a0f1a;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td align="left" valign="middle"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
              <td valign="middle" style="padding-right:10px;"><img src="https://www.slickcheats.com/assets/slick-discord-icon.png" alt="SlickCheats" width="32" height="32" style="display:block;border-radius:8px;border:1px solid #263859;" /></td>
              <td valign="middle" style="font-size:17px;font-weight:700;letter-spacing:-0.02em;color:#ffffff;">Slick<span style="color:#60a5fa;">Cheats</span></td>
            </tr></table></td>
            <td align="right" valign="middle"><span style="display:inline-block;padding:5px 11px;border-radius:999px;background-color:#12223d;border:1px solid #25457a;color:#93c5fd;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">Account Active</span></td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:0;background-color:#080c15;"><img src="https://www.slickcheats.com/assets/og-banner.png" alt="SlickCheats" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0;" /></td></tr>
        <tr><td style="padding:32px 28px 28px;">
          <h1 style="margin:0 0 12px;font-size:26px;line-height:1.22;font-weight:700;letter-spacing:-0.03em;color:#ffffff;">Welcome to SlickCheats, ${escHtml(safeName)}</h1>
          <p style="margin:0 0 24px;font-size:15px;line-height:1.65;color:#9fb0cc;">Your account is ready. Every order you place is linked directly to your account vault &mdash; license keys, loaders, and invoices unlock automatically the moment payment confirms.</p>
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="left">
            <a href="https://www.slickcheats.com/store/" style="display:inline-block;padding:13px 24px;background-color:#3b82f6;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;border-radius:10px;margin-right:10px;">Browse Catalog &rarr;</a>
            <a href="https://discord.gg/slickcheats" style="display:inline-block;padding:12px 20px;background-color:#131c2e;border:1px solid #263859;color:#dbeafe;font-size:14px;font-weight:600;text-decoration:none;border-radius:10px;">Join Discord</a>
          </td></tr></table>
        </td></tr>
        <tr><td style="padding:20px 28px;border-top:1px solid #182338;background-color:#0a0f1a;">
          <p style="margin:0;font-size:12px;color:#6c7f9e;">Account registered with <span style="color:#b8c7e0;">${escHtml(cleanEmail)}</span> &middot; &copy; 2026 SlickCheats</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  return {
    to: cleanEmail,
    subject: 'Welcome to SlickCheats',
    template: {
      id: (process.env.RESEND_TEMPLATE_WELCOME || 'account-activation').trim(),
      variables: {
        username: safeName,
        email: cleanEmail,
      },
    },
    html: fallbackHtml,
  };
}

function buildOrderCreatedEmail({ order, totalFormatted, invoiceUrl }) {
  const variables = {
    order_id: String(order.orderId),
    invoice_number: String(order.invoiceNumber),
    payment_method: String(order.paymentMethodLabel),
    total_formatted: String(totalFormatted),
    invoice_url: String(invoiceUrl),
  };
  const templateId = process.env.RESEND_TEMPLATE_ORDER_CREATED?.trim();
  return {
    to: order.email,
    subject: `Order received (#${order.orderId}) — SlickCheats`,
    ...(templateId ? { template: { id: templateId, variables } } : {}),
    html: `<!doctype html>
      <html lang="en"><body style="margin:0;padding:24px;background:#0a0f1a;color:#f3f6fc;font:16px Arial,sans-serif">
        <div style="max-width:560px;margin:0 auto;padding:24px;border:1px solid #263859;border-radius:12px;background:#0d1320">
          <h1 style="margin:0 0 16px;font-size:24px">Order received</h1>
          <p>We've created order <strong>#${escHtml(variables.order_id)}</strong>.</p>
          <p>Invoice ${escHtml(variables.invoice_number)} · ${escHtml(variables.payment_method)} · ${escHtml(variables.total_formatted)}</p>
          <p>Open your invoice to see your current payment status. Your license keys become available after payment confirmation.</p>
          <p><a style="display:inline-block;padding:12px 18px;background:#3b82f6;color:#fff;border-radius:8px;text-decoration:none" href="${escHtml(variables.invoice_url)}">Open invoice</a></p>
        </div>
      </body></html>`,
  };
}

function buildOrderCompletedEmail({ order, totalFormatted, invoiceUrl, pdfBuf = null, loaders = [] }) {
  const items = Array.isArray(order.deliveredItems) && order.deliveredItems.length
    ? order.deliveredItems
    : (Array.isArray(order.items) ? order.items : []);

  const uniqueNames = [...new Set(items.map((it) => it.title).filter(Boolean))];
  const uniquePlans = [...new Set(items.map((it) => it.variantLabel || 'Standard').filter(Boolean))];
  const totalQty = items.reduce((s, it) => s + (Number(it.qty) || 1), 0) || 1;
  const allKeys = items.map((it) => String(it.key || '').trim()).filter(Boolean);

  const productName = uniqueNames.join(', ') || 'SlickCheats License';
  const planLabel = uniquePlans.join(', ') || 'Standard';
  const isManualSupport = items.some((it) => it && (it.manualSupportRequired || it.status === 'support_required'));
  const licenseKeyText = allKeys.length > 1
    ? allKeys.join('  |  ')
    : (allKeys[0] || 'Check your order link');
  const paymentMethod = String(order.paymentMethodLabel || order.paymentMethod || 'Verified Payment');
  const cleanEmail = String(order.email || '').trim();

  if (isManualSupport) {
    const supportHtml = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>Order Confirmed — Open a Discord Ticket</title></head>
<body style="margin:0;padding:0;background-color:#060911;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f3f6fc;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#060911;padding:32px 14px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#0d1320;border:1px solid #1d2a42;border-radius:18px;overflow:hidden;">
        <tr><td style="padding:20px 28px;border-bottom:1px solid #182338;background-color:#0a0f1a;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td align="left" valign="middle"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
              <td valign="middle" style="padding-right:10px;"><img src="https://www.slickcheats.com/assets/slick-discord-icon.png" alt="SlickCheats" width="32" height="32" style="display:block;border-radius:8px;border:1px solid #263859;" /></td>
              <td valign="middle" style="font-size:17px;font-weight:700;letter-spacing:-0.02em;color:#ffffff;">Slick<span style="color:#60a5fa;">Cheats</span></td>
            </tr></table></td>
            <td align="right" valign="middle"><span style="display:inline-block;padding:5px 11px;border-radius:999px;background-color:#2a1f0b;border:1px solid #92400e;color:#fde68a;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">&#9679; Open Discord Ticket</span></td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:32px 28px 28px;">
          <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#fbbf24;margin-bottom:8px;">Order #${escHtml(order.orderId)} &middot; Invoice ${escHtml(order.invoiceNumber)}</div>
          <h1 style="margin:0 0 12px;font-size:25px;line-height:1.25;font-weight:700;letter-spacing:-0.03em;color:#ffffff;">Payment confirmed. Open a Discord ticket to claim your key.</h1>
          <p style="margin:0 0 22px;font-size:15px;line-height:1.65;color:#9fb0cc;">Your payment has been received and your order is confirmed. To receive your license key right away, please open a support ticket in our Discord server and include your Order ID below.</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#1c1608;border:1px solid #92400e;border-radius:14px;margin-bottom:20px;">
            <tr><td style="padding:18px 20px;">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#fbbf24;padding-bottom:6px;">Your Order ID (Send in Ticket)</div>
              <div style="background-color:#050a14;border:1px solid #423310;border-radius:10px;padding:14px 16px;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:16px;font-weight:700;letter-spacing:0.04em;color:#ffffff;text-align:center;">#${escHtml(order.orderId)}</div>
            </td></tr>
          </table>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0a101c;border:1px solid #1b2840;border-radius:14px;margin-bottom:24px;">
            <tr><td style="padding:14px 18px;border-bottom:1px solid #152035;font-size:13px;color:#8ea1c0;">Product</td><td align="right" style="padding:14px 18px;border-bottom:1px solid #152035;font-size:13px;font-weight:600;color:#ffffff;">${escHtml(productName)} (${escHtml(planLabel)}) &times;${totalQty}</td></tr>
            <tr><td style="padding:14px 18px;border-bottom:1px solid #152035;font-size:13px;color:#8ea1c0;">Payment Method</td><td align="right" style="padding:14px 18px;border-bottom:1px solid #152035;font-size:13px;font-weight:600;color:#ffffff;">${escHtml(paymentMethod)}</td></tr>
            <tr><td style="padding:14px 18px;font-size:14px;font-weight:700;color:#ffffff;">Total Paid</td><td align="right" style="padding:14px 18px;font-size:15px;font-weight:700;color:#34d399;">${escHtml(totalFormatted)}</td></tr>
          </table>
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="left">
            <a href="https://discord.gg/slickcheats" style="display:inline-block;padding:13px 24px;background-color:#3b82f6;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;border-radius:10px;margin-right:10px;">Open Discord Support Ticket &rarr;</a>
            <a href="${escHtml(invoiceUrl)}" style="display:inline-block;padding:12px 20px;background-color:#131c2e;border:1px solid #263859;color:#dbeafe;font-size:14px;font-weight:600;text-decoration:none;border-radius:10px;">View Order</a>
          </td></tr></table>
        </td></tr>
        <tr><td style="padding:20px 28px;border-top:1px solid #182338;background-color:#0a0f1a;">
          <p style="margin:0;font-size:12px;color:#6c7f9e;">Sent to <span style="color:#b8c7e0;">${escHtml(cleanEmail)}</span> for Order #${escHtml(order.orderId)} &middot; &copy; 2026 SlickCheats</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

    return {
      to: cleanEmail,
      subject: `Order Confirmed (#${order.orderId}) — Open a Discord Ticket to Claim Your Key`,
      html: supportHtml,
      attachments: pdfBuf ? [{ filename: `${order.invoiceNumber}.pdf`, content: pdfBuf }] : [],
    };
  }

  const keyCardsHtml = items.map((it) => `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#091426;border:1px solid #264c8a;border-radius:14px;margin-bottom:14px;">
      <tr><td style="padding:18px 20px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#93c5fd;padding-bottom:6px;">Your License Key</td>
          <td align="right" style="font-size:12px;color:#8ea1c0;padding-bottom:6px;">${escHtml(it.title)} &middot; ${escHtml(it.variantLabel || 'Standard')}</td>
        </tr></table>
        <div style="background-color:#050a14;border:1px solid #1e355c;border-radius:10px;padding:14px 16px;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:16px;font-weight:700;letter-spacing:0.04em;color:#ffffff;word-break:break-all;text-align:center;">
          ${escHtml(it.key || '')}
        </div>
      </td></tr>
    </table>`).join('');

  const fallbackHtml = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>Order Completed — Your SlickCheats License Key</title></head>
<body style="margin:0;padding:0;background-color:#060911;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f3f6fc;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#060911;padding:32px 14px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#0d1320;border:1px solid #1d2a42;border-radius:18px;overflow:hidden;">
        <tr><td style="padding:20px 28px;border-bottom:1px solid #182338;background-color:#0a0f1a;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td align="left" valign="middle"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
              <td valign="middle" style="padding-right:10px;"><img src="https://www.slickcheats.com/assets/slick-discord-icon.png" alt="SlickCheats" width="32" height="32" style="display:block;border-radius:8px;border:1px solid #263859;" /></td>
              <td valign="middle" style="font-size:17px;font-weight:700;letter-spacing:-0.02em;color:#ffffff;">Slick<span style="color:#60a5fa;">Cheats</span></td>
            </tr></table></td>
            <td align="right" valign="middle"><span style="display:inline-block;padding:5px 11px;border-radius:999px;background-color:#0c2922;border:1px solid #1d6450;color:#34d399;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">&#9679; Order Completed</span></td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:0;background-color:#080c15;"><img src="https://www.slickcheats.com/assets/og-banner.png" alt="SlickCheats" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0;" /></td></tr>
        <tr><td style="padding:32px 28px 28px;">
          <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#60a5fa;margin-bottom:8px;">Order #${escHtml(order.orderId)} &middot; Invoice ${escHtml(order.invoiceNumber)}</div>
          <h1 style="margin:0 0 12px;font-size:26px;line-height:1.22;font-weight:700;letter-spacing:-0.03em;color:#ffffff;">Payment confirmed. Your key is ready.</h1>
          <p style="margin:0 0 24px;font-size:15px;line-height:1.65;color:#9fb0cc;">Thank you for your order. Your payment has been verified and your license key is delivered below &mdash; no account required.</p>
          ${keyCardsHtml}
          ${Array.isArray(loaders) && loaders.length ? loaders.map((ld) => `
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0d1a33;border:1px solid #264980;border-radius:14px;margin-bottom:20px;">
            <tr><td style="padding:16px 20px;">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#93c5fd;margin-bottom:6px;">Loader Download &middot; ${escHtml(ld.filename || 'Loader')}</div>
              <a href="${escHtml(ld.url)}" style="display:inline-block;margin-top:4px;padding:11px 20px;background-color:#3b82f6;color:#ffffff;font-size:13.5px;font-weight:700;text-decoration:none;border-radius:10px;">Download Loader (${escHtml(ld.filename || 'Loader')}) &darr;</a>
            </td></tr>
          </table>`).join('') : ''}
          ${items.some((it) => String(it.route || it.title || '').toLowerCase().includes('fortnite')) ? `
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0a101c;border:1px solid #1e355c;border-radius:14px;margin-bottom:20px;">
            <tr><td style="padding:18px 20px;">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#60a5fa;margin-bottom:4px;">Fortnite External &middot; Setup Guide</div>
              <div style="background-color:#261217;border:1px solid #7f1d1d;border-radius:10px;padding:12px 14px;margin:10px 0 14px;">
                <div style="font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#f87171;margin-bottom:4px;">&#9888; IMPORTANT &mdash; READ FIRST</div>
                <div style="font-size:13.5px;line-height:1.5;color:#ffffff;font-weight:600;">Turn Core Isolation (Memory Integrity) OFF first &mdash; otherwise it will NOT work.</div>
                <div style="font-size:12px;line-height:1.45;color:#cbd5e1;margin-top:4px;">Windows Security &rarr; Device security &rarr; Core isolation &rarr; Memory integrity &rarr; OFF (reboot if changed).</div>
              </div>
              <ol style="margin:0;padding-left:18px;font-size:13px;line-height:1.7;color:#cbd5e1;">
                <li><strong style="color:#ffffff;">Disable Core Isolation (Memory Integrity)</strong> &mdash; must be OFF before launching.</li>
                <li><strong style="color:#ffffff;">Turn off Antivirus / Windows Defender</strong> (Real-Time Protection OFF).</li>
                <li><strong style="color:#ffffff;">Open the Loader</strong> as Administrator.</li>
                <li><strong style="color:#ffffff;">Enter your License Key</strong> and wait until it loads.</li>
                <li><strong style="color:#ffffff;">Wait for the "Press OK in lobby" popup</strong> (do not click OK yet).</li>
                <li><strong style="color:#ffffff;">Open Fortnite</strong>, load into the main lobby, then click <strong style="color:#ffffff;">OK</strong> &mdash; done!</li>
              </ol>
            </td></tr>
          </table>` : ''}
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#0a101c;border:1px solid #1b2840;border-radius:14px;margin-bottom:24px;">
            <tr><td style="padding:14px 18px;border-bottom:1px solid #152035;font-size:13px;color:#8ea1c0;">Product</td><td align="right" style="padding:14px 18px;border-bottom:1px solid #152035;font-size:13px;font-weight:600;color:#ffffff;">${escHtml(productName)} (${escHtml(planLabel)}) &times;${totalQty}</td></tr>
            <tr><td style="padding:14px 18px;border-bottom:1px solid #152035;font-size:13px;color:#8ea1c0;">Payment Method</td><td align="right" style="padding:14px 18px;border-bottom:1px solid #152035;font-size:13px;font-weight:600;color:#ffffff;">${escHtml(paymentMethod)}</td></tr>
            <tr><td style="padding:14px 18px;font-size:14px;font-weight:700;color:#ffffff;">Total Paid</td><td align="right" style="padding:14px 18px;font-size:15px;font-weight:700;color:#34d399;">${escHtml(totalFormatted)}</td></tr>
          </table>
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="left">
            <a href="${escHtml(invoiceUrl)}" style="display:inline-block;padding:13px 24px;background-color:#3b82f6;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;border-radius:10px;margin-right:10px;">Open Order &amp; Downloads &rarr;</a>
            <a href="https://discord.gg/slickcheats" style="display:inline-block;padding:12px 20px;background-color:#131c2e;border:1px solid #263859;color:#dbeafe;font-size:14px;font-weight:600;text-decoration:none;border-radius:10px;">Discord Support</a>
          </td></tr></table>
        </td></tr>
        <tr><td style="padding:20px 28px;border-top:1px solid #182338;background-color:#0a0f1a;">
          <p style="margin:0;font-size:12px;color:#6c7f9e;">Sent to <span style="color:#b8c7e0;">${escHtml(cleanEmail)}</span> for completed Order #${escHtml(order.orderId)} &middot; &copy; 2026 SlickCheats</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  return {
    to: cleanEmail,
    subject: `Order Completed (#${order.orderId}) — Your SlickCheats License Key`,
    template: {
      id: (process.env.RESEND_TEMPLATE_ORDER_COMPLETED || 'license-delivery-confirmation').trim(),
      variables: {
        order_id: String(order.orderId || ''),
        invoice_number: String(order.invoiceNumber || ''),
        product_name: productName,
        plan_label: planLabel,
        quantity: String(totalQty),
        license_key: licenseKeyText,
        payment_method: paymentMethod,
        total_formatted: String(totalFormatted || ''),
        invoice_url: String(invoiceUrl || 'https://www.slickcheats.com/account/?tab=keys'),
        loader_url: String((Array.isArray(loaders) && loaders[0] && loaders[0].url) || ''),
        loader_filename: String((Array.isArray(loaders) && loaders[0] && loaders[0].filename) || ''),
        email: cleanEmail,
      },
    },
    html: fallbackHtml,
    attachments: pdfBuf ? [{ filename: `${order.invoiceNumber}.pdf`, content: pdfBuf }] : [],
  };
}

module.exports = {
  buildWelcomeEmail,
  buildOrderCreatedEmail,
  buildOrderCompletedEmail,
};
