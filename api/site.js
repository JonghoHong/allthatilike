// Vercel Serverless Function: /api/site
// Fetches Home (landing) and About page text & images from a Notion database.

export default async function handler(req, res) {
  const notionKey = process.env.NOTION_API_KEY;
  const siteDbId = process.env.NOTION_SITE_DB_ID;

  if (!notionKey || !siteDbId) {
    return res.status(500).json({
      error: 'Missing NOTION_API_KEY or NOTION_SITE_DB_ID environment variables.'
    });
  }

  try {
    const response = await fetch(`https://api.notion.com/v1/databases/${siteDbId}/query`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${notionKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json'
      }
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

    const getFiles = (prop) => {
      if (!prop || prop.type !== 'files') return [];
      return prop.files
        .map(f => (f.type === 'file' ? f.file.url : f.external?.url))
        .filter(Boolean);
    };

    const site = {};

    data.results.forEach(page => {
      const props = page.properties;
      const key = getText(props.key).trim().toLowerCase();
      if (!key) return;

      site[key] = {
        title: getText(props.title),
        body: getText(props.body),
        images: getFiles(props.images)
      };
    });

    // Short cache so Notion file URLs stay fresh
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    return res.status(200).json({ site });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
