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
CREATE TRIGGER IF NOT EXISTS no_overlap_edit BEFORE UPDATE ON lessons
WHEN EXISTS(SELECT 1 FROM lessons WHERE id<>OLD.id AND room=NEW.room AND day=NEW.day
            AND start<NEW.end AND end>NEW.start)
BEGIN SELECT RAISE(ABORT, 'overlap'); END;
