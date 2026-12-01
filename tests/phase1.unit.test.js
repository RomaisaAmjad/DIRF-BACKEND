const { computeEntryHash, verifyChain, canonicalStringify } = require('../utils/hash-chain.util');
const { signConsentToken, verifyConsentToken } = require('../utils/consent-jwt.util');

describe('Phase 1 Unit Tests: Modules 1 & 3 Foundation', () => {
  describe('Module 3: Hash-Chain & Tamper-Evident Ledger', () => {
    test('canonicalStringify sorts keys recursively and deterministically', () => {
      const obj1 = { z: 1, a: 2, m: { y: 10, b: 20 } };
      const obj2 = { a: 2, z: 1, m: { b: 20, y: 10 } };
      expect(canonicalStringify(obj1)).toBe(canonicalStringify(obj2));
      expect(canonicalStringify(obj1)).toBe('{"a":2,"m":{"b":20,"y":10},"z":1}');
    });

    test('computeEntryHash produces a deterministic 64-char SHA-256 hex string', () => {
      const hash1 = computeEntryHash({
        action: 'consent.granted',
        entityType: 'ConsentRecord',
        entityId: '11111111-1111-1111-1111-111111111111',
        actorType: 'identity_subject',
        actorId: '22222222-2222-2222-2222-222222222222',
        details: { allowVoiceVerification: true, allowCommercialUse: false },
        previousHash: '0'.repeat(64),
      });

      const hash2 = computeEntryHash({
        action: 'consent.granted',
        entityType: 'ConsentRecord',
        entityId: '11111111-1111-1111-1111-111111111111',
        actorType: 'identity_subject',
        actorId: '22222222-2222-2222-2222-222222222222',
        details: { allowCommercialUse: false, allowVoiceVerification: true }, // reordered keys
        previousHash: '0'.repeat(64),
      });

      expect(hash1).toHaveLength(64);
      expect(hash1).toBe(hash2); // deterministic sorting
    });

    test('verifyChain validates an intact chain and detects tampering', () => {
      const genesisPrev = '0'.repeat(64);
      const log1Details = { status: 'granted' };
      const log1Hash = computeEntryHash({
        action: 'consent.granted',
        entityType: 'ConsentRecord',
        entityId: 'rec-1',
        actorType: 'user',
        actorId: 'user-1',
        details: log1Details,
        previousHash: genesisPrev,
      });

      const log1 = {
        id: 1,
        action: 'consent.granted',
        entityType: 'ConsentRecord',
        entityId: 'rec-1',
        actorType: 'user',
        actorId: 'user-1',
        details: log1Details,
        previousHash: genesisPrev,
        hash: log1Hash,
      };

      const log2Details = { status: 'revoked' };
      const log2Hash = computeEntryHash({
        action: 'consent.revoked',
        entityType: 'ConsentRecord',
        entityId: 'rec-1',
        actorType: 'user',
        actorId: 'user-1',
        details: log2Details,
        previousHash: log1Hash,
      });

      const log2 = {
        id: 2,
        action: 'consent.revoked',
        entityType: 'ConsentRecord',
        entityId: 'rec-1',
        actorType: 'user',
        actorId: 'user-1',
        details: log2Details,
        previousHash: log1Hash,
        hash: log2Hash,
      };

      // Valid chain
      const intact = verifyChain([log1, log2]);
      expect(intact.valid).toBe(true);

      const alternateGenesis = 'f'.repeat(64);
      const unrootedLog1 = {
        ...log1,
        previousHash: alternateGenesis,
        hash: computeEntryHash({
          action: log1.action,
          entityType: log1.entityType,
          entityId: log1.entityId,
          actorType: log1.actorType,
          actorId: log1.actorId,
          details: log1.details,
          previousHash: alternateGenesis,
        }),
      };
      const unrootedResult = verifyChain([unrootedLog1]);
      expect(unrootedResult.valid).toBe(false);
      expect(unrootedResult.brokenAtId).toBe(1);

      // Tampered chain (modifying log1 data without updating hash)
      const tamperedLog1 = { ...log1, details: { status: 'tampered-data' } };
      const tamperedResult = verifyChain([tamperedLog1, log2]);
      expect(tamperedResult.valid).toBe(false);
      expect(tamperedResult.brokenAtId).toBe(1);

      // Broken pointer (log2 pointing to wrong previousHash)
      const brokenPointerLog2 = { ...log2, previousHash: 'f'.repeat(64) };
      const brokenPointerResult = verifyChain([log1, brokenPointerLog2]);
      expect(brokenPointerResult.valid).toBe(false);
      expect(brokenPointerResult.brokenAtId).toBe(2);
    });
  });

  describe('Module 1: Consent JWT Token Signing', () => {
    test('signConsentToken generates valid JWT with jti and claims', () => {
      const subjectId = 'sub-uuid-123';
      const requestingAppId = 'app-uuid-456';
      const futureDate = new Date(Date.now() + 3600 * 1000).toISOString();

      const { token, jti } = signConsentToken({
        subjectId,
        requestingAppId,
        scope: 'voice_clone:verify',
        allowVoiceVerification: true,
        allowAiTraining: false,
        allowCommercialUse: true,
        expiresAt: futureDate,
      });

      expect(typeof token).toBe('string');
      expect(typeof jti).toBe('string');
      expect(jti.length).toBeGreaterThan(5);

      const decoded = verifyConsentToken(token);
      expect(decoded.sub).toBe(subjectId);
      expect(decoded.app).toBe(requestingAppId);
      expect(decoded.scope).toBe('voice_clone:verify');
      expect(decoded.allowVoiceVerification).toBe(true);
      expect(decoded.allowCommercialUse).toBe(true);
      expect(decoded.allowAiTraining).toBe(false);
      expect(decoded.jti).toBe(jti);
      expect(decoded.iss).toBe('aegis-dirf-gateway');
    });
  });
});
