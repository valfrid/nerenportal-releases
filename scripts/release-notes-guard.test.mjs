import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeReleaseNotes,requireFreshReleaseNotes} from './release-notes-guard.mjs';
test('rejects repeated descriptions even with whitespace or changed lock digest',()=>{
 const old='Tidigare beskrivning. Npm lock SHA-256 '+'a'.repeat(64)+'.';
 for(const candidate of ['Tidigare beskrivning.',' Tidigare  beskrivning. ','Tidigare beskrivning. Npm lock SHA-256 '+'b'.repeat(64)+'.'])
  assert.throws(()=>requireFreshReleaseNotes(old,candidate),/Stale Swedish/);
 assert.equal(requireFreshReleaseNotes(old,'En ny beskrivning av e-post.'),'En ny beskrivning av e-post.');
 assert.throws(()=>requireFreshReleaseNotes(old,''),/Missing reviewed/);
 assert.equal(normalizeReleaseNotes(old),'Tidigare beskrivning.');
});
