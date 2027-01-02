// Vercel Serverless Function: /api/products
// Fetches product records from a Notion database and returns them in the format index.html expects.

export default async function handler(req, res) {
  // Read Notion credentials from Vercel Environment Variables
  const notionKey = process.env.NOTION_API_KEY;
  const databaseId = process.env.NOTION_DB_ID;

  if (!notionKey || !databaseId) {
    return res.status(500).json({
      error: 'Missing NOTION_API_KEY or NOTION_DB_ID environment variables.'
    });
  }

  try {
    const response = await fetch(`https://api.notion.com/v1/databases/${databaseId}/query`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${notionKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        sorts: [
          { property: 'order', direction: 'ascending' },
          { property: 'id', direction: 'ascending' }
        ]
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      return res.status(response.status).json({ error: errorText });
    }

    const data = await response.json();

    // Helper to safely extract Notion property values
    const getText = (prop) => {
      if (!prop) return '';
      if (prop.type === 'title') return prop.title.map(t => t.plain_text).join('');
      if (prop.type === 'rich_text') return prop.rich_text.map(t => t.plain_text).join('');
      if (prop.type === 'select') return prop.select ? prop.select.name : '';
      if (prop.type === 'url') return prop.url || '';
      if (prop.type === 'number') return typeof prop.number === 'number' ? prop.number.toLocaleString('ko-KR') + '원 (부가세 포함)' : '';
      return '';
    };

    const getFiles = (prop) => {
      if (!prop || prop.type !== 'files') return [];
      return prop.files
        .map(f => (f.type === 'file' ? f.file.url : f.external?.url))
        .filter(Boolean);
    };

    const products = data.results.map((page, index) => {
      const props = page.properties;
      const images = getFiles(props.image);
      const detailImages = getFiles(props.detailImages);
      const layouts = ['layout-wide', 'layout-tall-right', 'layout-center-small', 'layout-right-wide'];

      return {
        id: getText(props.id) || `ITEM-${index + 1}`,
        category: getText(props.category) || 'Furniture',
        featured: Boolean(props.featured?.checkbox),
        order: typeof props.order?.number === 'number' ? props.order.number : 9999,
        title: getText(props.title) || 'Untitled',
        layout: layouts[index % layouts.length],
        image: images[0] || detailImages[0] || '',
        images: images.length > 0 ? images : (detailImages.length > 0 ? [detailImages[0]] : []),
        detailImages: detailImages,
        size: getText(props.size),
        material: getText(props.material),
        finish: getText(props.finish),
        leadTime: getText(props.leadTime),
        delivery: getText(props.delivery),
        price: getText(props.price),
        storeUrl: getText(props.storeUrl),
        description: getText(props.description),
        story: getText(props.story)
      };
    });

    // Sort by Notion order number (ascending, empty values go last) then id
    products.sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      return a.id.localeCompare(b.id);
    });

    // Short cache to keep Notion image URLs fresh (they expire after ~1 hour)
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    return res.status(200).json({ products });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
