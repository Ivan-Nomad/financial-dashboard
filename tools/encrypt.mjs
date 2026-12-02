// Encrypts finance/data/data.json into data.enc (the public site publishes only the encrypted file).
// Password is read from the FINANCE_PW env var or from ~/.claude/finance_password (never printed).
import { webcrypto as crypto } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = process.argv[2] || join(here, '..', '..', 'data', 'data.json');
const dst = process.argv[3] || join(here, '..', 'data.enc');
const pwFile = join(homedir(), '.claude/finance_password');
let pw = process.env.FINANCE_PW || (existsSync(pwFile) ? readFileSync(pwFile, 'utf8').replace(/\r?\n$/, '') : '');
if (!pw) { console.error('Нет пароля: создайте файл ~/.claude/finance_password'); process.exit(1); }

const b64 = (u8) => Buffer.from(u8).toString('base64');
const iter = 600000;
const salt = crypto.getRandomValues(new Uint8Array(16));
const iv = crypto.getRandomValues(new Uint8Array(12));
const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
const plain = readFileSync(src);
const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
writeFileSync(dst, JSON.stringify({ v: 1, iter, salt: b64(salt), iv: b64(iv), ct: b64(ct) }));
console.log('OK: data.enc обновлён, ' + ct.length + ' байт');
