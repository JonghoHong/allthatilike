// Vercel Serverless Function: /api/orders
// GET: Fetch orders from Notion Orders DB (address is kept private and NOT returned)
// POST: Create a new order in Notion Orders DB (saves address)
// PATCH: Update order status in Notion Orders DB (Admin password required)

export default async function handler(req, res) {
  const notionKey = process.env.NOTION_API_KEY;
  const ordersDbId = process.env.NOTION_ORDERS_DB_ID;
  const adminPassword = process.env.ADMIN_PASSWORD || '1234';

  if (!notionKey || !ordersDbId) {
    return res.status(500).json({
      error: 'Missing NOTION_API_KEY or NOTION_ORDERS_DB_ID environment variables.'
    });
  }

  const headers = {
    'Authorization': `Bearer ${notionKey}`,
    'Notion-Version': '2022-06-28',
    'Content-Type': 'application/json'
  };

  try {
    // 1. GET: 오더 목록 불러오기 (주소는 개인정보 보호를 위해 응답에서 제외)
    if (req.method === 'GET') {
      const response = await fetch(`https://api.notion.com/v1/databases/${ordersDbId}/query`, {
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
      const getText = (prop) => {
        if (!prop) return '';
        if (prop.type === 'title') return prop.title.map(t => t.plain_text).join('');
        if (prop.type === 'rich_text') return prop.rich_text.map(t => t.plain_text).join('');
        if (prop.type === 'select') return prop.select ? prop.select.name : '';
        return '';
      };

      const orders = data.results.map(page => ({
        pageId: page.id,
        id: getText(page.properties.id) || 'ORD',
        name: getText(page.properties.name),
        contact: getText(page.properties.contact),
        email: getText(page.properties.email),
        product: getText(page.properties.product),
        custom: getText(page.properties.custom),
        status: getText(page.properties.status) || '결제 전',
        createdAt: page.created_time
      }));

      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ orders });
    }

    // 2. POST: 새 오더 접수하기 (배송지 주소·이메일 분리 저장)
    if (req.method === 'POST') {
      const { name, contact, email, address, product, custom } = req.body || {};
      const orderId = `ORD-${String(Date.now()).slice(-4)}`;

      const properties = {
        id: { title: [{ text: { content: orderId } }] },
        name: { rich_text: [{ text: { content: name || '' } }] },
        contact: { rich_text: [{ text: { content: contact || '' } }] },
        product: { rich_text: [{ text: { content: product || '' } }] },
        custom: { rich_text: [{ text: { content: custom || '변경 없음' } }] },
        status: { select: { name: '결제 전' } }
      };

      if (email) {
        properties.email = { rich_text: [{ text: { content: email } }] };
      }

      if (address) {
        properties.address = { rich_text: [{ text: { content: address } }] };
      }

      const response = await fetch('https://api.notion.com/v1/pages', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          parent: { database_id: ordersDbId },
          properties
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        return res.status(response.status).json({ error: errorText });
      }

      const created = await response.json();
      return res.status(201).json({ ok: true, id: orderId, pageId: created.id });
    }

    // 3. PATCH: 관리자 모드 비밀번호 확인 및 제작 상태 변경하기
    if (req.method === 'PATCH') {
      const { pageId, status, password, verifyOnly } = req.body || {};
      if (password !== adminPassword) {
        return res.status(401).json({ error: 'Invalid admin password.' });
      }

      if (verifyOnly) {
        return res.status(200).json({ ok: true });
      }

      const response = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          properties: {
            status: { select: { name: status } }
          }
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        return res.status(response.status).json({ error: errorText });
      }

      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
