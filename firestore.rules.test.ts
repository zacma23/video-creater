/**
 * Security Rules Verification Contract — Zacma AI Video Studio
 * Documents the 12 adversarial payloads specified in security_spec.md.
 * Run with @firebase/rules-unit-testing against a local Firestore emulator.
 */

export const DIRTY_DOZEN_CASES = [
  { name: 'Self-promotion on user signup', path: 'users/u1', expect: 'PERMISSION_DENIED' },
  { name: 'Shadow field injection on project create', path: 'projects/p1', expect: 'PERMISSION_DENIED' },
  { name: 'Spoofed project ownership on create', path: 'projects/p1', expect: 'PERMISSION_DENIED' },
  { name: 'Unverified admin email spoof', path: 'providerConfigs/gemini', expect: 'PERMISSION_DENIED' },
  { name: 'Cross-user PII read', path: 'users/victim-uid', expect: 'PERMISSION_DENIED' },
  { name: 'Blank list query scraping', path: 'projects', expect: 'PERMISSION_DENIED' },
  { name: 'Owner tampering on project update', path: 'projects/p1', expect: 'PERMISSION_DENIED' },
  { name: 'Credit inflation on user update', path: 'users/u1', expect: 'PERMISSION_DENIED' },
  { name: 'Oversized ID poisoning', path: 'projects/' + 'a'.repeat(200), expect: 'PERMISSION_DENIED' },
  { name: 'Value poisoning on storyboard update', path: 'projects/p1', expect: 'PERMISSION_DENIED' },
  { name: 'Orphaned asset write', path: 'projects/nonexistent/assets/a1', expect: 'PERMISSION_DENIED' },
  { name: 'Fake client timestamp', path: 'projects/p2', expect: 'PERMISSION_DENIED' },
] as const;
