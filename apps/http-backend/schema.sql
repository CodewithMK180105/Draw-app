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
