// Signed manifests contain an appended build-lock digest; it is not release copy.
export function normalizeReleaseNotes(notes){
 if(typeof notes!=='string')throw Error('Missing Swedish release notes');
 return notes.replace(/\s+Npm lock SHA-256 [a-f0-9]{64}\.\s*$/i,'').replace(/\s+/g,' ').trim();
}
export function requireFreshReleaseNotes(previous,candidate){
 const old=normalizeReleaseNotes(previous),next=normalizeReleaseNotes(candidate);
 if(old.length<12||next.length<12)throw Error('Missing reviewed Swedish release notes');
 if(old===next)throw Error('Stale Swedish release notes: update docs/next-release-notes-sv.txt before publishing');
 return next;
}
