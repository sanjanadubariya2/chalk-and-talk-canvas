-- asset: uploaded files (database-design.md section 3.3). The bytes live behind the storage port
-- (ADR-007); storage_key points at them. Numbered V004: it merges after V003 (CR-A3-7).
-- storage_key is deliberately NOT unique: Copy board (sharing section 6) creates new asset rows that
-- point at the same stored object. The object is deleted only when no row with status <> 'DELETED'
-- still references its key.
CREATE TABLE asset (
    id                uuid         PRIMARY KEY,
    owner_id          uuid         NOT NULL,
    kind              varchar(20)  NOT NULL,
    mime_type         varchar(100) NOT NULL,
    byte_size         bigint       NOT NULL,
    sha256            char(64)     NOT NULL,
    storage_key       varchar(512) NOT NULL,
    original_filename varchar(255) NOT NULL,
    status            varchar(20)  NOT NULL,
    width             int          NULL,
    height            int          NULL,
    page_count        int          NULL,
    created_at        timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT fk_asset_owner_id FOREIGN KEY (owner_id) REFERENCES app_user (id),
    CONSTRAINT ck_asset_kind CHECK (kind IN ('IMAGE', 'PDF', 'MODEL_3D')),
    CONSTRAINT ck_asset_status CHECK (status IN ('PENDING', 'READY', 'FAILED', 'DELETED')),
    CONSTRAINT ck_asset_mime_type CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp',
        'image/gif', 'application/pdf', 'model/gltf-binary')),
    CONSTRAINT ck_asset_byte_size CHECK (byte_size > 0 AND byte_size <= CASE kind
        WHEN 'IMAGE' THEN 20971520 ELSE 52428800 END),
    CONSTRAINT ck_asset_sha256 CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT ck_asset_dimensions CHECK ((width IS NULL OR width > 0) AND (height IS NULL OR height > 0)),
    CONSTRAINT ck_asset_page_count CHECK (page_count IS NULL OR page_count > 0)
);

CREATE INDEX ix_asset_owner_created ON asset (owner_id, created_at DESC);
CREATE INDEX ix_asset_storage_key ON asset (storage_key);
