CREATE TABLE IF NOT EXISTS capstone_dcu_source_v94 (
 report_id TEXT PRIMARY KEY REFERENCES capstone_dcu_report_v7(id) ON DELETE CASCADE,
 filename TEXT NOT NULL, media_type TEXT NOT NULL,
 size INTEGER NOT NULL CHECK(size BETWEEN 1 AND 10485760),
 sha256 TEXT NOT NULL CHECK(length(sha256)=64), content BLOB NOT NULL CHECK(length(content)=size)
);
