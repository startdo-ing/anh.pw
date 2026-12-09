INSERT INTO "reserved_paths" ("path", "note")
VALUES ('features', 'System features showcase page')
ON CONFLICT ("path") DO NOTHING;
