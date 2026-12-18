PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS metadata (
    id INTEGER PRIMARY KEY CHECK(id=1),
    revision INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('demo','live'))
);
CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY NOT NULL COLLATE NOCASE,
    building TEXT NOT NULL,
    floor INTEGER NOT NULL,
    temp REAL NOT NULL,
    acKw REAL NOT NULL,
    lightKw REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS lessons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room TEXT NOT NULL REFERENCES rooms(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    title TEXT NOT NULL,
    day INTEGER NOT NULL CHECK(day BETWEEN 1 AND 7),
    start INTEGER NOT NULL CHECK(start BETWEEN 0 AND 1439),
    end INTEGER NOT NULL CHECK(end > start AND end <= 1440)
);
CREATE INDEX IF NOT EXISTS lessons_by_room ON lessons(room,day,start);
CREATE TRIGGER IF NOT EXISTS no_overlap_add BEFORE INSERT ON lessons
WHEN EXISTS(SELECT 1 FROM lessons WHERE room=NEW.room AND day=NEW.day
            AND start<NEW.end AND end>NEW.start)
BEGIN SELECT RAISE(ABORT, 'overlap'); END;
CREATE TABLE IF NOT EXISTS policy (
    id INTEGER PRIMARY KEY CHECK(id=1),
    rules TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('power','heating')),
    status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','working','closed')),
    active INTEGER NOT NULL DEFAULT 1,
    opened TEXT NOT NULL,
    updated TEXT NOT NULL,
    day INTEGER NOT NULL,
    minute INTEGER NOT NULL,
    evidence TEXT NOT NULL,
    technician TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    notice INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS outstanding_incident ON tickets(room,kind) WHERE status <> 'closed';
CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket INTEGER NOT NULL REFERENCES tickets(id),
    payload TEXT NOT NULL,
    delivered INTEGER NOT NULL DEFAULT 0
);
CREATE TRIGGER IF NOT EXISTS no_overlap_edit BEFORE UPDATE ON lessons
WHEN EXISTS(SELECT 1 FROM lessons WHERE id<>OLD.id AND room=NEW.room AND day=NEW.day
            AND start<NEW.end AND end>NEW.start)
BEGIN SELECT RAISE(ABORT, 'overlap'); END;
