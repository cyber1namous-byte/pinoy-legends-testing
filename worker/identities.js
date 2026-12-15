// Multi-provider identities. One internal account (users row) can own several linked sign-in providers.
// NOTE: `users.discord_id` is the legacy name of the internal account key. For accounts created with Discord it equals
// the Discord ID; for accounts created with another provider it is a generated "u<hex>" key. Every table that already
// references users(discord_id) (sessions, admins, ...) therefore keeps working unchanged.
// Testing environment: direct CREATE TABLE IF NOT EXISTS / INSERT OR IGNORE only, no migration files.
import {fail} from './auth.js';

export const PROVIDERS = ['discord', 'google', 'facebook'];
export const isDiscordId = id => /^\d{15,22}$/.test(String(id || ''));
export const newUserId = () => 'u' + crypto.randomUUID().replaceAll('-', '');

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS user_identities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(discord_id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK(provider IN('discord','google','facebook')),
    provider_user_id TEXT NOT NULL,
    email TEXT,
    email_verified INTEGER NOT NULL DEFAULT 0 CHECK(email_verified IN(0,1)),
    linked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE(provider, provider_user_id),
    UNIQUE(user_id, provider))`,
  `CREATE INDEX IF NOT EXISTS identities_user ON user_identities(user_id)`,
  // Register every existing Discord account as a Discord identity.
  `INSERT OR IGNORE INTO user_identities(user_id,provider,provider_user_id)
     SELECT discord_id,'discord',discord_id FROM users WHERE discord_id NOT GLOB '*[^0-9]*' AND length(discord_id) BETWEEN 15 AND 22`
];

// Runs once per Worker isolate, so the testing site works even if schema.sql was not re-run.
let ready = null;
export function ensureSchema(env) {
  if (!ready) ready = env.DB.batch(SCHEMA.map(s => env.DB.prepare(s))).catch(e => { ready = null; throw e; });
  return ready;
}

export async function findIdentity(env, provider, providerUserId) {
  return env.DB.prepare('SELECT user_id,provider,provider_user_id,email FROM user_identities WHERE provider=? AND provider_user_id=?').bind(provider, providerUserId).first();
}

// All identities of one account. Also registers the Discord identity of a Discord-created account that logged in
// after the table existed (the untouched Discord callback does not know about this table).
export async function loadIdentities(env, userId) {
  await ensureSchema(env);
  if (isDiscordId(userId)) await env.DB.prepare("INSERT OR IGNORE INTO user_identities(user_id,provider,provider_user_id) VALUES(?,'discord',?)").bind(userId, userId).run();
  const r = await env.DB.prepare('SELECT provider,provider_user_id,email,email_verified,linked_at FROM user_identities WHERE user_id=? ORDER BY linked_at,id').bind(userId).all();
  return r.results;
}

// Removes one linked provider. Lockout protection is enforced here, atomically, inside the database statement.
export async function unlinkIdentity(env, user, provider) {
  const userId = user.discord_id;
  const identities = await loadIdentities(env, userId);
  const target = identities.find(i => i.provider === provider);
  if (!target) fail(404, 'That sign-in method is not linked to your account.');
  if (identities.length <= 1) fail(409, 'This is your only sign-in method, so it cannot be unlinked. Link another one first.');
  const isAccountKey = provider === 'discord' && target.provider_user_id === userId;
  if (isAccountKey && (user.owner || user.admin_row)) fail(409, 'Owner and admin access is tied to Discord, so Discord cannot be unlinked from this account.');

  const guarded = env.DB.prepare('DELETE FROM user_identities WHERE user_id=? AND provider=? AND (SELECT COUNT(*) FROM user_identities WHERE user_id=?)>1').bind(userId, provider, userId);
  if (!isAccountKey) {
    const res = await guarded.run();
    if (!res.meta.changes) fail(409, 'This is your only sign-in method, so it cannot be unlinked.');
    return;
  }
  // Unlinking the Discord ID that is also this account's internal key: give the account a new key in the same
  // transaction so that the (unchanged) Discord login can never log that Discord user back into this account.
  const next = newUserId();
  const results = await env.DB.batch([
    env.DB.prepare('PRAGMA defer_foreign_keys=ON'),
    guarded,
    env.DB.prepare("UPDATE users SET discord_id=? WHERE discord_id=? AND NOT EXISTS(SELECT 1 FROM user_identities WHERE provider='discord' AND provider_user_id=?)").bind(next, userId, userId),
    env.DB.prepare('UPDATE sessions SET discord_id=? WHERE discord_id=? AND EXISTS(SELECT 1 FROM users WHERE discord_id=?)').bind(next, userId, next),
    env.DB.prepare('UPDATE user_identities SET user_id=? WHERE user_id=? AND EXISTS(SELECT 1 FROM users WHERE discord_id=?)').bind(next, userId, next)
  ]);
  if (!results[1].meta.changes) fail(409, 'This is your only sign-in method, so it cannot be unlinked.');
}
