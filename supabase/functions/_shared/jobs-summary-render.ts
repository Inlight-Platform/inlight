import type { Payload } from './jobs-summary-sender.ts';

export type RenderContext = { to: string; from: string; siteUrl: string };

const escapeHtml = (value: string): string => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const isUuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const has = (item: Record<string, unknown>, key: string) => Object.prototype.hasOwnProperty.call(item, key);

export function renderJobsSummary(items: unknown[], context: RenderContext): Payload {
  if (!Array.isArray(items) || items.length === 0) throw new Error('Summary items are required');
  let origin = 'https://inlight.social';
  try {
    const parsed = new URL(context.siteUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') origin = parsed.origin;
  } catch { /* Use the default origin. */ }
  const rendered = items.map(value => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('Invalid summary item');
    const item = value as Record<string, unknown>;
    const appKeys = ['applicant_name', 'role_name', 'project_title', 'project_id', 'application_id'];
    const opportunityKeys = ['opportunity_id', 'opportunity_title', 'matched_roles'];
    const application = appKeys.every(key => has(item, key));
    const opportunity = opportunityKeys.every(key => has(item, key));
    if (application === opportunity) throw new Error('Invalid summary item');
    if (application) {
      if (Object.keys(item).length !== appKeys.length || typeof item.applicant_name !== 'string' || typeof item.role_name !== 'string' || typeof item.project_title !== 'string' || !isUuid(item.project_id) || !isUuid(item.application_id)) throw new Error('Invalid application item');
      const href = `${origin}/projects/${encodeURIComponent(item.project_id)}?application=${encodeURIComponent(item.application_id)}`;
      return { kind: 'application', html: `<li style="margin-bottom:24px;list-style:none;"><a href="${escapeHtml(href)}" style="color:#6366f1;text-decoration:none;">${escapeHtml(item.applicant_name)} applied for ${escapeHtml(item.role_name)} on ${escapeHtml(item.project_title)}</a></li>` };
    }
    if (Object.keys(item).length !== opportunityKeys.length || !isUuid(item.opportunity_id) || typeof item.opportunity_title !== 'string' || !Array.isArray(item.matched_roles) || !item.matched_roles.every(role => role === null || typeof role === 'string')) throw new Error('Invalid opportunity item');
    const href = `${origin}/opportunities`;
    const roles = item.matched_roles.filter((role): role is string => typeof role === 'string').map(escapeHtml).join(', ');
    return { kind: 'opportunity', html: `<li style="margin-bottom:24px;list-style:none;">${roles ? `${roles} on ` : ''}<a href="${escapeHtml(href)}" style="color:#6366f1;text-decoration:none;">${escapeHtml(item.opportunity_title)}</a>: a match for you</li>` };
  });
  const sections = [['application', 'New applications'], ['opportunity', 'New job matches']].map(([kind, title]) => {
    const entries = rendered.filter(item => item.kind === kind).map(item => item.html).join('');
    return entries ? `<h3>${title}</h3><ul style="list-style:none;margin:0;padding:0;">${entries}</ul>` : '';
  }).join('');
  return { to: context.to, from: context.from, subject: 'Jobs summary', html: `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;"><table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f5;padding:40px 20px;"><tr><td align="center"><table width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:12px;overflow:hidden;"><tr><td style="background-color:#1a1a2e;padding:24px 32px;"><h1 style="margin:0;color:#ffffff;font-size:20px;font-weight:600;">Inlight</h1></td></tr><tr><td style="padding:32px;"><p style="margin:0 0 16px;color:#4a4a68;font-size:14px;">Hi,</p><h2 style="margin:0 0 12px;color:#1a1a2e;font-size:18px;font-weight:600;">Jobs</h2>${sections}</td></tr><tr><td style="padding:16px 32px;border-top:1px solid #e4e4e7;"><p style="margin:0;color:#a1a1aa;font-size:12px;">You received this because you have email notifications turned on. Change your Jobs email frequency in <a href="${escapeHtml(`${origin}/settings`)}">Settings</a>.</p></td></tr></table></td></tr></table></body></html>` };
}
