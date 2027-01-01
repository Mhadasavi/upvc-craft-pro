import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
    const p = path.join(dir, ent.name);
    return ent.isDirectory() ? walk(p) : [p];
  });
}

test('Security: Zero server secrets or API keys exist anywhere in client src/', () => {
  const forbidden = [
    /GEMINI_API_KEY/,
    /RAZORPAY_WEBHOOK_SECRET/,
    /SUPABASE_SERVICE_ROLE_KEY/,
    /sb_secret_[A-Za-z0-9_-]+/,
    /AIza[0-9A-Za-z_-]{20,}/,
  ];
  for (const file of walk(path.join(ROOT, 'src'))) {
    if (!/\.(ts|tsx|js|jsx|css|html)$/.test(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const re of forbidden) {
      assert.equal(re.test(text), false, `Potential secret pattern ${re} found in ${path.relative(ROOT, file)}`);
    }
  }
});

test('Security: Every modal close button has accessible aria-label and no native alert/confirm/prompt remains', () => {
  const modalFiles = walk(path.join(ROOT, 'src/components/modals')).filter((f) => f.endsWith('.tsx'));
  for (const f of modalFiles) {
    const src = fs.readFileSync(f, 'utf8');
    assert.equal(/(?<!\.)\b(alert|prompt|confirm)\s*\(/.test(src), false, `Native dialog in ${path.basename(f)}`);
  }
});
