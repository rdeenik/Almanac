-- Where an app is opened (a portal's home page). Shown on the registry's Apps page and in the admin; optional.
ALTER TABLE clients ADD COLUMN url TEXT;
UPDATE clients SET url = 'https://partner-portal.rdeenik.workers.dev/' WHERE id = 'portal.partner';
UPDATE clients SET url = 'https://seller-portal.rdeenik.workers.dev/' WHERE id = 'portal.seller';
