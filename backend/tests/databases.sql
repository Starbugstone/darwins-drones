-- ReleaseTest makes a database of its own, so that it can start before the first migration.
GRANT ALL ON upgrades.* TO 'drones'@'%';
-- For CheckTest: someone added the user to the database, but ticked too little.
CREATE DATABASE too_few_rights;
GRANT SELECT ON `too\_few\_rights`.* TO 'drones'@'%';
