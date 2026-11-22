-- identity: application users (database-design.md section 3.1).
CREATE TABLE app_user (
    id            uuid         PRIMARY KEY,
    email         varchar(320) NOT NULL,
    display_name  varchar(100) NOT NULL,
    password_hash varchar(255) NOT NULL,
    role          varchar(20)  NOT NULL DEFAULT 'TEACHER',
    status        varchar(20)  NOT NULL DEFAULT 'ACTIVE',
    created_at    timestamptz  NOT NULL DEFAULT now(),
    updated_at    timestamptz  NOT NULL DEFAULT now(),
    version       bigint       NOT NULL DEFAULT 0,
    CONSTRAINT ck_app_user_role CHECK (role IN ('TEACHER', 'ADMIN')),
    CONSTRAINT ck_app_user_status CHECK (status IN ('ACTIVE', 'DISABLED')),
    CONSTRAINT ck_app_user_email_lower CHECK (email = lower(email))
);

CREATE UNIQUE INDEX ux_app_user_email ON app_user (email);
