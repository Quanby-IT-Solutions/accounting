INSERT INTO user_page_access (user_id, route_path, created_at, updated_at)
SELECT users.id, routes.route_path, NOW(), NOW()
FROM users
CROSS JOIN (
	VALUES
		('/accounting/treasury'),
		('/accounting/time-sheets'),
		('/accounting/schedules'),
		('/accounting/payroll')
) AS routes(route_path)
WHERE users.role = 'super_administrator'
ON CONFLICT (user_id, route_path) DO NOTHING;
