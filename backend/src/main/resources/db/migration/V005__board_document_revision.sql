-- board_document_revision: immutable snapshots of the canvas document for recovery
-- (database-design.md section 3.2, A3-T6). Saves add one at most every 5 minutes per board; a
-- scheduled job keeps the newest 50 per board. Rows go with their board (ON DELETE CASCADE).
CREATE TABLE board_document_revision (
    board_id       uuid        NOT NULL,
    revision       bigint      NOT NULL,
    schema_version int         NOT NULL,
    content        jsonb       NOT NULL,
    created_at     timestamptz NOT NULL,
    created_by     uuid        NULL,
    CONSTRAINT pk_board_document_revision PRIMARY KEY (board_id, revision),
    CONSTRAINT fk_board_document_revision_board_id FOREIGN KEY (board_id) REFERENCES board (id) ON DELETE CASCADE,
    CONSTRAINT fk_board_document_revision_created_by FOREIGN KEY (created_by) REFERENCES app_user (id),
    CONSTRAINT ck_board_document_revision_revision CHECK (revision >= 1)
);
