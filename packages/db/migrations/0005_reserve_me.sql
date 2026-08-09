INSERT INTO "reserved_paths" ("path", "note") VALUES
	('me', 'Reader activity')
ON CONFLICT ("path") DO NOTHING;
