-- Curriculum: course, course_unit, lesson, lesson_resource (database-design.md section 3.4,
-- API contract section 7, A3-T5). Numbered V007: the next free number in merge order (CR-A3-7);
-- V006 is board_share_link. The AI tables (CC-6) follow, because they reference lesson.
--
-- Positions are 0-based and dense per parent. The unique (parent, position) constraints are
-- DEFERRABLE INITIALLY DEFERRED, so a reorder or a compaction can rewrite positions in one
-- transaction and is only checked at commit.

CREATE TABLE course (
    id          uuid         PRIMARY KEY,
    owner_id    uuid         NOT NULL,
    title       varchar(200) NOT NULL,
    description text         NOT NULL DEFAULT '',
    subject     varchar(100) NULL,
    grade_level varchar(50)  NULL,
    created_at  timestamptz  NOT NULL DEFAULT now(),
    updated_at  timestamptz  NOT NULL DEFAULT now(),
    deleted_at  timestamptz  NULL,
    version     bigint       NOT NULL DEFAULT 0,
    CONSTRAINT fk_course_owner_id FOREIGN KEY (owner_id) REFERENCES app_user (id)
);

CREATE INDEX ix_course_owner_updated ON course (owner_id, updated_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE course_unit (
    id         uuid         PRIMARY KEY,
    course_id  uuid         NOT NULL,
    title      varchar(200) NOT NULL,
    position   int          NOT NULL,
    created_at timestamptz  NOT NULL DEFAULT now(),
    updated_at timestamptz  NOT NULL DEFAULT now(),
    version    bigint       NOT NULL DEFAULT 0,
    CONSTRAINT fk_course_unit_course_id FOREIGN KEY (course_id) REFERENCES course (id) ON DELETE CASCADE,
    CONSTRAINT ck_course_unit_position CHECK (position >= 0),
    CONSTRAINT ux_course_unit_course_position UNIQUE (course_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE lesson (
    id               uuid         PRIMARY KEY,
    unit_id          uuid         NOT NULL,
    title            varchar(200) NOT NULL,
    objectives       text         NOT NULL DEFAULT '',
    notes            text         NOT NULL DEFAULT '',
    duration_minutes int          NULL,
    position         int          NOT NULL,
    board_id         uuid         NULL,
    created_at       timestamptz  NOT NULL DEFAULT now(),
    updated_at       timestamptz  NOT NULL DEFAULT now(),
    version          bigint       NOT NULL DEFAULT 0,
    CONSTRAINT fk_lesson_unit_id FOREIGN KEY (unit_id) REFERENCES course_unit (id) ON DELETE CASCADE,
    CONSTRAINT fk_lesson_board_id FOREIGN KEY (board_id) REFERENCES board (id) ON DELETE SET NULL,
    CONSTRAINT ck_lesson_duration_minutes CHECK (duration_minutes > 0),
    CONSTRAINT ck_lesson_position CHECK (position >= 0),
    CONSTRAINT ux_lesson_unit_position UNIQUE (unit_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX ix_lesson_board_id ON lesson (board_id) WHERE board_id IS NOT NULL;

CREATE TABLE lesson_resource (
    id         uuid         PRIMARY KEY,
    lesson_id  uuid         NOT NULL,
    asset_id   uuid         NOT NULL,
    label      varchar(200) NOT NULL,
    position   int          NOT NULL,
    created_at timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT fk_lesson_resource_lesson_id FOREIGN KEY (lesson_id) REFERENCES lesson (id) ON DELETE CASCADE,
    CONSTRAINT fk_lesson_resource_asset_id FOREIGN KEY (asset_id) REFERENCES asset (id),
    CONSTRAINT ck_lesson_resource_position CHECK (position >= 0),
    CONSTRAINT ux_lesson_resource_lesson_position UNIQUE (lesson_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX ix_lesson_resource_asset_id ON lesson_resource (asset_id);
