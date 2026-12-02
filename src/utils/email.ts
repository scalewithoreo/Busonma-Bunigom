interface SendEmailParams {
  to: string | string[];
  subject: string;
  html: string;
  from?: string;
}

export interface EmailCoupleBranding {
  coupleTitle?: string;
  dateStr?: string;
  hashtag?: string;
  bankAccounts?: Array<{
    bankName: string;
    accountNumber: string;
    accountName: string;
    currency?: string;
  }>;
}

export async function sendEmail({ to, subject, html, from }: SendEmailParams): Promise<{ success: boolean; error?: any }> {
  // Call the Vercel Serverless Function
  try {
    const response = await fetch('/api/send-email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ to, subject, html, ...(from ? { from } : {}) })
    });

    if (response.ok) {
      return { success: true };
    }
    
    const errorData = await response.json().catch(() => ({}));
    console.error('Email API error:', errorData);
    
    // If running locally, Vite's dev server might not have the API route
    if (response.status === 404 && import.meta.env.DEV) {
      console.warn('[email] /api/send-email not found. Emails only send on the deployed Vercel site.');
      return { success: true }; // Simulate success in dev
    }
    
    return { success: false, error: errorData };
  } catch (err) {
    console.warn('[email] Failed to call email API:', err);
    return { success: false, error: err };
  }
}

// --- Luxury Email Templates ---

function getEmailWrapper(content: string, branding?: EmailCoupleBranding): string {
  const coupleTitle = branding?.coupleTitle || 'Miracle & Malvin';
  const dateStr = branding?.dateStr || (coupleTitle.toLowerCase().includes('busonma') ? 'Saturday, March 27, 2027 &bull; Lagos, Nigeria' : 'January 2027 &bull; Lagos, Nigeria');
  const hashtag = branding?.hashtag || (coupleTitle.toLowerCase().includes('busonma') ? '#BB2ONE' : '#MiracleAndMalvin');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${coupleTitle}</title>
      </head>
      <body style="margin: 0; padding: 0; background-color: #faf8f2; font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; color: #1c1917;">
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #faf8f2; padding: 40px 20px;">
          <tr>
            <td align="center">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 600px; background-color: #ffffff; border-radius: 24px; overflow: hidden; border: 1px solid #e7e0d3; box-shadow: 0 10px 30px rgba(28, 25, 23, 0.05);">
                
                <!-- Header Banner -->
                <tr>
                  <td align="center" style="background-color: #1c1917; padding: 40px 30px; text-align: center;">
                    <p style="margin: 0 0 10px 0; color: #c5a880; font-size: 11px; letter-spacing: 0.25em; text-transform: uppercase; font-weight: 600;">
                      The Wedding Of
                    </p>
                    <h1 style="margin: 0; color: #faf8f2; font-size: 32px; font-family: Georgia, serif; font-weight: normal; letter-spacing: 1px;">
                      ${coupleTitle}
                    </h1>
                    <p style="margin: 12px 0 0 0; color: #c5a880; font-size: 12px; letter-spacing: 0.2em; text-transform: uppercase;">
                      ${dateStr}
                    </p>
                  </td>
                </tr>

                <!-- Content Body -->
                <tr>
                  <td style="padding: 40px 35px;">
                    ${content}
                  </td>
                </tr>

                <!-- Footer -->
                <tr>
                  <td align="center" style="background-color: #faf8f2; padding: 30px; text-align: center; border-top: 1px solid #e7e0d3;">
                    <p style="margin: 0 0 8px 0; font-size: 13px; font-weight: 600; color: #1c1917; letter-spacing: 0.1em; text-transform: uppercase;">
                      ${hashtag}
                    </p>
                    <p style="margin: 0; font-size: 12px; color: #78716c; line-height: 1.5;">
                      Thank you for your love, prayers, and support as we begin this new chapter together.
                    </p>
                  </td>
                </tr>

              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
}

