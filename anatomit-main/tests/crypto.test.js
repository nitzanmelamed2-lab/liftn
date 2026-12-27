import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveRaw, importKey, encrypt, decrypt } from '../login/crypto.js';
test('הצפנה: נפתח בסיסמה הנכונה בלבד', async () => {
  const k = async p => importKey(await deriveRaw(p)), d = await encrypt(await k('סיסמה ארוכה לבדיקה'), 'שלום');
  assert.equal(await decrypt(await k(' סיסמה ארוכה לבדיקה '), d), 'שלום');
  await assert.rejects(async () => decrypt(await k('סיסמה אחרת לגמרי'), d));
});
