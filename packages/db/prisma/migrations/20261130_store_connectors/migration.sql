ALTER TABLE `store_integrations`
  ADD COLUMN `connectorEndpoint` VARCHAR(2048) NULL,
  ADD COLUMN `connectorSecret` TEXT NULL;
