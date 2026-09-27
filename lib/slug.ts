import crypto from 'crypto';

/**
 * Generate a random, cryptographically secure 12-character URL-friendly share slug
 */
export function generateShareSlug(): string {
  // Generates 6 random bytes = 12 hex characters
  return crypto.randomBytes(6).toString('hex');
}
