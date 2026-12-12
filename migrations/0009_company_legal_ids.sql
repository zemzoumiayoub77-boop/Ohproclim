-- Migration 0009: the company's legal identifiers, given by the owner on
-- 2026-12-12 (ICE, RC, IF; the RIB is deliberately on neither the website nor the invoices).
-- Only fills a value that is still empty in admin › Entreprise: whatever the
-- director already typed is never overwritten. If the company row does not
-- exist yet, the defaults in src/lib/company.ts already hold these values.

UPDATE company_settings SET value = json_set(value, '$.ice', '003934820000080')
 WHERE key = 'company' AND json_valid(value) AND COALESCE(json_extract(value, '$.ice'), '') = '';

UPDATE company_settings SET value = json_set(value, '$.rc', '725725')
 WHERE key = 'company' AND json_valid(value) AND COALESCE(json_extract(value, '$.rc'), '') = '';

UPDATE company_settings SET value = json_set(value, '$.taxId', '72061254')
 WHERE key = 'company' AND json_valid(value) AND COALESCE(json_extract(value, '$.taxId'), '') = '';
