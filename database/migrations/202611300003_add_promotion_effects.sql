SET @add_promotion_effects = IF(
    EXISTS(
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = 'promotions' AND column_name = 'effects'
    ),
    'SELECT 1',
    'ALTER TABLE promotions ADD COLUMN effects JSON NULL AFTER media_frame'
);
PREPARE add_promotion_effects_statement FROM @add_promotion_effects;
EXECUTE add_promotion_effects_statement;
DEALLOCATE PREPARE add_promotion_effects_statement;
