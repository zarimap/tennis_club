import webpush from 'web-push';

webpush.setVapidDetails(
  'mailto:admin@example.com',
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  // 簡易シークレット検証
  const secret = req.headers['x-webhook-secret'];
  if (process.env.WEBHOOK_SECRET && secret !== process.env.WEBHOOK_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const { title, body } = req.body || {};
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SECRET_KEY;

  try {
    // 購読者一覧を取得（新APIキー仕様：apikeyヘッダのみ）
    const subRes = await fetch(`${supabaseUrl}/rest/v1/tennis_push_subscriptions?select=*`, {
      headers: {
        'apikey': supabaseKey,
        'Content-Type': 'application/json'
      }
    });

    if (!subRes.ok) {
      const errText = await subRes.text();
      return res.status(subRes.status).json({ error: errText });
    }

    const subscriptions = await subRes.json();
    const payload = JSON.stringify({
      title: title || '男子テニス部 連絡',
      body: body || '新しい通知があります'
    });

    let sentCount = 0;
    for (const sub of subscriptions) {
      const pushConfig = {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.keys_p256dh,
          auth: sub.keys_auth
        }
      };

      try {
        await webpush.sendNotification(pushConfig, payload);
        sentCount++;
      } catch (err) {
        // 410 Gone / 404 Not Found の無効購読を削除
        if (err.statusCode === 410 || err.statusCode === 404) {
          await fetch(
            `${supabaseUrl}/rest/v1/tennis_push_subscriptions?endpoint=eq.${encodeURIComponent(sub.endpoint)}`,
            {
              method: 'DELETE',
              headers: { 'apikey': supabaseKey }
            }
          );
        }
      }
    }

    return res.status(200).json({ ok: true, count: sentCount });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}
