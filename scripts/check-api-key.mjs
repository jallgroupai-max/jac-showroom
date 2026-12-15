// Check de src/lib/api-key.ts: formato del token, hash y parseo del header.
// Uso: node scripts/check-api-key.mjs   (Node >= 23.6, importa .ts)
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { generateToken, hashToken, parseBearerToken, TOKEN_PATTERN } from "../src/lib/api-key.ts";

const seen = new Set();
for (let i = 0; i < 200; i++) {
  const { token, keyPrefix, tokenHash } = generateToken();
  assert.match(token, TOKEN_PATTERN, "el token generado cumple el formato");
  assert.equal(token.length, 4 + 8 + 1 + 43, "jsk_ + 8 hex + _ + 43 base64url");
  assert.match(keyPrefix, /^[0-9a-f]{8}$/);
  assert.ok(token.startsWith(`jsk_${keyPrefix}_`), "el prefijo visible va dentro del token");
  assert.match(tokenHash, /^[0-9a-f]{64}$/, "hash = sha256 hex (CHECK de la DB)");
  assert.equal(tokenHash, createHash("sha256").update(token).digest("hex"));
  assert.equal(hashToken(token), tokenHash);
  assert.ok(!tokenHash.includes(token.slice(13)), "el hash no contiene el secreto");
  assert.ok(!seen.has(token), "tokens únicos");
  seen.add(token);
  assert.equal(parseBearerToken(`Bearer ${token}`), token);
}

const { token } = generateToken();
for (const bad of [
  null,
  "",
  token, // sin "Bearer"
  `Basic ${token}`,
  `Bearer ${token} extra`,
  `Bearer ${token}x`, // secreto de 44
  `Bearer ${token.slice(0, -1)}`, // secreto de 42
  `Bearer ${token.replace("jsk_", "xsk_")}`,
  `Bearer ${token.replace(/^jsk_[0-9a-f]{8}/, "jsk_ABCDEF12")}`, // prefijo en mayúsculas
  `Bearer ${token.slice(0, -1)}+`, // carácter fuera de base64url
  "Bearer ",
]) {
  assert.equal(parseBearerToken(bad), null, `rechaza ${JSON.stringify(bad)}`);
}
assert.equal(parseBearerToken(`bearer ${token}`), token, "el esquema no distingue mayúsculas (RFC 7235)");
assert.notEqual(hashToken(token), hashToken(token + "a"));
console.log("check-api-key: OK");
