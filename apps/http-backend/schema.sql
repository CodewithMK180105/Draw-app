CREATE TABLE IF NOT EXISTS km_accounts (
 id uuid PRIMARY KEY, email text UNIQUE NOT NULL, digest text NOT NULL
);
CREATE TABLE IF NOT EXISTS km_boards (
 id uuid PRIMARY KEY, owner uuid NOT NULL, title text NOT NULL,
 editor uuid DEFAULT gen_random_uuid(), viewer uuid DEFAULT gen_random_uuid(),
 scene jsonb NOT NULL DEFAULT '{}', files jsonb NOT NULL DEFAULT '{}',
 updated timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS km_google_accounts (id uuid PRIMARY KEY, subject text UNIQUE NOT NULL);
ALTER TABLE km_boards ADD COLUMN IF NOT EXISTS trashed_at timestamptz;
CREATE TABLE IF NOT EXISTS km_folders (
 id uuid PRIMARY KEY, member uuid NOT NULL, title text NOT NULL,
 parent uuid REFERENCES km_folders(id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS km_folder_tree ON km_folders(member,parent);
CREATE TABLE IF NOT EXISTS km_library (
 member uuid NOT NULL, board uuid REFERENCES km_boards(id) ON DELETE CASCADE,
 access_key uuid, opened timestamptz, folder uuid REFERENCES km_folders(id) ON DELETE SET NULL,
 tags text[] NOT NULL DEFAULT '{}', favorite boolean NOT NULL DEFAULT false,
 pinned boolean NOT NULL DEFAULT false, archived boolean NOT NULL DEFAULT false,
 PRIMARY KEY(member,board)
);
CREATE INDEX IF NOT EXISTS km_library_board ON km_library(board);
ALTER TABLE km_google_accounts ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE km_google_accounts ADD COLUMN IF NOT EXISTS display_name text;
ALTER TABLE km_google_accounts ADD COLUMN IF NOT EXISTS components jsonb NOT NULL DEFAULT '[]';
CREATE TABLE IF NOT EXISTS km_grants (
 board uuid REFERENCES km_boards(id) ON DELETE CASCADE, email text,
 permission text NOT NULL CHECK(permission IN ('viewer','commenter','editor')),
 PRIMARY KEY(board,email)
);
CREATE OR REPLACE VIEW km_direct AS
 SELECT g.board,a.id AS member,g.permission FROM km_grants g
 JOIN km_google_accounts a ON g.email=a.email;
CREATE TABLE IF NOT EXISTS km_posts (
 id uuid PRIMARY KEY, board uuid NOT NULL REFERENCES km_boards(id) ON DELETE CASCADE,
 page text NOT NULL, element text NOT NULL, author uuid NOT NULL, body text NOT NULL,
 parent uuid REFERENCES km_posts(id) ON DELETE CASCADE, mention uuid,
 resolved boolean NOT NULL DEFAULT false, created timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS km_post_list ON km_posts(board,page,created);
CREATE TABLE IF NOT EXISTS km_alerts (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, member uuid NOT NULL,
 post uuid NOT NULL REFERENCES km_posts(id) ON DELETE CASCADE, reason text NOT NULL
);
CREATE INDEX IF NOT EXISTS km_inbox ON km_alerts(member);
CREATE TABLE IF NOT EXISTS km_templates (
 id uuid PRIMARY KEY, member uuid NOT NULL REFERENCES km_google_accounts(id) ON DELETE CASCADE,
 title text NOT NULL, card jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS km_template_owner ON km_templates(member);
CREATE INDEX IF NOT EXISTS km_board_owner ON km_boards(owner,updated DESC);
ALTER TABLE km_boards ADD COLUMN IF NOT EXISTS page_title text NOT NULL DEFAULT 'Page 1';
ALTER TABLE km_boards ADD COLUMN IF NOT EXISTS navigation jsonb NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS km_pages (
 board uuid NOT NULL REFERENCES km_boards(id) ON DELETE CASCADE,
 id uuid NOT NULL, title text NOT NULL, created timestamptz NOT NULL DEFAULT now(),
 scene jsonb NOT NULL DEFAULT '{}', navigation jsonb NOT NULL DEFAULT '{}',
 PRIMARY KEY(board,id)
);
ALTER TABLE km_boards ADD COLUMN IF NOT EXISTS revision bigint NOT NULL DEFAULT 0;
ALTER TABLE km_pages ADD COLUMN IF NOT EXISTS revision bigint NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS km_versions (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 board uuid NOT NULL REFERENCES km_boards(id) ON DELETE CASCADE,
 page text NOT NULL, revision bigint NOT NULL, actor uuid NOT NULL,
 kind text NOT NULL, title text, payload jsonb, snapshot boolean NOT NULL DEFAULT false,
 operation uuid, created timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(board,page,actor,operation)
);
CREATE INDEX IF NOT EXISTS km_timeline ON km_versions(board,page,revision DESC,id DESC);
CREATE INDEX IF NOT EXISTS km_activity ON km_versions(board,id DESC);
