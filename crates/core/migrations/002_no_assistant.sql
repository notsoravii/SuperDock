-- Docky was removed in 1.2.0. What it kept goes with it: conversations, the provider's address and key, and its settings.
-- The empty table stays, because 1.1.0 reads it and a person can still go back to that version.
DELETE FROM messages;
DELETE FROM settings WHERE key LIKE 'docky.%' OR key IN ('host.docky_key','p.key.docky','p.dtab','p.dktools','p.trtext','p.lang');
DELETE FROM log WHERE kind='docky';