function renderBankAccountsHtml(bankAccounts?: EmailCoupleBranding['bankAccounts']): string {
  const accounts = (bankAccounts && bankAccounts.length > 0) ? bankAccounts : [
    { bankName: 'Access Bank', accountNumber: '1613405495', accountName: 'Malvin Uzor Uju' },
    { bankName: 'Access Bank', accountNumber: '0798609795', accountName: 'Miracle Princess Chibudike' }
  ];

  return `
    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 30px;">
      ${accounts.map((acc, idx) => `
        <tr>
          <td style="background-color: #ffffff; border: 1px solid #e7e0d3; border-radius: 14px; padding: 18px; display: block; ${idx > 0 ? 'margin-top: 10px;' : ''}">
            <p style="margin: 0 0 4px 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; color: #78716c;">${acc.bankName}${acc.currency ? ` (${acc.currency})` : ''}</p>
            <p style="margin: 0 0 4px 0; font-size: 20px; font-weight: bold; color: #1c1917; font-family: monospace; letter-spacing: 1px;">${acc.accountNumber}</p>
            <p style="margin: 0; font-size: 13px; color: #44403c;">${acc.accountName}</p>
          </td>
        </tr>
      `).join('')}
    </table>
  `;
}

export async function sendRsvpConfirmationEmail(params: {
  guestName: string;
  guestEmail: string;
  attendance: 'yes' | 'no';
  websiteUrl?: string;
}): Promise<{ success: boolean; error?: any }> {
  let content = '';
  const registryUrl = params.websiteUrl ? `${params.websiteUrl}/#gifts` : '/#gifts';

  if (params.attendance === 'yes') {
    content = `
      <h2 style="margin: 0 0 15px 0; color: #1c1917; font-family: Georgia, serif; font-size: 24px; font-weight: normal;">
        Dearest ${params.guestName},
      </h2>
      <p style="margin: 0 0 20px 0; font-size: 16px; line-height: 1.6; color: #44403c;">
        We are absolutely thrilled that you will be joining us to celebrate our wedding! Your RSVP has been successfully received.
      </p>
      
      <!-- Wedding Details Box -->
      <div style="background-color: #faf8f2; border: 1px solid #e7e0d3; border-radius: 16px; padding: 20px 25px; margin-bottom: 25px;">
        <p style="margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.15em; color: #8c734e; font-weight: 600;">
          Wedding Details
        </p>
        <p style="margin: 0 0 8px 0; font-size: 15px; color: #1c1917;"><strong>Date & Time:</strong> Saturday, January 9, 2027 &bull; 11:00 AM WAT</p>
        <p style="margin: 0; font-size: 15px; color: #1c1917;"><strong>Location:</strong> Apata School, Plot 36/42 Godwin Omonua Street, Ire-Akari Estate, Isolo, Lagos</p>
      </div>

      <p style="margin: 0 0 25px 0; font-size: 15px; line-height: 1.6; color: #44403c;">
        We will share more specific details regarding the venue and schedule closer to the big day. Thank you for your continued love and support!
      </p>

      <!-- Gifts Section -->
      <div style="margin-top: 25px; padding-top: 25px; border-top: 1px solid #e7e0d3;">
        <p style="margin: 0 0 15px 0; font-size: 15px; line-height: 1.6; color: #44403c;">
          Your presence at our wedding is the greatest gift we could ask for! Should you wish to bless us with a gift, you are welcome to make a cash contribution or visit our online registry.
        </p>
        <p style="margin: 0; text-align: center;">
          <a href="${registryUrl}" style="display: inline-block; padding: 12px 24px; background-color: #1c1917; color: #c5a880; text-decoration: none; border-radius: 8px; font-size: 13px; font-weight: bold; letter-spacing: 1px; text-transform: uppercase;">Gift Registry</a>
        </p>
      </div>
    `;
  } else {
    content = `
      <h2 style="margin: 0 0 15px 0; color: #1c1917; font-family: Georgia, serif; font-size: 24px; font-weight: normal;">
        Dearest ${params.guestName},
      </h2>
      <p style="margin: 0 0 20px 0; font-size: 16px; line-height: 1.6; color: #44403c;">
        We have received your RSVP. While we are sad that you won't be able to join us in person, we completely understand and truly appreciate you letting us know.
      </p>
      <p style="margin: 0 0 25px 0; font-size: 15px; line-height: 1.6; color: #44403c;">
        Thank you for all your love, prayers, and support as we embark on this new chapter together!
      </p>

      <!-- Gifts Section -->
      <div style="margin-top: 25px; padding-top: 25px; border-top: 1px solid #e7e0d3;">
        <p style="margin: 0 0 15px 0; font-size: 15px; line-height: 1.6; color: #44403c;">
          If you would still like to bless us with a gift from afar, you are welcome to make a cash contribution or visit our online registry.
        </p>
        <p style="margin: 0; text-align: center;">
          <a href="${registryUrl}" style="display: inline-block; padding: 12px 24px; background-color: #1c1917; color: #c5a880; text-decoration: none; border-radius: 8px; font-size: 13px; font-weight: bold; letter-spacing: 1px; text-transform: uppercase;">Gift Registry</a>
        </p>
      </div>
    `;
  }

  return sendEmail({
    to: params.guestEmail,
    subject: params.attendance === 'yes' 
      ? "RSVP Confirmed: We can't wait to celebrate with you! 🥂" 
      : "RSVP Received: We will miss you! 🕊️",
    html: getEmailWrapper(content)
  });
}

