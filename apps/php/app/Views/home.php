<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title><?= htmlspecialchars($title ?? 'PHP MVC Demo', ENT_QUOTES, 'UTF-8') ?></title>
  <style>
    body { font-family: Arial, sans-serif; margin: 2rem; color: #1f2937; }
    code { background: #f3f4f6; padding: 2px 6px; border-radius: 4px; }
    li { margin: 0.4rem 0; }
  </style>
</head>
<body>
  <h1><?= htmlspecialchars($title ?? 'PHP MVC Demo', ENT_QUOTES, 'UTF-8') ?></h1>
  <p>Standalone MVC demo app for post-qualification showcase.</p>

  <h2>Available Endpoints</h2>
  <ul>
    <li><code>GET /health</code></li>
    <li><code>GET /api/v1/users</code></li>
    <li><code>GET /api/v1/users/{id}</code></li>
    <li><code>GET /api/v1/items</code></li>
    <li><code>GET /api/v1/items/{id}</code></li>
    <li><code>GET /api/v1/reports/summary</code></li>
  </ul>
</body>
</html>
