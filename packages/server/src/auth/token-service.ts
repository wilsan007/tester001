import { createHmac, timingSafeEqual } from 'node:crypto';
import { DomainError } from '@cep/shared';

export interface SessionClaims {
  userId: string;
  tenantId: string;
  role: string;
  /** Expiration, en secondes depuis l'époque Unix. */
  exp: number;
}

/**
 * Adaptateur d'authentification de développement.
 *
 * La cible de production est Supabase Auth (§7.1) : ce service isole la
 * vérification du jeton derrière une interface unique, de sorte que le
 * remplacement se limite à `verify()` et `issue()`.
 */
export class TokenService {
  constructor(
    private readonly secret: string,
    private readonly ttlSeconds: number,
  ) {}

  issue(claims: Omit<SessionClaims, 'exp'>): { token: string; expiresAt: string } {
    const exp = Math.floor(Date.now() / 1000) + this.ttlSeconds;
    const payload: SessionClaims = { ...claims, exp };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const signature = this.sign(encoded);
    return {
      token: `${encoded}.${signature}`,
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  }

  verify(token: string): SessionClaims {
    const [encoded, signature] = token.split('.');
    if (!encoded || !signature) throw new DomainError('ERR_UNAUTHENTICATED');

    const expected = this.sign(encoded);
    const provided = Buffer.from(signature);
    const reference = Buffer.from(expected);
    if (provided.length !== reference.length || !timingSafeEqual(provided, reference)) {
      throw new DomainError('ERR_UNAUTHENTICATED', { reason: 'Signature invalide' });
    }

    const claims = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionClaims;
    if (claims.exp * 1000 < Date.now()) {
      throw new DomainError('ERR_UNAUTHENTICATED', { reason: 'Jeton expiré' });
    }
    return claims;
  }

  private sign(encoded: string): string {
    return createHmac('sha256', this.secret).update(encoded).digest('base64url');
  }
}
