-- Prediction markets: play money (points) or real money (US cents from the
-- shared file-market wallet). Existing markets stay play money.
ALTER TABLE `prediction_markets` ADD COLUMN `currency` text DEFAULT 'play' NOT NULL;
CREATE INDEX IF NOT EXISTS `idx_prediction_markets_currency` ON `prediction_markets` (`currency`, `status`, `closes_at`);
