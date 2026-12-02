const DRAFT_PREFIX = 'herzberg_chat_draft_';
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours expiration

/**
 * Retrieves an existing draft from localStorage if valid and unexpired.
 * @param {string} token - The evaluation token for the organization.
 * @returns {object|null} - The draft object or null if none or expired.
 */
export function getDraft(token) {
  if (!token || typeof window === 'undefined') return null;

  try {
    const raw = localStorage.getItem(`${DRAFT_PREFIX}${token}`);
    if (!raw) return null;

    const draft = JSON.parse(raw);
    if (!draft || !Array.isArray(draft.messages) || draft.messages.length === 0) {
      clearDraft(token);
      return null;
    }

    // Check expiration
    if (draft.timestamp && Date.now() - draft.timestamp > DRAFT_TTL_MS) {
      clearDraft(token);
      return null;
    }

    return draft;
  } catch (err) {
    console.error('Error reading evaluation draft:', err);
    return null;
  }
}

/**
 * Saves or updates a draft in localStorage.
 * @param {string} token - The evaluation token for the organization.
 * @param {Array} messages - The conversation messages array.
 */
export function saveDraft(token, messages) {
  if (!token || !Array.isArray(messages) || messages.length === 0 || typeof window === 'undefined') {
    return;
  }

  try {
    const userMessageCount = messages.filter(m => m.role === 'user').length;
    const draft = {
      token,
      messages,
      timestamp: Date.now(),
      userMessageCount
    };
    localStorage.setItem(`${DRAFT_PREFIX}${token}`, JSON.stringify(draft));
  } catch (err) {
    console.warn('Could not save evaluation draft to localStorage:', err);
  }
}

/**
 * Clears an existing draft from localStorage.
 * @param {string} token - The evaluation token for the organization.
 */
export function clearDraft(token) {
  if (!token || typeof window === 'undefined') return;

  try {
    localStorage.removeItem(`${DRAFT_PREFIX}${token}`);
  } catch (err) {
    console.warn('Could not clear evaluation draft from localStorage:', err);
  }
}