export async function sendReservationConfirmationEmail(params: {
  guestName: string;
  guestEmail: string;
  itemName: string;
  itemPrice?: string;
  expiresAt: string;
  branding?: EmailCoupleBranding;
}): Promise<{ success: boolean; error?: any }> {
  const coupleTitle = params.branding?.coupleTitle || 'Miracle & Malvin';
  const expiryDateFormatted = new Date(params.expiresAt).toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  const content = `
    <h2 style="margin: 0 0 15px 0; color: #1c1917; font-family: Georgia, serif; font-size: 24px; font-weight: normal;">
      Dearest ${params.guestName},
    </h2>
    <p style="margin: 0 0 20px 0; font-size: 16px; line-height: 1.6; color: #44403c;">
      Thank you from the bottom of our hearts for choosing to bless our new home! We have happily set aside the following gift in your name:
    </p>

    <!-- Gift Box Summary -->
    <div style="background-color: #faf8f2; border: 1px solid #e7e0d3; border-radius: 16px; padding: 20px 25px; margin-bottom: 30px;">
      <p style="margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.15em; color: #8c734e; font-weight: 600;">
        Reserved Item
      </p>
      <h3 style="margin: 0 0 8px 0; font-family: Georgia, serif; font-size: 22px; color: #1c1917;">
        ${params.itemName}
      </h3>
      ${params.itemPrice ? `<p style="margin: 0; font-size: 16px; font-weight: 600; color: #1c1917;">${params.itemPrice}</p>` : ''}
    </div>

    <p style="margin: 0 0 20px 0; font-size: 15px; line-height: 1.6; color: #44403c;">
      To keep the registry up to date for other guests, this item is <strong>held for 7 days</strong> until <strong>${expiryDateFormatted}</strong>. Whenever you are ready to complete your gift, kindly find our direct transfer details below:
    </p>

    ${renderBankAccountsHtml(params.branding?.bankAccounts)}

    <p style="margin: 0; font-size: 15px; line-height: 1.6; color: #44403c;">
      We truly appreciate your generosity and thoughtfulness. We cannot wait to celebrate with you on our big day!
    </p>
  `;

  return sendEmail({
    to: params.guestEmail,
    from: `${coupleTitle} <weddings@twochasing10k.site>`,
    subject: `${coupleTitle} — Your Gift Reservation: ${params.itemName} 💍`,
    html: getEmailWrapper(content, params.branding)
  });
}

