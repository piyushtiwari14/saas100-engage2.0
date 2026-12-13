import { createHmac } from 'node:crypto';
import { authSecret } from './auth/session';

export const csatToken = (conversationId: string) =>
  createHmac('sha256', authSecret()).update(`csat:${conversationId}`).digest('base64url');
