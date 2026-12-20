-- App Store prices collected on 2026-11-09, before price history was recorded (it starts on 2026-12-12).
-- Source: cloudflare/shared/official-prices.json at commit 0ed778a, App Store rows only. Listed are the plans and
-- regions whose price under the same App Store offer had changed by the 2026-12-12 collection.
-- Not a migration: run once by hand, see public-docs/deployment.md. A row is added only where a later, different
-- price is already recorded and nothing older is, so repeating it, or running it on a new database, adds nothing.
WITH seen(app,plan,region,observed_at,price,currency,display_price) AS (VALUES
  ('gemini','plus-month','ph','2026-11-09T11:08:12+00:00',285,'PHP','₱ 285.00'),
  ('gemini','pro-month','ph','2026-11-09T11:08:12+00:00',1100,'PHP','₱ 1,100.00'),
  ('gemini','plus-month','tr','2026-11-09T11:08:12+00:00',199.99,'TRY','₺199,99'),
  ('gemini','pro-month','tr','2026-11-09T11:08:12+00:00',869.99,'TRY','₺869,99'),
  ('gemini','plus-month','eg','2026-11-09T11:08:12+00:00',249.99,'EGP','EGP 249.99'),
  ('gemini','pro-month','eg','2026-11-09T11:08:12+00:00',939.99,'EGP','EGP 939.99'),
  ('gemini','plus-month','in','2026-11-09T11:08:12+00:00',399,'INR','₹ 399')
)
INSERT OR IGNORE INTO price_history(app,plan,region,observed_at,price,currency,display_price)
SELECT * FROM seen s
WHERE NOT EXISTS (SELECT 1 FROM price_history h WHERE h.app=s.app AND h.plan=s.plan AND h.region=s.region AND h.observed_at<=s.observed_at)
  AND (SELECT h.price FROM price_history h WHERE h.app=s.app AND h.plan=s.plan AND h.region=s.region ORDER BY h.observed_at LIMIT 1)<>s.price;
