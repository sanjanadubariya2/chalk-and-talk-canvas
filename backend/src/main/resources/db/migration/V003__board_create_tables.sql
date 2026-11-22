-- board: board metadata and the current canvas document (database-design.md section 3.2).
-- Numbered V003 because it merges before the asset migration (section 4: numbers follow merge order).
-- board.thumbnail_asset_id is phase 2 (A3-T8) and is added together with the asset table.
CREATE TABLE board (
    id         uuid         PRIMARY KEY,
    owner_id   uuid         NOT NULL,
    title      varchar(200) NOT NULL,
    created_at timestamptz  NOT NULL DEFAULT now(),
    updated_at timestamptz  NOT NULL DEFAULT now(),
    deleted_at timestamptz  NULL,
    version    bigint       NOT NULL DEFAULT 0,
    CONSTRAINT fk_board_owner_id FOREIGN KEY (owner_id) REFERENCES app_user (id)
);

CREATE INDEX ix_board_owner_updated ON board (owner_id, updated_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE board_document (
    board_id       uuid        PRIMARY KEY,
    revision       bigint      NOT NULL DEFAULT 1,
    schema_version int         NOT NULL,
    content        jsonb       NOT NULL,
    content_bytes  int         NOT NULL,
    updated_at     timestamptz NOT NULL DEFAULT now(),
    updated_by     uuid        NOT NULL,
    CONSTRAINT fk_board_document_board_id FOREIGN KEY (board_id) REFERENCES board (id) ON DELETE CASCADE,
    CONSTRAINT fk_board_document_updated_by FOREIGN KEY (updated_by) REFERENCES app_user (id),
    CONSTRAINT ck_board_document_revision CHECK (revision >= 1),
    CONSTRAINT ck_board_document_content_bytes CHECK (content_bytes <= 5242880)
);