export async function sendReservationReminderEmail(params: {
  guestName: string;
  guestEmail: string;
  itemName: string;
  itemPrice?: string;
  expiresAt: string;
  branding?: EmailCoupleBranding;
}): Promise<{ success: boolean; error?: any }> {
  const coupleTitle = params.branding?.coupleTitle || 'Miracle & Malvin';
  const expiryDateFormatted = new Date(params.expiresAt).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric'
  });

  const content = `
    <h2 style="margin: 0 0 15px 0; color: #1c1917; font-family: Georgia, serif; font-size: 24px; font-weight: normal;">
      Hello ${params.guestName},
    </h2>
    <p style="margin: 0 0 20px 0; font-size: 16px; line-height: 1.6; color: #44403c;">
      This is a gentle reminder regarding the gift you kindly set aside for our wedding registry:
    </p>

    <!-- Gift Box Summary -->
    <div style="background-color: #faf8f2; border: 1px solid #e7e0d3; border-radius: 16px; padding: 20px 25px; margin-bottom: 25px;">
      <p style="margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.15em; color: #8c734e; font-weight: 600;">
        Reserved Item
      </p>
      <h3 style="margin: 0 0 8px 0; font-family: Georgia, serif; font-size: 22px; color: #1c1917;">
        ${params.itemName}
      </h3>
      ${params.itemPrice ? `<p style="margin: 0; font-size: 16px; font-weight: 600; color: #1c1917;">${params.itemPrice}</p>` : ''}
    </div>

    <p style="margin: 0 0 25px 0; font-size: 15px; line-height: 1.6; color: #44403c;">
      Your reservation is scheduled to expire in <strong>2 days on ${expiryDateFormatted}</strong>. If you still wish to gift this item, here are our account details for your convenience:
    </p>

    ${renderBankAccountsHtml(params.branding?.bankAccounts)}

    <p style="margin: 0; font-size: 14px; line-height: 1.6; color: #78716c;">
      If you have already made the transfer or decided to choose a different gift, no problem at all! We thank you dearly for your support and love.
    </p>
  `;

  return sendEmail({
    to: params.guestEmail,
    from: `${coupleTitle} <weddings@twochasing10k.site>`,
    subject: `${coupleTitle} — Gentle Reminder: Your Wedding Gift Reservation 💍`,
    html: getEmailWrapper(content, params.branding)
  });
}

export async function sendCoupleReservationNotificationEmail(params: {
  toEmails: string[];
  guestName: string;
  guestEmail: string;
  guestRelation?: string;
  itemName: string;
  itemPrice?: string;
  expiresAt: string;
  branding?: EmailCoupleBranding;
}): Promise<{ success: boolean; error?: any }> {
  if (!params.toEmails || params.toEmails.length === 0) {
    return { success: false, error: 'No couple notification emails configured' };
  }

  const coupleTitle = params.branding?.coupleTitle || 'Miracle & Malvin';
  const expiryDateFormatted = params.expiresAt
    ? new Date(params.expiresAt).toLocaleDateString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      })
    : '7 days from today';

  const content = `
    <h2 style="margin: 0 0 15px 0; color: #1c1917; font-family: Georgia, serif; font-size: 24px; font-weight: normal;">
      🎁 New Gift Reserved!
    </h2>
    <p style="margin: 0 0 20px 0; font-size: 16px; line-height: 1.6; color: #44403c;">
      A guest just reserved an item from your wedding wishlist. Here are the details:
    </p>

    <div style="background-color: #faf8f2; border: 1px solid #e7e0d3; border-radius: 16px; padding: 20px 25px; margin-bottom: 25px;">
      <p style="margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.15em; color: #8c734e; font-weight: 600;">
        Reserved Gift
      </p>
      <h3 style="margin: 0 0 8px 0; font-family: Georgia, serif; font-size: 22px; color: #1c1917;">
        ${params.itemName}
      </h3>
      ${params.itemPrice ? `<p style="margin: 0; font-size: 18px; font-weight: 700; color: #1c1917;">${params.itemPrice}</p>` : ''}
      <p style="margin: 8px 0 0 0; font-size: 13px; color: #78716c;">Held until: <strong>${expiryDateFormatted}</strong></p>
    </div>

    <div style="background-color: #ffffff; border: 1px solid #e7e0d3; border-radius: 14px; padding: 18px; margin-bottom: 25px;">
      <p style="margin: 0 0 12px 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.15em; color: #8c734e; font-weight: 600;">
        Reserved By
      </p>
      <p style="margin: 0 0 8px 0; font-size: 16px; color: #1c1917;"><strong>Name:</strong> ${params.guestName}</p>
      <p style="margin: 0 0 8px 0; font-size: 15px; color: #44403c;"><strong>Email:</strong> ${params.guestEmail}</p>
      ${params.guestRelation ? `<p style="margin: 0; font-size: 15px; color: #44403c;"><strong>Connection:</strong> ${params.guestRelation}</p>` : ''}
    </div>

    <p style="margin: 0; font-size: 14px; line-height: 1.6; color: #78716c;">
      You can track or manage this reservation anytime from your Admin Dashboard under <strong>Reservations</strong>.
    </p>
  `;

  return sendEmail({
    to: params.toEmails,
    from: `${coupleTitle} <weddings@twochasing10k.site>`,
    subject: `${coupleTitle} — Gift Reserved: ${params.itemName} by ${params.guestName}`,
    html: getEmailWrapper(content, params.branding)
  });
}

