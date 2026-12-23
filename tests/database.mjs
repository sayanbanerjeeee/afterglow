import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
const db = new PGlite({ extensions: { pgcrypto } });
const exec = (sql) => db.exec(sql);
const scalar = async (sql) => Object.values((await db.query(sql)).rows[0])[0];
try {
  await exec(`create role service_role bypassrls;create role authenticated;create role anon;create schema auth;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid stable language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function auth.jwt() returns jsonb stable language sql as $$ select jsonb_build_object('session_id',current_setting('request.jwt.claim.sid',true)) $$;
set request.jwt.claim.sid='${randomUUID()}';
grant usage on schema auth to authenticated;`);
  for (const file of readdirSync("supabase/migrations")
    .filter((s) => s.endsWith(".sql"))
    .sort())
    await exec(readFileSync("supabase/migrations/" + file, "utf8"));
  const [a, b, c, d, two, memory, album, letter] = Array.from(
    { length: 8 },
    () => randomUUID(),
  );
  await exec(`insert into couples(id) values('${two}')`);
  for (const [i, id] of [a, b, c, d].entries()) {
    await exec(
      `insert into auth.users values('${id}','${i}@example.test',now())`,
    );
    if (id === c)
      await exec(
        `insert into profiles values('${id}','${i}@example.test','Test ${i}');insert into couple_members(couple_id,user_id,slot) values('${two}','${id}',1)`,
      );
  }
  const provision = readFileSync("supabase/provision.sql", "utf8")
    .replace("sayan@example.invalid", "0@example.test")
    .replace("bhumika@example.invalid", "1@example.test");
  await exec(provision);
  await assert.rejects(exec(provision));
  const one = await scalar(
    `select couple_id from couple_members where user_id='${a}'`,
  );
  await exec(
    `insert into profiles values('${d}','3@example.test','Unassigned'); insert into drive_connections(couple_id,user_id,provider_account_id) values('${one}','${a}','private-drive')`,
  );
  assert.equal(
    await scalar(
      "select count(*)::int from pg_tables where schemaname='public' and rowsecurity",
    ),
    16,
  );
  assert.equal(
    await scalar(
      "select count(*)::int from pg_tables where schemaname='afterglow_private' and rowsecurity",
    ),
    2,
  );
  await assert.rejects(
    exec(
      `insert into couple_members(couple_id,user_id,slot) values('${one}','${d}',3)`,
    ),
  );
  const login = (id) =>
    exec(
      `reset role; set role authenticated;set request.jwt.claim.sub='${id}'`,
    );
  await exec("set role anon");
  await assert.rejects(exec("select * from memories"));
  await login(a);
  for (const table of ["pins", "unlocks"]) {
    await assert.rejects(exec("select * from afterglow_private." + table));
  }
  const count = (table) => scalar("select count(*)::int from " + table);
  assert.equal(await count("profiles"), 2);
  assert.equal(await count("drive_connections"), 1);
  await assert.rejects(
    exec("select sealed_credentials from drive_connections"),
  );
  await assert.rejects(exec("select * from drive_uploads"));
  await assert.rejects(
    exec("update memories set drive_file_id='unauthorised'"),
  );
  await assert.rejects(
    exec(
      `insert into memories(couple_id,title,capture_date,mime_type,width,height,drive_file_id) values ('${one}','Lake',current_date,'image/jpeg',10,10,'unauthorised')`,
    ),
  );

  await assert.rejects(exec("update profiles set email='x@y'"));
  await assert.rejects(exec("delete from couple_members"));
  await exec(`insert into memories(id,couple_id,title,capture_date,mime_type,width,height) values('${memory}','${one}','Lake',current_date,'image/jpeg',10,10);
insert into favourites(couple_id,memory_id) values('${one}','${memory}');
insert into memory_notes(couple_id,memory_id,body) values('${one}','${memory}','hello');
insert into letters(id,couple_id,recipient_id,title,body) values('${letter}','${one}','${b}','Title','Draft');
select save_album('${album}','Album','','${memory}',array['${memory}']::uuid[])`);
  for (const table of ["journal_entries", "special_dates", "timeline_events"])
    await exec(
      `insert into ${table}(couple_id,title,body,entry_date) values('${one}','Entry','Text',current_date)`,
    );
  await login(b);
  assert.equal(await count("drive_connections"), 0);
  assert.equal(await count("letters"), 0);
  assert.equal(await count("memories"), 1);
  assert.equal(await count("album_memories"), 1);
  assert.equal(await count("favourites"), 0);
  await exec("delete from memory_notes");
  assert.equal(await count("memory_notes"), 1);
  await assert.rejects(
    exec(
      `insert into favourites(couple_id,memory_id,user_id) values('${one}','${memory}','${a}')`,
    ),
  );
  await login(a);
  await exec(
    "update letters set is_draft=false,delivery_status='delivered',delivered_at=now()",
  );
  await assert.rejects(exec(`select read_letter('${letter}')`));
  await login(b);
  await exec(
    `select read_letter('${letter}'); update letters set body='forged'`,
  );
  assert.equal(await scalar("select body from letters"), "Draft");
  assert.equal(await scalar("select delivery_status from letters"), "read");
  await login(a);
  await exec(`select story_profile('Sayan','A note','${memory}','iso','2020-02-29','${memory}');
    update journal_entries set attachments=array['${memory}']::uuid[], mood='Happy';
    insert into letters(couple_id,recipient_id,title,body,is_draft,delivery_status,delivered_at)
    values('${one}','${b}','Future','Private',false,'delivered',now()+interval '1 day')`);
  const scheduled = await scalar("select id from letters where title='Future'");
  const pin = (op, value = "123456") =>
    scalar(`select vault_action('${album}','${op}','${value}')`);
  await exec(
    `reset role;update memories set drive_file_id='vault-photo' where id='${memory}';set role authenticated`,
  );
  await exec(`reset role;
 insert into soundtracks(couple_id,id,metadata) values('${one}','pal','{}');
 insert into soundtrack_cues(couple_id,memory_id,track_id,profile,method,start_seconds,end_seconds) values('${one}','${memory}','pal','{}','manual',42,60);
 set role authenticated`);
  assert.equal(await count("soundtrack_cues"), 1);
  await assert.rejects(exec("select * from soundtracks"));
  await assert.rejects(exec("delete from soundtrack_cues"));
  await login(c);
  assert.equal(await count("soundtrack_cues"), 0);
  await login(a);
  assert.equal(await pin("protect"), "ok");
  assert.equal(await count("soundtrack_cues"), 0);
  assert.equal(await scalar("select candidate_visible('vault-photo')"), false);
  await exec("update journal_entries set attachments='{}',body='Edited'");
  assert.equal(
    await scalar("select attachments[1] from journal_entries"),
    memory,
  );
  assert.equal(await scalar("select started::text from couples"), "2020-02-29");
  assert.equal(
    await scalar("select count(*)::int from vault_list() where unlocked"),
    0,
  );
  await assert.rejects(exec("select * from afterglow_private.pins"));
  assert.equal(await count("albums"), 0);
  assert.equal(await count("memories"), 0);
  assert.equal(await count("memory_notes"), 0);
  assert.equal(await count("favourites"), 0);
  await exec("delete from album_memories;delete from albums");
  assert.equal(await pin("unlock", "999999"), "Incorrect PIN.");
  assert.equal(await pin("unlock"), "ok");
  assert.equal(await count("memories"), 1);
  await login(b);
  assert.equal(await count("memories"), 0);
  assert.equal(await count("letters"), 1);
  await assert.rejects(exec(`select read_letter('${scheduled}')`));
  await exec(
    `reset role;update letters set delivered_at=now() where id='${scheduled}';set role authenticated;select read_letter('${scheduled}')`,
  );
  assert.equal(
    await scalar(
      `select read_at is not null from letters where id='${scheduled}'`,
    ),
    true,
  );
  await login(a);
  await exec(`set request.jwt.claim.sid='${randomUUID()}'`);
  assert.equal(await count("memories"), 0);
  assert.equal(await pin("unlock"), "ok");
  await exec(
    "reset role; update afterglow_private.unlocks set expires=now()-interval '1 minute';set role authenticated",
  );
  assert.equal(await pin("touch"), "expired");
  assert.equal(await count("memories"), 0);
  for (let i = 0; i < 5; i++)
    assert.equal(await pin("unlock", "000000"), "Incorrect PIN.");
  assert.match(await pin("unlock"), /Too many/);
  await exec(
    "reset role;update afterglow_private.pins set retry_at=now()-interval '1 minute';set role authenticated",
  );
  assert.equal(await pin("remove"), "ok");
  for (const id of [c, d]) {
    await login(id);
    for (const table of [
      "memories",
      "albums",
      "album_memories",
      "memory_notes",
      "letters",
      "special_dates",
      "timeline_events",
      "journal_entries",
      "favourites",
    ])
      assert.equal(await count(table), 0);
    await assert.rejects(
      exec(`insert into albums(couple_id,title) values('${one}','Bad')`),
    );
    await assert.rejects(
      exec(
        `select save_album(gen_random_uuid(),'Bad','','${memory}',array['${memory}']::uuid[])`,
      ),
    );
  }
  await exec(
    `reset role;update auth.users set email='changed@example.test' where id='${b}'`,
  );
  await login(b);
  assert.equal(await count("memories"), 0);
  await login(a);
  await exec("delete from memories");
  await exec("reset role");
  assert.equal(await count("soundtrack_cues"), 0);
  await login(a);
  for (const t of ["album_memories", "memory_notes", "favourites"])
    assert.equal(await count(t), 0);
  assert.equal(await scalar("select cover_id from albums"), null);
  assert.equal(
    await scalar("select cardinality(attachments) from journal_entries"),
    0,
  );
  console.log(
    "Migration, RLS, tenant isolation, scheduled delivery, PIN isolation, profiles, attachments, personal favourites and cascades passed.",
  );
} finally {
  await db.close();
}
