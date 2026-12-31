-- A second, empty database, so that ReleaseTest can start before the first migration.
CREATE DATABASE upgrades;
GRANT ALL ON upgrades.* TO 'drones'@'%';
