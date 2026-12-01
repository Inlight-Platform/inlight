import { describe, expect, it } from 'vitest';
import { renderJobsSummary } from './jobs-summary-render';

const project = '11111111-1111-1111-1111-111111111111';
const application = '22222222-2222-2222-2222-222222222222';
const opportunity = '33333333-3333-3333-3333-333333333333';
const app = { applicant_name: 'Applicant & <A>', role_name: 'Role "A"', project_title: 'Project > A', project_id: project, application_id: application };
const job = { opportunity_id: opportunity, opportunity_title: 'Opportunity & <B>', matched_roles: ['Actor & singer', 'Role "B"'] };
const context = { to: ' to ', from: ' from ', siteUrl: 'https://example.test/path' };

describe('Jobs summary rendering', () => {
  it('renders the Inlight header, greeting, Jobs heading, and footer', () => {
    const html = renderJobsSummary([app], context).html;
    expect(html).toContain('background-color:#1a1a2e');
    expect(html).toContain('>Inlight</h1>');
    expect(html).toContain('>Hi,</p>');
    expect(html).toContain('>Jobs</h2>');
    expect(html).toContain('You received this because you have email notifications turned on. Change your Jobs email frequency in ');
    expect(html).toContain('background-color:#f4f4f5');
    expect(html).toContain('background-color:#ffffff;border-radius:12px');
  });
  it('renders one item with the fixed subject and exactly one Settings link', () => {
    const result = renderJobsSummary([app], context);
    expect(result.subject).toBe('Jobs summary');
    expect(result.html.match(/<li\b/g)).toHaveLength(1);
    expect(result.html.match(/href="https:\/\/example\.test\/settings"/g)).toHaveLength(1);
  });
  it('renders four mixed items grouped by section', () => {
    const secondApp = { ...app, applicant_name: 'Second applicant' };
    const secondJob = { ...job, opportunity_title: 'Second opportunity' };
    const html = renderJobsSummary([app, job, secondApp, secondJob], context).html;
    const positions = ['Applicant &amp; &lt;A&gt;', 'Second applicant', 'Opportunity &amp; &lt;B&gt;', 'Second opportunity'].map(text => html.indexOf(text));
    expect(positions.every(position => position >= 0)).toBe(true);
    expect(positions[0]).toBeLessThan(positions[1]);
    expect(positions[1]).toBeLessThan(positions[2]);
    expect(positions[2]).toBeLessThan(positions[3]);
    expect(html.match(/<li\b/g)).toHaveLength(4);
  });
  it('is deterministic and groups mixed items while preserving identities', () => {
    const first = renderJobsSummary([job, app, job], context);
    expect(renderJobsSummary([job, app, job], context)).toEqual(first);
    expect(first.to).toBe(context.to); expect(first.from).toBe(context.from);
    expect(first.html.indexOf('Opportunity &amp; &lt;B&gt;')).toBeGreaterThan(first.html.indexOf('Applicant &amp; &lt;A&gt;'));
    expect(first.html.lastIndexOf('Opportunity &amp; &lt;B&gt;')).toBeGreaterThan(first.html.indexOf('Applicant &amp; &lt;A&gt;'));
  });
  it('escapes application fields and uses the project application route', () => {
    const html = renderJobsSummary([app], context).html;
    expect(html).toContain('Applicant &amp; &lt;A&gt;'); expect(html).toContain('Role &quot;A&quot;'); expect(html).toContain('Project &gt; A');
    expect(html).toContain(`href="https://example.test/projects/${project}?application=${application}"`);
  });
  it('escapes opportunity title and text-array roles and uses the collection route', () => {
    const html = renderJobsSummary([job], context).html;
    expect(html).toContain('Opportunity &amp; &lt;B&gt;'); expect(html).toContain('Actor &amp; singer, Role &quot;B&quot;');
    expect(html).toContain('href="https://example.test/opportunities"');
  });
  it('includes a settings link at the normalized origin', () => {
    expect(renderJobsSummary([app], context).html).toContain('href="https://example.test/settings"');
  });
  it('accepts an empty text array and null array elements', () => {
    expect(renderJobsSummary([{ ...job, matched_roles: [] }], context).html).toContain('Opportunity &amp; &lt;B&gt;');
    expect(renderJobsSummary([{ ...job, matched_roles: [null, 'Actor'] }], context).html).toContain('Actor on ');
  });
  it.each([
    ['https://example.test/', 'https://example.test'],
    ['https://example.test/path', 'https://example.test'],
    ['invalid', 'https://inlight.social'],
    ['javascript:alert(1)', 'https://inlight.social'],
  ])('uses the expected origin for %s', (siteUrl, origin) => {
    const html = renderJobsSummary([app], { ...context, siteUrl }).html;
    expect(html).toContain(`href="${origin}/projects/${project}?application=${application}"`);
    expect(html).toContain(`href="${origin}/settings"`);
  });
  it.each([
    {}, { ...app, extra: true }, { ...app, ...job }, { ...app, project_id: 'not-a-uuid' },
    { ...app, applicant_name: 1 }, { ...job, opportunity_title: null }, { ...job, opportunity_id: 'bad' },
    { ...job, matched_roles: 'actor' }, { ...job, matched_roles: [1] },
    { applicant_name: 'missing' }, { opportunity_id: opportunity, opportunity_title: 'missing roles' },
  ])('rejects malformed item %j', item => {
    expect(() => renderJobsSummary([item], context)).toThrow();
  });
  it('rejects an empty item list', () => {
    expect(() => renderJobsSummary([], context)).toThrow();
  });
});
