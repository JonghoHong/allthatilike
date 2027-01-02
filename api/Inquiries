// Vercel Serverless Function: /api/inquiries
// POST: Saves an inquiry (including submission date/time) to the Notion Inquiries DB.

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const notionKey = process.env.NOTION_API_KEY;
  const inquiriesDbId = process.env.NOTION_INQUIRIES_DB_ID;

  if (!notionKey || !inquiriesDbId) {
    return res.status(500).json({
      error: 'Missing NOTION_API_KEY or NOTION_INQUIRIES_DB_ID environment variables.'
    });
  }

  const { name, phone, email, inquiryType, category, product, message } = req.body || {};

  if (!name || !phone || !message) {
    return res.status(400).json({ error: 'Missing required fields.' });
  }

  const inquiryId = `INQ-${String(Date.now()).slice(-4)}`;
  const contact = email ? `${phone} / ${email}` : phone;
  // Save exact submission timestamp (UTC ISO string; Notion displays it in your local KST timezone)
  const submittedAt = new Date().toISOString();

  try {
    const notionRes = await fetch('https://api.notion.com/v1/pages', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${notionKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        parent: { database_id: inquiriesDbId },
        properties: {
          id: { title: [{ text: { content: inquiryId } }] },
          name: { rich_text: [{ text: { content: name } }] },
          contact: { rich_text: [{ text: { content: contact } }] },
          type: { select: { name: inquiryType || '기타 문의' } },
          category: { select: { name: category || 'All' } },
          product: { rich_text: [{ text: { content: product || '선택 안 함 / 기타' } }] },
          message: { rich_text: [{ text: { content: message } }] },
          status: { select: { name: '답변 대기' } },
          date: { date: { start: submittedAt } }
        }
      })
    });

    if (!notionRes.ok) {
      const errorText = await notionRes.text();
      return res.status(notionRes.status).json({ error: errorText });
    }

    return res.status(201).json({ ok: true, id: inquiryId });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
