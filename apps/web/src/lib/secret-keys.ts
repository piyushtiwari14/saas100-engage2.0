/** Allow-list keeps arbitrary provider/key names out of the vault. */
export const ALLOWED: Record<string, string[]> = {
  openai: ['api_key'], anthropic: ['api_key'], gemini: ['api_key'],
  meta_whatsapp: ['access_token', 'phone_number_id', 'app_secret', 'verify_token'],
  resend: ['api_key', 'from_address'], inbound_email: ['webhook_token'],
  google: ['refresh_token'], serpapi: ['api_key'], dataforseo: ['login', 'password'],
};

