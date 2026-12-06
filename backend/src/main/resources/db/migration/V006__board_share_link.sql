-- board_share_link: owner-managed, revocable view links (database-design.md section 3.2.1,
-- docs/api-contracts/sharing.md, ADR-019, A3-T9). Only SHA-256(token) is stored; the token itself
-- is shown once and never persisted. Numbered V006: the next free number in merge order (CR-A3-7).
CREATE TABLE board_share_link (
    id               uuid        PRIMARY KEY,
    board_id         uuid        NOT NULL,
    created_by       uuid        NOT NULL,
    token_hash       bytea       NOT NULL,
    created_at       timestamptz NOT NULL,
    expires_at       timestamptz NULL,
    revoked_at       timestamptz NULL,
    last_accessed_at timestamptz NULL,
    CONSTRAINT fk_board_share_link_board_id FOREIGN KEY (board_id) REFERENCES board (id) ON DELETE CASCADE,
    CONSTRAINT fk_board_share_link_created_by FOREIGN KEY (created_by) REFERENCES app_user (id),
    CONSTRAINT ck_board_share_link_token_hash CHECK (octet_length(token_hash) = 32),
    CONSTRAINT ck_board_share_link_expiry CHECK (expires_at IS NULL OR expires_at > created_at)
);

CREATE UNIQUE INDEX ux_board_share_link_token_hash ON board_share_link (token_hash);
CREATE INDEX ix_board_share_link_board_active ON board_share_link (board_id) WHERE revoked_at IS NULL;
