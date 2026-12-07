-- AI assistant: conversations, messages and daily usage (database-design.md section 3.5 with the
-- CC-6 additions; AI contract revision 4 section 12; A3-T7). Numbered V009 (contract-change PR
-- #87): after curriculum (V007), because ai_conversation.lesson_id references lesson, and after the
-- board thumbnail columns (V008).

CREATE TABLE ai_conversation (
    id         uuid         PRIMARY KEY,
    owner_id   uuid         NOT NULL,
    board_id   uuid         NULL,
    lesson_id  uuid         NULL,
    title      varchar(200) NOT NULL,
    -- true while the title is the server's default, which the first message may replace; false
    -- once the teacher gave one (an explicit "New conversation" included) or it was derived.
    title_is_default boolean NOT NULL DEFAULT false,
    created_at timestamptz  NOT NULL DEFAULT now(),
    updated_at timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT fk_ai_conversation_owner_id FOREIGN KEY (owner_id) REFERENCES app_user (id),
    CONSTRAINT fk_ai_conversation_board_id FOREIGN KEY (board_id) REFERENCES board (id) ON DELETE SET NULL,
    CONSTRAINT fk_ai_conversation_lesson_id FOREIGN KEY (lesson_id) REFERENCES lesson (id) ON DELETE SET NULL
);

CREATE INDEX ix_ai_conversation_owner_updated ON ai_conversation (owner_id, updated_at DESC);
CREATE INDEX ix_ai_conversation_owner_board ON ai_conversation (owner_id, board_id);
CREATE INDEX ix_ai_conversation_lesson_id ON ai_conversation (lesson_id) WHERE lesson_id IS NOT NULL;
CREATE INDEX ix_ai_conversation_board_id ON ai_conversation (board_id) WHERE board_id IS NOT NULL;

CREATE TABLE ai_message (
    id               uuid         PRIMARY KEY,
    conversation_id  uuid         NOT NULL,
    role             varchar(20)  NOT NULL,
    content          jsonb        NOT NULL DEFAULT '[]'::jsonb,
    status           varchar(20)  NOT NULL,
    intent           varchar(30)  NULL,
    context          jsonb        NULL,
    error_code       varchar(50)  NULL,
    finish_reason    varchar(20)  NULL,
    context_revision bigint       NULL,
    provider         varchar(50)  NULL,
    model            varchar(100) NULL,
    input_tokens     int          NULL,
    output_tokens    int          NULL,
    created_at       timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT fk_ai_message_conversation_id FOREIGN KEY (conversation_id) REFERENCES ai_conversation (id) ON DELETE CASCADE,
    CONSTRAINT ck_ai_message_role CHECK (role IN ('USER', 'ASSISTANT')),
    CONSTRAINT ck_ai_message_status CHECK (status IN ('COMPLETE', 'STREAMING', 'FAILED', 'CANCELLED')),
    CONSTRAINT ck_ai_message_intent CHECK (intent IN ('EXPLAIN', 'WORKED_EXAMPLE', 'PRACTICE_QUESTIONS',
        'LESSON_NOTES', 'GENERAL', 'SUMMARIZE', 'WORKSHEET', 'MIND_MAP', 'TABLE')),
    CONSTRAINT ck_ai_message_finish_reason CHECK (finish_reason IN ('END_TURN', 'MAX_TOKENS')),
    CONSTRAINT ck_ai_message_tokens CHECK (coalesce(input_tokens, 0) >= 0 AND coalesce(output_tokens, 0) >= 0)
);

CREATE INDEX ix_ai_message_conversation_created ON ai_message (conversation_id, created_at);
-- One stream per conversation (contract section 6.3, CC-6 (d)); also serves the stale-stream cleanup.
CREATE UNIQUE INDEX ux_ai_message_one_streaming ON ai_message (conversation_id) WHERE status = 'STREAMING';

-- Token usage per user and UTC day. No FK to conversations: deleting one keeps usage (CR-A6-7).
CREATE TABLE ai_usage_daily (
    owner_id      uuid   NOT NULL,
    usage_date    date   NOT NULL,
    input_tokens  bigint NOT NULL DEFAULT 0,
    output_tokens bigint NOT NULL DEFAULT 0,
    request_count int    NOT NULL DEFAULT 0,
    CONSTRAINT pk_ai_usage_daily PRIMARY KEY (owner_id, usage_date),
    CONSTRAINT fk_ai_usage_daily_owner_id FOREIGN KEY (owner_id) REFERENCES app_user (id)
);

CREATE INDEX ix_ai_usage_daily_usage_date ON ai_usage_daily (usage_date);
