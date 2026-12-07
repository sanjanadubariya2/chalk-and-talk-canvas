-- Board thumbnails (A3-T8; API contract section 4 "Thumbnails"; database-design.md section 3.2).
-- The client renders the thumbnail and uploads it; it is stored as an IMAGE asset owned by the
-- board owner. thumbnail_revision is the board revision it was rendered from, so a late upload
-- of an older revision cannot replace a newer thumbnail (409 STALE_THUMBNAIL).
ALTER TABLE board
    ADD COLUMN thumbnail_asset_id uuid   NULL,
    ADD COLUMN thumbnail_revision bigint NULL,
    ADD CONSTRAINT fk_board_thumbnail_asset_id
        FOREIGN KEY (thumbnail_asset_id) REFERENCES asset (id) ON DELETE SET NULL,
    ADD CONSTRAINT ck_board_thumbnail_revision
        CHECK (thumbnail_revision IS NULL OR thumbnail_revision >= 1);

CREATE INDEX ix_board_thumbnail_asset_id ON board (thumbnail_asset_id)
    WHERE thumbnail_asset_id IS NOT NULL;
