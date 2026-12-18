CREATE TABLE rooms (id TEXT PRIMARY KEY, temperature REAL NOT NULL);
CREATE TABLE lessons (
  room TEXT REFERENCES rooms(id),
  start INTEGER NOT NULL,
  finish INTEGER NOT NULL CHECK(finish > start),
  PRIMARY KEY(room, start)
);
-- Minutes after 09:00, one simulated morning
INSERT INTO rooms VALUES ('A101',18),('A102',17),('A103',18.5),('A104',19),('A105',18),('A106',17.5);
INSERT INTO lessons VALUES ('A101',0,45),('A101',60,105),('A102',30,90),
 ('A103',15,60),('A104',45,105),('A105',90,120);
