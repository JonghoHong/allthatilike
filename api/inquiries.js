// Vercel Serverless Function: /api/inquiries
// GET: Returns masked public list of inquiries (no message/password exposed)
// POST: Creates a new inquiry in Notion (or unlocks message, reply, date & replyDate if action === 'verify')
import crypto from 'crypto';

// Hash password using SHA-256 so plain-text passwords are never stored in Notion
function hashPassword(pw) {
  return crypto.createHash('sha256').update(String(pw).trim()).digest('hex');
}

export default async function handler(req, res) {
  const notionKey = process.env.NOTION_API_KEY;
  const inquiriesDbId = process.env.NOTION_INQUIRIES_DB_ID;

  if (!notionKey || !inquiriesDbId) {
    return res.status(500).json({
      error: 'Missing NOTION_API_KEY or NOTION_INQUIRIES_DB_ID environment variables.'
    });
  }

  const headers = {
    'Authorization': `Bearer ${notionKey}`,
    'Notion-Version': '2022-06-28',
    'Content-Type': 'application/json'
  };

  const getText = (prop) => {
    if (!prop) return '';
    if (prop.type === 'title') return prop.title.map(t => t.plain_text).join('');
    if (prop.type === 'rich_text') return prop.rich_text.map(t => t.plain_text).join('');
    if (prop.type === 'select') return prop.select ? prop.select.name : '';
    if (prop.type === 'date') return prop.date ? prop.date.start : '';
    return '';
  };

  try {
    // 1. GET: 공개 문의 목록 (비밀번호·본문 제외)
    if (req.method === 'GET') {
      const response = await fetch(`https://api.notion.com/v1/databases/${inquiriesDbId}/query`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          sorts: [{ timestamp: 'created_time', direction: 'descending' }]
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        return res.status(response.status).json({ error: errorText });
      }

      const data = await response.json();
      const inquiries = data.results.map(page => ({
        pageId: page.id,
        id: getText(page.properties.id) || 'INQ',
        name: getText(page.properties.name),
        contact: getText(page.properties.contact),
        email: getText(page.properties.email),
        type: getText(page.properties.type) || '기타 문의',
        category: getText(page.properties.category) || 'All',
        product: getText(page.properties.product) || '선택 안 함 / 기타',
        status: getText(page.properties.status) || '답변 대기',
        date: getText(page.properties.date) || page.created_time
      }));

      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ inquiries });
    }

    // 2. POST: 비밀번호 확인 후 문의 내용 및 답변·날짜 열람 (action === 'verify')
    if (req.method === 'POST' && req.body?.action === 'verify') {
      const { pageId, password } = req.body || {};
      if (!pageId || !password) {
        return res.status(400).json({ error: 'Missing pageId or password.' });
      }

      const pageRes = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
        method: 'GET',
        headers
      });

      if (!pageRes.ok) {
        const errorText = await pageRes.text();
        return res.status(pageRes.status).json({ error: errorText });
      }

      const page = await pageRes.json();
      const savedPw = getText(page.properties.password);
      const hashedInput = hashPassword(password);

      if (!savedPw || savedPw !== hashedInput) {
        return res.status(401).json({ error: 'Invalid password.' });
      }

      const replyText = getText(page.properties.reply) || '';
      const replyDate = getText(page.properties.replyDate) || '';

      return res.status(200).json({
        ok: true,
        message: getText(page.properties.message),
        reply: replyText,
        date: getText(page.properties.date) || page.created_time,
        replyDate: replyDate || (replyText ? page.last_edited_time : '')
      });
    }

    // 3. POST: 새 문의 접수 (비밀번호·접수 일시 포함, 연락처·이메일 분리 저장)
    if (req.method === 'POST') {
      const { name, phone, email, password, inquiryType, category, product, message } = req.body || {};

      if (!name || !phone || !password || !message) {
        return res.status(400).json({ error: 'Missing required fields.' });
      }

      const inquiryId = `INQ-${String(Date.now()).slice(-4)}`;
      const submittedAt = new Date().toISOString();

      const properties = {
        id: { title: [{ text: { content: inquiryId } }] },
        name: { rich_text: [{ text: { content: name } }] },
        contact: { rich_text: [{ text: { content: phone } }] },
        password: { rich_text: [{ text: { content: hashPassword(password) } }] },
        type: { select: { name: inquiryType || '기타 문의' } },
        category: { select: { name: category || 'All' } },
        product: { rich_text: [{ text: { content: product || '선택 안 함 / 기타' } }] },
        message: { rich_text: [{ text: { content: message } }] },
        reply: { rich_text: [] },
        status: { select: { name: '답변 대기' } },
        date: { date: { start: submittedAt } }
      };

      if (email) {
        properties.email = { rich_text: [{ text: { content: email } }] };
      }

      const notionRes = await fetch('https://api.notion.com/v1/pages', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          parent: { database_id: inquiriesDbId },
          properties
        })
      });

      if (!notionRes.ok) {
        const errorText = await notionRes.text();
        return res.status(notionRes.status).json({ error: errorText });
      }

      return res.status(201).json({ ok: true, id: inquiryId });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
