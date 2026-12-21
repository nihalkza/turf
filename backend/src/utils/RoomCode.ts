const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LEN = 6;
const CODE_REGEX = /^[A-HJ-NP-Z2-9]{6}$/;

/**
 * Generates a unique 6-character uppercase room code avoiding ambiguous characters.
 */
export function generateRoomCode(existingCodes?: Set<string>): string {
  for (let attempt = 0; attempt < 64; attempt++) {
    let code = '';
    for (let i = 0; i < CODE_LEN; i++) {
      code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    }
    if (!existingCodes || !existingCodes.has(code)) {
      return code;
    }
  }
  return Date.now().toString(36).toUpperCase().slice(-CODE_LEN).padStart(CODE_LEN, 'X');
}

/**
 * Normalizes and validates a user-supplied 6-character room code.
 */
export function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isValidRoomCode(code: string): boolean {
  return CODE_REGEX.test(code);
}
