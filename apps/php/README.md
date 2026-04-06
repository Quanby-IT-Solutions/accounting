# PHP MVC Demo (Standalone)

This is a standalone PHP MVC demo app for post-qualification presentation.
It is **not connected** to the main frontend/backend apps.

## Structure

- `public/index.php` - front controller
- `app/Core` - router/request/response/base classes
- `app/Controllers` - endpoint handlers
- `app/Models` - demo data models (in-memory)
- `app/Views` - simple HTML view
- `routes/web.php` - web routes
- `routes/api.php` - API routes

## Endpoints

- `GET /` - demo homepage
- `GET /health` - health status JSON
- `GET /api/v1/users` - list users
- `GET /api/v1/users/{id}` - user by id
- `GET /api/v1/items` - list inventory items
- `GET /api/v1/items/{id}` - item by id
- `GET /api/v1/reports/summary` - dashboard-like summary

## Run (when PHP is installed)

```bash
cd apps/php
php -S 127.0.0.1:8088 -t public
```

Then open:

- <http://127.0.0.1:8088>
- <http://127.0.0.1:8088/api/v1/users>

## Notes

- No database is used; models return demo in-memory data.
- Designed for quick demo/showcase only.
