-- Users: a = list owner, b = viewer, c = editor, d = admin, e = stranger, f = pending invitee.
-- "works" lines are requests the web and Android clients send today. "closed" lines are the holes.
\set QUIET on
CREATE SCHEMA t;
CREATE TABLE t.results (n serial, label text, ok boolean, got text);

-- Runs one statement as a user, like PostgREST does. Returns the row count or the error code.
CREATE FUNCTION t.run(who text, stmt text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n bigint; uid text; r text;
BEGIN
  uid := CASE WHEN length(who) = 1 THEN repeat(who, 8) || '-0000-4000-8000-000000000000' ELSE '' END;
  r := CASE who WHEN 'anon' THEN 'anon' WHEN 'service' THEN 'service_role' ELSE 'authenticated' END;
  -- user_owns_list() and friends leave row_security off until the transaction ends; every real request is a new one.
  PERFORM set_config('row_security', 'on', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', r)::text, true);
  BEGIN
    PERFORM set_config('role', r, true);
    EXECUTE stmt;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN OTHERS THEN
    RETURN SQLSTATE;
  END;
  PERFORM set_config('role', 'postgres', true);
  RETURN n::text;
END $$;
CREATE FUNCTION t.want(label text, expected text, got text) RETURNS void LANGUAGE sql AS
  $$ INSERT INTO t.results (label, ok, got) VALUES (label, got = expected, got) $$;
\o /dev/null

INSERT INTO auth.users SELECT (repeat(x, 8) || '-0000-4000-8000-000000000000')::uuid, x || '@example.test'
  FROM unnest(ARRAY['a','b','c','d','e','f']) x;
SELECT t.want('works: profile upsert on sign-in (' || x || ')', '1', t.run(x, format(
  $q$INSERT INTO user_profiles (id, email, full_name) VALUES ('%s-0000-4000-8000-000000000000', '%s@example.test', 'n')
     ON CONFLICT (id) DO UPDATE SET email = excluded.email, full_name = excluded.full_name$q$, repeat(x, 8), x)))
  FROM unnest(ARRAY['a','b','c','d','e','f']) x;

SELECT t.want('works: owner creates a list', '1', t.run('a', $q$INSERT INTO lists (id, name, color, "textColor", position, user_id, owner_id)
  VALUES ('11111111-0000-4000-8000-000000000000', 'L', 'c', 't', 0, 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000000')$q$));
SELECT t.want('works: stranger creates own list', '1', t.run('e', $q$INSERT INTO lists (id, name, color, "textColor", position, user_id, owner_id)
  VALUES ('22222222-0000-4000-8000-000000000000', 'E', 'c', 't', 0, 'eeeeeeee-0000-4000-8000-000000000000', 'eeeeeeee-0000-4000-8000-000000000000')$q$));
SELECT t.want('works: owner invites (' || x || ')', '1', t.run('a', format($q$INSERT INTO list_collaborators (list_id, user_id, role, invited_by, status)
  VALUES ('11111111-0000-4000-8000-000000000000', '%s-0000-4000-8000-000000000000', '%s', 'aaaaaaaa-0000-4000-8000-000000000000', 'pending')$q$, repeat(x, 8), r)))
  FROM (VALUES ('b','view'),('c','edit'),('d','admin'),('f','view')) v(x, r);
SELECT t.want('works: invitee sees the list name', '1', t.run('b', 'SELECT 1 FROM lists'));
SELECT t.want('works: invitee accepts (' || x || ')', '1', t.run(x, $q$UPDATE list_collaborators SET status = 'accepted' WHERE user_id = auth.uid()$q$))
  FROM unnest(ARRAY['b','c','d']) x;
SELECT t.want('works: invitee declines', '1', t.run('f', $q$UPDATE list_collaborators SET status = 'declined' WHERE user_id = auth.uid()$q$));
SELECT t.want('works: owner invites again after a decline', '1', t.run('a', $q$UPDATE list_collaborators SET status = 'pending', role = 'edit', invited_by = auth.uid()
  WHERE user_id = 'ffffffff-0000-4000-8000-000000000000'$q$));
SELECT t.want('works: owner changes a role and back', '1', t.run('a', $q$UPDATE list_collaborators SET role = 'edit' WHERE user_id = 'bbbbbbbb-0000-4000-8000-000000000000' RETURNING *$q$));
SELECT t.want('works: owner changes a role and back (2)', '1', t.run('a', $q$UPDATE list_collaborators SET role = 'view' WHERE user_id = 'bbbbbbbb-0000-4000-8000-000000000000'$q$));
SELECT t.want('works: owner sees collaborators and profiles', '4', t.run('a', 'SELECT 1 FROM list_collaborators c JOIN user_profiles p ON p.id = c.user_id'));

SELECT t.want('works: owner adds a task', '1', t.run('a', $q$INSERT INTO tasks (id, user_id, list_id, title, due_date) VALUES ('33333333-0000-4000-8000-000000000000', auth.uid(), '11111111-0000-4000-8000-000000000000', 'T', '2026-01-01')
  ON CONFLICT (id) DO UPDATE SET title = excluded.title$q$));
SELECT t.want('works: editor and admin add tasks (' || x || ')', '1', t.run(x, $q$INSERT INTO tasks (user_id, list_id, title, due_date) VALUES (auth.uid(), '11111111-0000-4000-8000-000000000000', 'T2', '2026-01-01') RETURNING *$q$))
  FROM unnest(ARRAY['c','d']) x;
SELECT t.want('works: editor upserts the owner''s task', '1', t.run('c', $q$INSERT INTO tasks (id, user_id, list_id, title, due_date) VALUES ('33333333-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000000', '11111111-0000-4000-8000-000000000000', 'T3', '2026-01-01')
  ON CONFLICT (id) DO UPDATE SET title = excluded.title, user_id = excluded.user_id, list_id = excluded.list_id$q$));
SELECT t.want('works: editor marks a task done', '1', t.run('c', $q$SELECT merge_task_completion('33333333-0000-4000-8000-000000000000', '2026-01-01', auth.uid(), true)$q$));
SELECT t.want('works: owner unmarks and marks', '1', t.run('a', $q$SELECT merge_task_completion('33333333-0000-4000-8000-000000000000', '2026-01-01', auth.uid(), true)$q$));
SELECT t.want('works: viewer reads tasks', '3', t.run('b', 'SELECT 1 FROM tasks'));
SELECT t.want('works: stranger reads no tasks', '0', t.run('e', 'SELECT 1 FROM tasks'));
SELECT t.want('works: owner moves a task to another own list', '1', t.run('a', $q$WITH l AS (INSERT INTO lists (id, name, color, "textColor", user_id, owner_id) VALUES ('44444444-0000-4000-8000-000000000000', 'L2', 'c', 't', auth.uid(), auth.uid()) RETURNING id) SELECT 1 FROM l$q$));
SELECT t.want('works: owner moves a task to another own list (2)', '1', t.run('a', $q$UPDATE tasks SET list_id = '44444444-0000-4000-8000-000000000000' WHERE id = '33333333-0000-4000-8000-000000000000'$q$));
SELECT t.want('works: owner moves it back', '1', t.run('a', $q$UPDATE tasks SET list_id = '11111111-0000-4000-8000-000000000000' WHERE id = '33333333-0000-4000-8000-000000000000'$q$));

SELECT t.want('works: owner renames a list', '1', t.run('a', $q$UPDATE lists SET name = 'L-a', user_id = auth.uid(), owner_id = auth.uid() WHERE id = '11111111-0000-4000-8000-000000000000' RETURNING *$q$));
SELECT t.want('works: owner reorders lists (upsert)', '2', t.run('a', $q$INSERT INTO lists (id, name, color, "textColor", position, user_id, owner_id)
  VALUES ('11111111-0000-4000-8000-000000000000', 'L-a', 'c', 't', 1, auth.uid(), auth.uid()), ('44444444-0000-4000-8000-000000000000', 'L2', 'c', 't', 0, auth.uid(), auth.uid())
  ON CONFLICT (id) DO UPDATE SET name = excluded.name, position = excluded.position, user_id = excluded.user_id, owner_id = excluded.owner_id$q$));
-- The clients send user_id = current user for shared lists too: must succeed and keep the owner.
SELECT t.want('works: editor renames a shared list', '1', t.run('c', $q$UPDATE lists SET name = 'L-c', user_id = auth.uid(), owner_id = 'aaaaaaaa-0000-4000-8000-000000000000' WHERE id = '11111111-0000-4000-8000-000000000000'$q$));
SELECT t.want('works: the new name is saved', 'L-c', (SELECT name FROM lists WHERE id = '11111111-0000-4000-8000-000000000000'));
SELECT t.want('closed: editor becomes owner by renaming', 'aaaaaaaa', (SELECT left(user_id::text, 8) FROM lists WHERE id = '11111111-0000-4000-8000-000000000000'));
UPDATE lists SET user_id = 'aaaaaaaa-0000-4000-8000-000000000000', owner_id = 'aaaaaaaa-0000-4000-8000-000000000000' WHERE id = '11111111-0000-4000-8000-000000000000';
SELECT t.want('works: editor reorders lists (upsert)', '1', t.run('c', $q$INSERT INTO lists (id, name, color, "textColor", position, user_id, owner_id)
  VALUES ('11111111-0000-4000-8000-000000000000', 'L-c', 'c', 't', 5, auth.uid(), 'aaaaaaaa-0000-4000-8000-000000000000')
  ON CONFLICT (id) DO UPDATE SET position = excluded.position, user_id = excluded.user_id, owner_id = excluded.owner_id$q$));
SELECT t.want('closed: editor becomes owner by reordering', 'aaaaaaaa', (SELECT left(user_id::text, 8) FROM lists WHERE id = '11111111-0000-4000-8000-000000000000'));
UPDATE lists SET user_id = 'aaaaaaaa-0000-4000-8000-000000000000', owner_id = 'aaaaaaaa-0000-4000-8000-000000000000' WHERE id = '11111111-0000-4000-8000-000000000000';

SELECT t.want('closed: viewer raises own role', '42501', t.run('b', $q$UPDATE list_collaborators SET role = 'edit' WHERE user_id = auth.uid()$q$));
UPDATE list_collaborators SET role = 'view' WHERE user_id = 'bbbbbbbb-0000-4000-8000-000000000000';
SELECT t.want('closed: viewer adds a task', '42501', t.run('b', $q$INSERT INTO tasks (user_id, list_id, title, due_date) VALUES (auth.uid(), '11111111-0000-4000-8000-000000000000', 'X', '2026-01-01')$q$));
SELECT t.want('closed: stranger adds a task by list id', '42501', t.run('e', $q$INSERT INTO tasks (user_id, list_id, title, due_date) VALUES (auth.uid(), '11111111-0000-4000-8000-000000000000', 'X', '2026-01-01')$q$));
SELECT t.want('works: stranger adds self to own list', '1', t.run('e', $q$INSERT INTO list_collaborators (list_id, user_id, role, invited_by) VALUES ('22222222-0000-4000-8000-000000000000', auth.uid(), 'edit', auth.uid())$q$));
SELECT t.want('closed: stranger moves own row to a foreign list', '42501', t.run('e', $q$UPDATE list_collaborators SET list_id = '11111111-0000-4000-8000-000000000000' WHERE user_id = auth.uid()$q$));
SELECT t.want('works: owner adds a person', '1', t.run('e', $q$INSERT INTO list_collaborators (list_id, user_id, role, invited_by, status) VALUES ('22222222-0000-4000-8000-000000000000', 'dddddddd-0000-4000-8000-000000000000', 'edit', auth.uid(), 'accepted')$q$));
SELECT t.want('closed: that person is already accepted', 'pending', (SELECT status FROM list_collaborators WHERE list_id = '22222222-0000-4000-8000-000000000000' AND user_id = 'dddddddd-0000-4000-8000-000000000000'));
UPDATE list_collaborators SET status = 'pending' WHERE list_id = '22222222-0000-4000-8000-000000000000';
SELECT t.want('closed: owner accepts for the invited person', '42501', t.run('e', $q$UPDATE list_collaborators SET status = 'accepted' WHERE user_id = 'dddddddd-0000-4000-8000-000000000000'$q$));

SELECT t.want('closed: premium without sign-in', '42501', t.run('anon', $q$SELECT grant_premium_play_lifetime('eeeeeeee-0000-4000-8000-000000000000')$q$));
SELECT t.want('closed: premium for self', '42501', t.run('e', $q$SELECT grant_premium_play_lifetime(auth.uid())$q$));
SELECT t.want('works: verify_play_purchase grants premium', '1', t.run('service', $q$SELECT grant_premium_play_lifetime('aaaaaaaa-0000-4000-8000-000000000000')$q$));

SELECT t.want('works: home order, habit display and account settings', '4', t.run('a', $q$INSERT INTO home_preferences (user_id, key, value)
  VALUES (auth.uid(), 'order', '["list:x"]'), (auth.uid(), 'habit:x', '{"view":"Weekly"}'), (auth.uid(), 'setting:accent', '"green"'), (auth.uid(), 'setting:unified', 'false')
  ON CONFLICT (user_id, key) DO UPDATE SET value = excluded.value$q$));
SELECT t.want('closed: settings row with an object', '23514', t.run('a', $q$INSERT INTO home_preferences VALUES (auth.uid(), 'setting:x', '{}')$q$));
SELECT t.want('closed: unknown preference key', '23514', t.run('a', $q$INSERT INTO home_preferences VALUES (auth.uid(), 'other', '"x"')$q$));
SELECT t.want('closed: foreign settings', '0', t.run('e', 'SELECT 1 FROM home_preferences'));

SELECT t.want('works: avatar upload with upsert', '1', t.run('a', $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('avatars', auth.uid() || '/a.webp') ON CONFLICT (bucket_id, name) DO UPDATE SET name = excluded.name RETURNING *$q$));
SELECT t.want('works: avatar upload again', '1', t.run('a', $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('avatars', auth.uid() || '/a.webp') ON CONFLICT (bucket_id, name) DO UPDATE SET name = excluded.name RETURNING *$q$));
SELECT t.want('works: task image upload', '1', t.run('a', $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('task-images', auth.uid() || '/tasks/i.webp') RETURNING *$q$));
SELECT t.want('closed: upload into a foreign folder', '42501', t.run('e', $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('task-images', 'aaaaaaaa-0000-4000-8000-000000000000/tasks/x.webp')$q$));
SELECT t.want('closed: listing avatars without sign-in', '0', t.run('anon', 'SELECT 1 FROM storage.objects'));
SELECT t.want('closed: no size limit in buckets', '0', (SELECT count(*)::text FROM storage.buckets WHERE file_size_limit IS NULL OR allowed_mime_types IS NULL));

SELECT t.want('works: collaborator leaves the list', '1', t.run('b', $q$DELETE FROM list_collaborators WHERE list_id = '11111111-0000-4000-8000-000000000000' AND user_id = auth.uid()$q$));
SELECT t.want('works: owner removes a collaborator', '1', t.run('a', $q$DELETE FROM list_collaborators WHERE user_id = 'cccccccc-0000-4000-8000-000000000000'$q$));
SELECT t.want('works: editor of nothing cannot see the list', '0', t.run('c', 'SELECT 1 FROM lists'));
SELECT t.want('works: owner deletes a list', '1', t.run('a', $q$DELETE FROM lists WHERE id = '11111111-0000-4000-8000-000000000000'$q$));
SELECT t.want('works: service_role changes anything', '1', t.run('service', $q$UPDATE lists SET user_id = 'aaaaaaaa-0000-4000-8000-000000000000' WHERE id = '22222222-0000-4000-8000-000000000000'$q$));

-- Games of the ChGK player: one shared list, open without sign-in.
SELECT t.want('works: anyone adds a game (' || x || ')', '1', t.run(x, $q$INSERT INTO chgk_games (title, questions, data) VALUES ('G', 1, '{"info":{},"questions":[]}') RETURNING id, updated_at$q$))
  FROM unnest(ARRAY['anon','a']) x;
SELECT t.want('works: anyone reads games', '2', t.run('anon', 'SELECT 1 FROM chgk_games WHERE NOT hidden'));
SELECT t.want('works: anyone changes games', '2', t.run('anon', $q$UPDATE chgk_games SET title = 'G2', data = '{"info":{},"questions":[{}]}' WHERE NOT hidden RETURNING id, updated_at$q$));
SELECT t.want('works: anyone hides games', '2', t.run('anon', 'UPDATE chgk_games SET hidden = true'));
SELECT t.want('closed: deleting games', '42501', t.run('anon', 'DELETE FROM chgk_games'));
SELECT t.want('closed: own change time', '42501', t.run('anon', 'UPDATE chgk_games SET updated_at = now()'));
SELECT t.want('closed: not a game', '23514', t.run('anon', $q$INSERT INTO chgk_games (data) VALUES ('{"a":1}')$q$));
SELECT t.want('closed: huge game', '23514', t.run('anon', $q$INSERT INTO chgk_games (data) VALUES (jsonb_build_object('info', '{}'::jsonb, 'questions', jsonb_build_array(repeat('x', 5300000))))$q$));
SELECT t.want('works: games up to the limit', '298', t.run('anon', $q$INSERT INTO chgk_games (data) SELECT '{"info":{},"questions":[]}' FROM generate_series(1, 298)$q$));
SELECT t.want('closed: endless games', '54000', t.run('anon', $q$INSERT INTO chgk_games (data) VALUES ('{"info":{},"questions":[]}')$q$));

\o
SELECT 'FAIL ' || label || ' (got ' || coalesce(got, 'null') || ')' FROM t.results WHERE ok IS NOT TRUE ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' of ' || count(*) || ' passed' FROM t.results;
SELECT count(*) FILTER (WHERE ok IS NOT TRUE) > 0 AS failed FROM t.results \gset
\if :failed
  SELECT 1 / 0;
\endif
