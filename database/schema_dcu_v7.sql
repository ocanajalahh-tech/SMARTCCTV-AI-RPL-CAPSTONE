CREATE TABLE IF NOT EXISTS capstone_dcu_report_v7 (
 id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL, request_key TEXT NOT NULL,
 payload_hash TEXT NOT NULL, ship TEXT NOT NULL, exam_date TEXT NOT NULL,
 location TEXT NOT NULL, source_name TEXT NOT NULL, created_at TEXT NOT NULL,
 UNIQUE(owner_id, request_key)
);
CREATE TABLE IF NOT EXISTS capstone_dcu_row_v7 (
 report_id TEXT NOT NULL REFERENCES capstone_dcu_report_v7(id) ON DELETE CASCADE,
 row_no INTEGER NOT NULL CHECK(row_no BETWEEN 1 AND 150),
 name TEXT NOT NULL, position TEXT NOT NULL, weight TEXT NOT NULL, temp TEXT NOT NULL,
 spo2 TEXT NOT NULL, bp TEXT NOT NULL, complaint TEXT NOT NULL, medicine TEXT NOT NULL,
 location TEXT NOT NULL, time TEXT NOT NULL, PRIMARY KEY(report_id,row_no)
);
CREATE INDEX IF NOT EXISTS capstone_dcu_owner_v7 ON capstone_dcu_report_v7(owner_id,created_at);