export async function sendGiftNotificationEmail(params: {
  toEmails?: string[];
  giverName: string;
  giverEmail?: string;
  giverRelation?: string;
  giverNote?: string;
  itemName: string;
  amount: number;
  branding?: EmailCoupleBranding;
}): Promise<{ success: boolean; error?: any }> {
  const recipients = (params.toEmails && params.toEmails.length > 0) ? params.toEmails : [];
  if (recipients.length === 0) {
    return { success: false, error: 'No couple notification emails configured' };
  }

  const coupleTitle = params.branding?.coupleTitle || 'Miracle & Malvin';
  const formattedAmount = params.amount.toLocaleString('en-NG', { style: 'currency', currency: 'NGN', minimumFractionDigits: 0 });
  
  const relationLabels: Record<string, string> = {
    'groom': 'The Groom',
    'bride': 'The Bride',
    'groomsfamily': "Groom's Family",
    'bridefamily': "Bride's Family",
    'both': 'Both (Groom & Bride)'
  };
  const relationText = params.giverRelation ? (relationLabels[params.giverRelation] || params.giverRelation) : 'Not specified';

  const content = `
    <h2 style="margin: 0 0 15px 0; color: #1c1917; font-family: Georgia, serif; font-size: 24px; font-weight: normal;">
      🎉 New Gift Received!
    </h2>
    <p style="margin: 0 0 20px 0; font-size: 16px; line-height: 1.6; color: #44403c;">
      Someone just blessed you with a gift on your wedding registry. Here are the details:
    </p>

    <!-- Gift Details Box -->
    <div style="background-color: #faf8f2; border: 1px solid #e7e0d3; border-radius: 16px; padding: 20px 25px; margin-bottom: 25px;">
      <p style="margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.15em; color: #8c734e; font-weight: 600;">
        Gift Details
      </p>
      <h3 style="margin: 0 0 8px 0; font-family: Georgia, serif; font-size: 22px; color: #1c1917;">
        ${params.itemName}
      </h3>
      <p style="margin: 0; font-size: 20px; font-weight: 700; color: #1c1917;">${formattedAmount}</p>
    </div>

    <!-- Giver Info -->
    <div style="background-color: #ffffff; border: 1px solid #e7e0d3; border-radius: 14px; padding: 18px; margin-bottom: 25px;">
      <p style="margin: 0 0 12px 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.15em; color: #8c734e; font-weight: 600;">
        From
      </p>
      <p style="margin: 0 0 8px 0; font-size: 16px; color: #1c1917;"><strong>Name:</strong> ${params.giverName}</p>
      ${params.giverEmail ? `<p style="margin: 0 0 8px 0; font-size: 15px; color: #44403c;"><strong>Email:</strong> ${params.giverEmail}</p>` : ''}
      <p style="margin: 0 0 8px 0; font-size: 15px; color: #44403c;"><strong>Connection:</strong> ${relationText}</p>
      ${params.giverNote ? `
        <div style="margin-top: 12px; padding-top: 12px; border-top: 1px solid #e7e0d3;">
          <p style="margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.15em; color: #8c734e; font-weight: 600;">
            Their Message
          </p>
          <p style="margin: 0; font-size: 15px; font-style: italic; line-height: 1.6; color: #44403c;">"${params.giverNote}"</p>
        </div>
      ` : ''}
    </div>

    <p style="margin: 0; font-size: 14px; line-height: 1.6; color: #78716c;">
      Please check your bank account to confirm the transfer. You can view all gifts on your admin dashboard.
    </p>
  `;

  return sendEmail({
    to: recipients,
    from: `${coupleTitle} <weddings@twochasing10k.site>`,
    subject: `${coupleTitle} — New Gift: ${params.itemName} (${formattedAmount}) from ${params.giverName}`,
    html: getEmailWrapper(content, params.branding)
  });
}
