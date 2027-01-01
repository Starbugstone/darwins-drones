-- ReleaseTest, EmailsTest, PasswordsTest, OwnDataTest and EntriesTest each make a database of their own.
GRANT ALL ON upgrades.* TO 'drones'@'%';
GRANT ALL ON emails.* TO 'drones'@'%';
GRANT ALL ON passwords.* TO 'drones'@'%';
GRANT ALL ON own_data.* TO 'drones'@'%';
GRANT ALL ON entries.* TO 'drones'@'%';
-- For CheckTest: someone added the user to the database, but ticked too little.
CREATE DATABASE too_few_rights;
GRANT SELECT ON `too\_few\_rights`.* TO 'drones'@'%';
-- More users with the password of the first. One can also see the rights of others, one can't read, one has all
-- its rights through a role, and one is described at the end.
INSERT INTO mysql.global_priv SELECT Host, name, Priv FROM mysql.global_priv, (SELECT 'curious' AS name UNION SELECT 'blind' UNION SELECT 'by_role' UNION SELECT 'crowded') AS names WHERE User = 'drones';
FLUSH PRIVILEGES;
GRANT SELECT ON mysql.* TO 'curious'@'%';
GRANT SELECT ON `too\_few\_rights`.* TO 'curious'@'%';
GRANT INSERT ON `too\_few\_rights`.* TO 'blind'@'%';
CREATE DATABASE through_a_role;
CREATE ROLE builder;
GRANT ALL ON through_a_role.* TO builder;
GRANT builder TO 'by_role'@'%';
SET DEFAULT ROLE builder FOR 'by_role'@'%';
-- For OwnDataTest: a user who can have only one connection at a time.
GRANT ALL ON own_data.* TO 'crowded'@'%';
ALTER USER 'crowded'@'%' WITH MAX_USER_CONNECTIONS 1;
