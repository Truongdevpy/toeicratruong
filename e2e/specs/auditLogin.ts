import type { Page } from '@playwright/test';

export async function loginAuditRole(page: Page, role: 'student' | 'vip' | 'admin') {
  const prefix = `TOEIC_E2E_${role.toUpperCase()}`;
  const email = process.env[`${prefix}_EMAIL`];
  const password = process.env[`${prefix}_PASSWORD`];
  if (!email || !password) throw new Error(`Configure ${prefix}_EMAIL and ${prefix}_PASSWORD for the test account.`);

  const response = await page.request.post('/api/auth/login', { data: { email, password } });
  if (!response.ok()) throw new Error(`Audit login for ${role} returned HTTP ${response.status()}.`);
  const { access_token: sessionToken } = await response.json() as { access_token?: string };
  if (typeof sessionToken !== 'string' || !sessionToken) throw new Error('Audit login did not return a session.');
  await page.addInitScript(token => localStorage.setItem('toeic_token', token), sessionToken);
}
