import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';

type RecordData = Record<string, unknown>;
type FakeRequest = {
  method: string;
  headers: { get: (name: string) => string | null };
  json: () => Promise<{ record: RecordData }>;
};
type Handler = (request: FakeRequest) => Promise<Response>;
type SendPayload = { from: string; to: string[]; subject: string; html: string };
type Query = { table: string; selection: string; column: string; value: unknown; terminal: string };

describe('other notification email switch', () => {
  const submission = { id: 'n1', user_id: 'recipient', type: 'application', data: { application_id: 'a1', applicant_id: 'actor', role_id: 'r1' } };
  const acceptance = { id: 'n1', user_id: 'recipient', type: 'application_accepted', data: { application_id: 'a1', sender_id: 'actor', role_id: 'r1' } };
  const context = { notification_id: 'n1', application_id: 'a1', actor_id: 'actor', recipient_id: 'recipient', role_id: 'r1', action: 'submission' };
  const records = [
    { ...submission, type: 'message' }, { ...submission, type: 'connection_request' },
    { ...submission, type: 'invitation' }, submission, acceptance, { ...submission, type: 'unknown_type' },
  ];
  function fixture(record: RecordData, matchedContext: RecordData | null = null) {
    let handler: Handler | undefined;
    const sends: SendPayload[] = [];
    const environment: Record<string, string | undefined> = {
      NOTIFICATION_WEBHOOK_SECRET: 'secret', NOTIFICATION_EMAILS_ENABLED: 'true',
      SUPABASE_URL: 'https://example.test', SUPABASE_SERVICE_ROLE_KEY: 'key',
      RESEND_API_KEY: 'key', SITE_URL: 'https://example.test',
    };
    const client = {
      from: (table: string) => ({ select: () => ({ eq: () => ({
        maybeSingle: async () => ({ data: table === 'jobs_notification_email_context' ? matchedContext : { email: 'fake@example.test', email_notifications: true, jobs_email_frequency: 'weekly' }, error: null }),
        single: async () => ({ data: null, error: null }),
      }) }) }),
      auth: { admin: { getUserById: async () => { throw new Error('Unexpected auth lookup'); } } },
    };
    class FakeResend { emails = { send: async (payload: SendPayload) => { sends.push(payload); return { data: { id: 'sent' }, error: null }; } }; }
    const source = readFileSync(resolve('supabase/functions/send-notification-email/index.ts'), 'utf8');
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const module = { exports: {} };
    runInNewContext(compiled, {
      module, exports: module.exports, Response, URL, console,
      fetch: () => { throw new Error('Unexpected fetch'); },
      require: (specifier: string) => {
        if (specifier === 'https://esm.sh/@supabase/supabase-js@2') return { createClient: () => client };
        if (specifier === 'npm:resend@4.0.0') return { Resend: FakeResend };
        throw new Error(`Unexpected import: ${specifier}`);
      },
      Deno: { serve: (value: Handler) => { handler = value; }, env: { get: (key: string) => environment[key] } },
    });
    if (!handler) throw new Error('Deno.serve did not capture a handler');
    const captured = handler;
    return { environment, sends, request: () => captured({ method: 'POST', headers: { get: () => 'secret' }, json: async () => ({ record }) }) };
  }
  it.each(records)('suppresses $type when the switch is missing', async (record) => {
    const f = fixture(record); const response = await f.request();
    expect(await response.json()).toEqual({ message: 'Other notification emails disabled' }); expect(f.sends).toHaveLength(0);
  });
  it.each(records)('allows $type when the switch is exactly true', async (record) => {
    const f = fixture(record); f.environment.OTHER_NOTIFICATION_EMAILS_ENABLED = 'true';
    const response = await f.request(); expect((await response.json()).message).toBe('Email sent'); expect(f.sends).toHaveLength(1);
  });
  it.each(['TRUE', ' true', '1', ''])('suppresses the value %j', async (value) => {
    const f = fixture(records[0]); f.environment.OTHER_NOTIFICATION_EMAILS_ENABLED = value;
    expect((await (await f.request()).json()).message).toBe('Other notification emails disabled'); expect(f.sends).toHaveLength(0);
  });
  it.each([{ record: records[0] }, { record: { ...submission, type: 'job_match' } }, { record: submission, matched: context }, { record: acceptance, matched: { ...context, action: 'acceptance' } }])('global off blocks $record.type', async ({ record, matched }) => {
    const f = fixture(record, matched); f.environment.NOTIFICATION_EMAILS_ENABLED = 'false'; f.environment.OTHER_NOTIFICATION_EMAILS_ENABLED = 'true';
    expect((await (await f.request()).json()).message).toBe('Notification emails disabled globally'); expect(f.sends).toHaveLength(0);
  });
  it.each([
    { record: { ...submission, type: 'job_match' }, matched: null, message: 'Jobs notification held for summary', sends: 0 },
    { record: submission, matched: context, message: 'Jobs notification held for summary', sends: 0 },
    { record: acceptance, matched: { ...context, action: 'acceptance' }, message: 'Email sent', sends: 1 },
  ])('keeps Jobs $record.type behavior with the switch missing', async ({ record, matched, message, sends }) => {
    const f = fixture(record, matched); expect((await (await f.request()).json()).message).toBe(message); expect(f.sends).toHaveLength(sends);
  });
  it('reads the switch again on each request', async () => {
    const f = fixture(records[0]); expect((await (await f.request()).json()).message).toBe('Other notification emails disabled');
    f.environment.OTHER_NOTIFICATION_EMAILS_ENABLED = 'true'; expect((await (await f.request()).json()).message).toBe('Email sent'); expect(f.sends).toHaveLength(1);
  });
});

describe('Jobs summary routing', () => {
  const submission = { id: 'n1', user_id: 'recipient', type: 'application', data: { application_id: 'a1', applicant_id: 'actor', role_id: 'r1' } };
  const acceptance = { id: 'n1', user_id: 'recipient', type: 'application_accepted', data: { application_id: 'a1', sender_id: 'actor', role_id: 'r1', project_id: 'p1' } };
  const match = { id: 'n1', user_id: 'recipient', type: 'job_match', data: { opportunity_id: 'o1' } };
  const context = { notification_id: 'n1', application_id: 'a1', actor_id: 'actor', recipient_id: 'recipient', role_id: 'r1', action: 'submission' };
  const acceptedContext = { ...context, action: 'acceptance' };
  const cases = [
    { name: 'Jobs submission held', record: submission, context, frequency: 'weekly', result: 'Jobs notification held for summary' },
    { name: 'Jobs acceptance sent', record: acceptance, context: acceptedContext, frequency: 'daily', result: 'Email sent' },
    { name: 'Jobs acceptance off', record: acceptance, context: acceptedContext, frequency: 'off', result: 'Jobs emails disabled' },
    { name: 'Jobs submission off', record: submission, context, frequency: 'off', result: 'Jobs emails disabled' },
    { name: 'match off', record: match, context: null, frequency: 'off', result: 'Jobs emails disabled' },
    { name: 'match held', record: match, context: null, frequency: 'daily', result: 'Jobs notification held for summary' },
    { name: 'Projects submission off', record: submission, context: null, frequency: 'off', result: 'Email sent' },
    { name: 'Projects acceptance off', record: acceptance, context: null, frequency: 'off', result: 'Email sent' },
    { name: 'context lookup error', record: acceptance, context: null, contextError: true, frequency: 'weekly', result: 'Notification context unavailable' },
    { name: 'context lookup throws', record: acceptance, context: null, contextThrows: true, frequency: 'weekly', result: 'Notification context unavailable' },
    { name: 'malformed context', record: acceptance, context: { ...acceptedContext, actor_id: null }, frequency: 'weekly', result: 'Notification context unavailable' },
    { name: 'mismatched context', record: acceptance, context: { ...acceptedContext, recipient_id: 'other' }, frequency: 'weekly', result: 'Notification context unavailable' },
    { name: 'unknown Jobs frequency', record: acceptance, context: acceptedContext, frequency: 'sometimes', result: 'Jobs emails disabled' },
    { name: 'unknown Projects frequency', record: acceptance, context: null, frequency: 'sometimes', result: 'Email sent' },
    { name: 'Jobs frequency read error', record: acceptance, context: acceptedContext, frequency: 'weekly', frequencyError: true, result: 'Email notifications disabled' },
    { name: 'Projects ignores frequency read error', record: acceptance, context: null, frequency: 'weekly', frequencyError: true, result: 'Email sent' },
    { name: 'non-Jobs unchanged', record: { id: 'n1', user_id: 'recipient', type: 'synthetic_other', data: {} }, context: null, frequency: 'off', result: 'Email sent' },
    { name: 'master off for Jobs acceptance', record: acceptance, context: acceptedContext, frequency: 'weekly', masterOff: true, result: 'Email notifications disabled' },
    { name: 'missing notification id', record: { ...acceptance, id: '' }, context: null, frequency: 'weekly', result: 'Notification context unavailable' },
    { name: 'missing Jobs frequency', record: acceptance, context: acceptedContext, frequency: null, result: 'Jobs emails disabled' },
  ];
  it.each(cases)('$name', async (testCase) => {
    let handler: Handler | undefined;
    const selects: string[] = [];
    const sends: SendPayload[] = [];
    const client = {
      from: (table: string) => ({ select: (fields: string) => ({ eq: (column: string, value: unknown) => ({
        maybeSingle: async () => {
          selects.push(`${table}:${fields}`);
          if (table === 'jobs_notification_email_context') {
            if ('contextThrows' in testCase && testCase.contextThrows) throw new Error('lookup failed');
            return { data: testCase.context, error: 'contextError' in testCase && testCase.contextError ? { message: 'lookup failed' } : null };
          }
          if (table === 'profiles' && fields === 'display_name, email' && column === 'user_id' && value === 'actor') return { data: { display_name: 'Sender Name' }, error: null };
          if (table === 'profiles' && column === 'user_id' && value === 'recipient') return {
            data: { email: 'recipient@example.test', email_notifications: !('masterOff' in testCase && testCase.masterOff), jobs_email_frequency: testCase.frequency },
            error: fields.includes('jobs_email_frequency') && 'frequencyError' in testCase && testCase.frequencyError ? { message: 'frequency unavailable' } : null,
          };
          throw new Error(`Unexpected table: ${table}`);
        },
        single: async () => {
          selects.push(`${table}:${fields}`);
          if (table === 'project_roles' && fields === 'role_name, projects(title)' && column === 'id' && value === 'r1') return { data: { role_name: 'Server Role', projects: { title: 'Server Project' } }, error: null };
          throw new Error(`Unexpected query: ${table}:${fields}`);
        },
      }) }) }),
      auth: { admin: { getUserById: async () => { throw new Error('Unexpected auth lookup'); } } },
    };
    class FakeResend {
      emails = { send: async (payload: SendPayload) => { sends.push(payload); return { data: { id: 'sent-1' }, error: null }; } };
    }
    const env: Record<string, string> = { NOTIFICATION_WEBHOOK_SECRET: 'secret', NOTIFICATION_EMAILS_ENABLED: 'true', OTHER_NOTIFICATION_EMAILS_ENABLED: 'true', SUPABASE_URL: 'https://supabase.example.test', SUPABASE_SERVICE_ROLE_KEY: 'key', RESEND_API_KEY: 'key', SITE_URL: 'https://site.example.test' };
    const source = readFileSync(resolve('supabase/functions/send-notification-email/index.ts'), 'utf8');
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const module = { exports: {} };
    runInNewContext(compiled, {
      module, exports: module.exports, Response, URL, console,
      fetch: () => { throw new Error('Unexpected fetch'); },
      require: (specifier: string) => {
        if (specifier === 'https://esm.sh/@supabase/supabase-js@2') return { createClient: () => client };
        if (specifier === 'npm:resend@4.0.0') return { Resend: FakeResend };
        throw new Error(`Unexpected import: ${specifier}`);
      },
      Deno: { serve: (value: Handler) => { handler = value; }, env: { get: (key: string) => {
        if (!(key in env)) throw new Error(`Unexpected environment key: ${key}`);
        return env[key];
      } } },
    }, { filename: 'send-notification-email/index.ts' });
    if (!handler) throw new Error('Deno.serve did not capture a handler');
    const response = await handler({ method: 'POST', headers: { get: (name) => name.toLowerCase() === 'x-internal-webhook-secret' ? 'secret' : null }, json: async () => ({ record: testCase.record }) });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(testCase.result === 'Email sent' ? { message: 'Email sent', id: 'sent-1' } : { message: testCase.result });
    expect(sends).toHaveLength(testCase.result === 'Email sent' ? 1 : 0);
    if (testCase.result === 'Email sent') expect(sends[0].to).toEqual(['recipient@example.test']);
    if (testCase.name === 'Jobs acceptance sent') {
      expect(sends[0].subject).toBe("CONGRATULATIONS! You've just been hired!");
      expect(sends[0].html).toContain('Sender Name');
      expect(sends[0].html).toContain('Server Role');
      expect(sends[0].html).toContain('Server Project');
      expect(selects).toContain('profiles:display_name, email');
      expect(selects).toContain('project_roles:role_name, projects(title)');
    }
    const profileSelect = selects.find((value) => value.startsWith('profiles:'));
    if (testCase.result !== 'Notification context unavailable') {
      const isJobs = testCase.record.type === 'job_match' || testCase.context !== null;
      expect(profileSelect?.includes('jobs_email_frequency')).toBe(isJobs);
    } else expect(profileSelect).toBeUndefined();
  });
});

describe('trusted Jobs provenance and email permission', () => {
  const context = { notification_id: 'notification-1', application_id: 'application-1', actor_id: 'actor-1', recipient_id: 'recipient-1', role_id: 'role-1', action: 'submission' };
  const submission = { id: 'notification-1', user_id: 'recipient-1', type: 'application', data: { application_id: 'application-1', applicant_id: 'actor-1', role_id: 'role-1' } };
  const acceptance = { id: 'notification-1', user_id: 'recipient-1', type: 'application_accepted', data: { application_id: 'application-1', sender_id: 'actor-1', role_id: 'role-1', project_id: 'project-1', role_name: 'Payload Role', project_title: 'Payload Project' } };
  const cases = [
    { name: 'submission with false preference', record: submission, context, preference: false, sent: false },
    { name: 'submission with null preference', record: submission, context, preference: null, sent: false },
    { name: 'acceptance with false preference', record: acceptance, context: { ...context, action: 'acceptance' }, preference: false, sent: false },
    { name: 'acceptance with null preference', record: acceptance, context: { ...context, action: 'acceptance' }, preference: null, sent: false },
    { name: 'matched submission with true preference', record: submission, context, preference: true, sent: true },
    { name: 'matched acceptance with true preference and untrusted payload names', record: acceptance, context: { ...context, action: 'acceptance' }, preference: true, sent: true },
    { name: 'acceptance with missing role lookup', record: acceptance, context: { ...context, action: 'acceptance' }, preference: true, sent: true, missingRole: true },
    { name: 'missing context and false preference', record: submission, context: null, preference: false, sent: false },
    { name: 'missing context and true preference', record: submission, context: null, preference: true, sent: true },
    { name: 'changed recipient', record: { ...submission, user_id: 'other-user' }, context, preference: true, sent: true },
    { name: 'changed application', record: { ...submission, data: { ...submission.data, application_id: 'other' } }, context, preference: true, sent: true },
    { name: 'changed actor', record: { ...submission, data: { ...submission.data, applicant_id: 'other' } }, context, preference: true, sent: true },
    { name: 'changed role', record: { ...submission, data: { ...submission.data, role_id: 'other' } }, context, preference: true, sent: true },
    { name: 'changed action', record: submission, context: { ...context, action: 'acceptance' }, preference: true, sent: true },
    { name: 'context lookup error', record: submission, context: null, preference: true, sent: true, contextError: true },
    { name: 'context lookup throws', record: submission, context: null, preference: true, sent: true, contextThrows: true },
    { name: 'non-Jobs type with false preference', record: { ...submission, type: 'job_match' }, context, preference: false, sent: false, noContextQuery: true },
    { name: 'non-Jobs type with true preference', record: { ...submission, type: 'job_match' }, context, preference: true, sent: true, noContextQuery: true },
    { name: 'matching context with profile lookup error', record: submission, context, preference: true, sent: false, profileError: true },
  ];
  it.each(cases)('$name', async (testCase) => {
    let handler: Handler | undefined;
    const queries: Array<{ table: string; column: string; value: unknown }> = [];
    const authLookups: string[] = [];
    const sends: SendPayload[] = [];
    const client = {
      from: (table: string) => ({ select: (fields: string) => ({ eq: (column: string, value: unknown) => ({
        maybeSingle: async () => {
          queries.push({ table, column, value });
          if (table === 'jobs_notification_email_context') {
            if ('contextThrows' in testCase && testCase.contextThrows) throw new Error('context unavailable');
            return { data: testCase.context, error: 'contextError' in testCase && testCase.contextError ? { message: 'context unavailable' } : null };
          }
          if (table === 'profiles' && fields === 'display_name, email') return { data: { display_name: 'Server Sender', email: null }, error: null };
          if (table === 'profiles' && (fields === 'email, email_notifications, display_name' || fields === 'email, email_notifications, display_name, jobs_email_frequency')) return {
            data: { email: null, email_notifications: testCase.preference, jobs_email_frequency: 'weekly' },
            error: 'profileError' in testCase && testCase.profileError ? { message: 'profile unavailable' } : null,
          };
          throw new Error(`Unexpected query: ${table}`);
        },
        single: async () => {
          queries.push({ table, column, value });
          if (table !== 'project_roles' || fields !== 'role_name, projects(title)' || column !== 'id' || value !== 'role-1') throw new Error(`Unexpected query: ${table}`);
          return { data: 'missingRole' in testCase && testCase.missingRole ? null : { role_name: 'Server Role', projects: { title: 'Server Project' } }, error: null };
        },
      }) }) }),
      auth: { admin: { getUserById: async (id: string) => {
        authLookups.push(id);
        return { data: { user: { email: `${id}@example.test` } }, error: null };
      } } },
    };
    class FakeResend {
      emails = { send: async (payload: SendPayload) => { sends.push(payload); return { data: { id: 'fake-email-1' }, error: null }; } };
    }
    const fakeEnvironment: Record<string, string> = {
      NOTIFICATION_WEBHOOK_SECRET: 'fake-secret', NOTIFICATION_EMAILS_ENABLED: 'true', OTHER_NOTIFICATION_EMAILS_ENABLED: 'true',
      SUPABASE_URL: 'https://supabase.example.test', SUPABASE_SERVICE_ROLE_KEY: 'fake-key',
      RESEND_API_KEY: 'fake-provider-key', SITE_URL: 'https://site.example.test',
    };
    const source = readFileSync(resolve('supabase/functions/send-notification-email/index.ts'), 'utf8');
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const module = { exports: {} };
    runInNewContext(compiled, {
      module, exports: module.exports, Response, URL, console,
      fetch: () => { throw new Error('Unexpected fetch'); },
      require: (specifier: string) => {
        if (specifier === 'https://esm.sh/@supabase/supabase-js@2') return { createClient: () => client };
        if (specifier === 'npm:resend@4.0.0') return { Resend: FakeResend };
        throw new Error(`Unexpected import: ${specifier}`);
      },
      Deno: { serve: (value: Handler) => { handler = value; }, env: { get: (key: string) => {
        if (!(key in fakeEnvironment)) throw new Error(`Unexpected environment key: ${key}`);
        return fakeEnvironment[key];
      } } },
    }, { filename: 'send-notification-email/index.ts' });
    if (!handler) throw new Error('Deno.serve did not capture a handler');
    const response = await handler({
      method: 'POST', headers: { get: (name) => name.toLowerCase() === 'x-internal-webhook-secret' ? 'fake-secret' : null },
      json: async () => ({ record: testCase.record }),
    });
    const heldNames = ['matched submission with true preference', 'non-Jobs type with true preference'];
    const unavailableNames = ['changed recipient', 'changed application', 'changed actor', 'changed role', 'changed action', 'context lookup error', 'context lookup throws'];
    if (heldNames.includes(testCase.name) || unavailableNames.includes(testCase.name)) {
      const unavailable = unavailableNames.includes(testCase.name);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ message: unavailable ? 'Notification context unavailable' : 'Jobs notification held for summary' });
      expect(queries.filter((query) => query.table === 'jobs_notification_email_context')).toEqual(
        testCase.record.type === 'job_match' ? [] : [{ table: 'jobs_notification_email_context', column: 'notification_id', value: 'notification-1' }],
      );
      expect(queries.filter((query) => query.table === 'profiles')).toEqual(unavailable ? [] : [{ table: 'profiles', column: 'user_id', value: testCase.record.user_id }]);
      expect(authLookups).toEqual([]);
      expect(sends).toHaveLength(0);
      return;
    }
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(testCase.sent ? { message: 'Email sent', id: 'fake-email-1' } : { message: 'Email notifications disabled' });
    expect(queries.filter((query) => query.table === 'jobs_notification_email_context')).toEqual(
      'noContextQuery' in testCase && testCase.noContextQuery ? [] : [{ table: 'jobs_notification_email_context', column: 'notification_id', value: 'notification-1' }],
    );
    expect(queries.filter((query) => query.table === 'profiles')).toEqual([
      { table: 'profiles', column: 'user_id', value: testCase.record.user_id },
      ...(testCase.sent && testCase.record.type === 'application_accepted' ? [{ table: 'profiles', column: 'user_id', value: 'actor-1' }] : []),
    ]);
    expect(authLookups).toEqual(testCase.sent ? [testCase.record.user_id] : []);
    expect(sends).toHaveLength(testCase.sent ? 1 : 0);
    if (testCase.sent) expect(sends[0].to).toEqual([`${testCase.record.user_id}@example.test`]);
    if (testCase.sent && testCase.record.type === 'application_accepted') {
      expect(sends[0].subject).toBe("CONGRATULATIONS! You've just been hired!");
      expect(sends[0].html).toContain('Server Sender');
      expect(sends[0].html).toContain('missingRole' in testCase && testCase.missingRole ? 'a role' : 'Server Role');
      expect(sends[0].html).toContain('missingRole' in testCase && testCase.missingRole ? 'a project' : 'Server Project');
      expect(sends[0].html).not.toContain('Payload Role');
      expect(sends[0].html).not.toContain('Payload Project');
      expect(queries).toContainEqual({ table: 'project_roles', column: 'id', value: 'role-1' });
    }
  });
});

describe('explicit email permission', () => {
  it.each([
    { name: 'global off', enabled: 'false', profile: { email_notifications: true }, error: null, queries: 0, sent: false },
    { name: 'false preference', enabled: 'true', profile: { email_notifications: false }, error: null, queries: 1, sent: false },
    { name: 'null preference', enabled: 'true', profile: { email_notifications: null }, error: null, queries: 1, sent: false },
    { name: 'missing preference', enabled: 'true', profile: {}, error: null, queries: 1, sent: false },
    { name: 'missing profile', enabled: 'true', profile: null, error: null, queries: 1, sent: false },
    { name: 'lookup error', enabled: 'true', profile: null, error: { message: 'lookup failed' }, queries: 1, sent: false },
    { name: 'true preference', enabled: 'true', profile: { email_notifications: true }, error: null, queries: 1, sent: true },
  ])('$name', async ({ enabled, profile, error, queries, sent }) => {
    let handler: Handler | undefined;
    let profileQueries = 0;
    let authLookups = 0;
    const sends: SendPayload[] = [];
    const client = {
      from: (table: string) => {
        expect(table).toBe('profiles');
        return { select: (fields: string) => {
          expect(fields).toBe('email, email_notifications, display_name');
          return { eq: (column: string, value: unknown) => {
            expect([column, value]).toEqual(['user_id', 'recipient-1']);
            return { maybeSingle: async () => { profileQueries++; return { data: profile, error }; } };
          } };
        } };
      },
      auth: { admin: { getUserById: async () => {
        authLookups++;
        return { data: { user: { email: 'fallback@example.test' } }, error: null };
      } } },
    };
    class FakeResend {
      emails = { send: async (payload: SendPayload) => {
        sends.push(payload);
        return { data: { id: 'fake-email-1' }, error: null };
      } };
    }
    const fakeEnvironment: Record<string, string> = {
      NOTIFICATION_WEBHOOK_SECRET: 'fake-secret', NOTIFICATION_EMAILS_ENABLED: enabled, OTHER_NOTIFICATION_EMAILS_ENABLED: 'true',
      SUPABASE_URL: 'https://supabase.example.test', SUPABASE_SERVICE_ROLE_KEY: 'fake-key',
      RESEND_API_KEY: 'fake-provider-key', SITE_URL: 'https://site.example.test',
    };
    const source = readFileSync(resolve('supabase/functions/send-notification-email/index.ts'), 'utf8');
    const compiled = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module = { exports: {} };
    runInNewContext(compiled, {
      module, exports: module.exports, Response, URL, console,
      fetch: () => { throw new Error('Unexpected fetch'); },
      require: (specifier: string) => {
        if (specifier === 'https://esm.sh/@supabase/supabase-js@2') return { createClient: () => client };
        if (specifier === 'npm:resend@4.0.0') return { Resend: FakeResend };
        throw new Error(`Unexpected import: ${specifier}`);
      },
      Deno: { serve: (value: Handler) => { handler = value; }, env: { get: (key: string) => {
        if (!(key in fakeEnvironment)) throw new Error(`Unexpected environment key: ${key}`);
        return fakeEnvironment[key];
      } } },
    }, { filename: 'send-notification-email/index.ts' });
    if (!handler) throw new Error('Deno.serve did not capture a handler');
    const response = await handler({
      method: 'POST',
      headers: { get: (name) => name.toLowerCase() === 'x-internal-webhook-secret' ? 'fake-secret' : null },
      json: async () => ({ record: { user_id: 'recipient-1', type: 'synthetic_other' } }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(sent
      ? { message: 'Email sent', id: 'fake-email-1' }
      : { message: enabled === 'false' ? 'Notification emails disabled globally' : 'Email notifications disabled' });
    expect(profileQueries).toBe(queries);
    expect(authLookups).toBe(sent ? 1 : 0);
    expect(sends).toHaveLength(sent ? 1 : 0);
    if (sent) expect(sends[0].to).toEqual(['fallback@example.test']);
  });
});

// B28_CAPTURED_BASELINES
const capturedBaselines: Record<string, { subject: string; html: string; builderQueries: Query[]; authLookups: string[] }> = {
  "ordinary message": {
    "subject": "New message from Name sender-1 on Inlight",
    "html": "\n    <!DOCTYPE html>\n    <html>\n    <head>\n      <meta charset=\"utf-8\">\n      <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n    </head>\n    <body style=\"margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;\">\n      <table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#f4f4f5;padding:40px 20px;\">\n        <tr>\n          <td align=\"center\">\n            <table width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#ffffff;border-radius:12px;overflow:hidden;\">\n              <tr>\n                <td style=\"background-color:#1a1a2e;padding:24px 32px;\">\n                  <h1 style=\"margin:0;color:#ffffff;font-size:20px;font-weight:600;\">Inlight</h1>\n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:32px;\">\n                  \n        <h2 style=\"margin:0 0 12px;color:#1a1a2e;font-size:18px;font-weight:600;\">You got a new message from Name sender-1 on Inlight!</h2>\n        <p style=\"margin:0 0 24px;color:#4a4a68;font-size:14px;line-height:1.6;\">\"Hello there\"</p>\n        <a href=\"https://site.example.test/notifications?tab=messages&thread=sender-1\" style=\"display:inline-block;background-color:#6366f1;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:500;\">View</a>\n      \n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:16px 32px;border-top:1px solid #e4e4e7;\">\n                  <p style=\"margin:0;color:#a1a1aa;font-size:12px;\">You received this because you have email notifications enabled. You can change this in your <a href=\"https://site.example.test/settings\">profile settings</a>.</p>\n                </td>\n              </tr>\n            </table>\n          </td>\n        </tr>\n      </table>\n    </body>\n    </html>\n  ",
    "builderQueries": [
      {
        "table": "profiles",
        "selection": "display_name, email",
        "column": "user_id",
        "value": "sender-1",
        "terminal": "maybeSingle"
      }
    ],
    "authLookups": []
  },
  "shared message": {
    "subject": "Name sender-1 shared something with you",
    "html": "\n    <!DOCTYPE html>\n    <html>\n    <head>\n      <meta charset=\"utf-8\">\n      <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n    </head>\n    <body style=\"margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;\">\n      <table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#f4f4f5;padding:40px 20px;\">\n        <tr>\n          <td align=\"center\">\n            <table width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#ffffff;border-radius:12px;overflow:hidden;\">\n              <tr>\n                <td style=\"background-color:#1a1a2e;padding:24px 32px;\">\n                  <h1 style=\"margin:0;color:#ffffff;font-size:20px;font-weight:600;\">Inlight</h1>\n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:32px;\">\n                  \n        <h2 style=\"margin:0 0 12px;color:#1a1a2e;font-size:18px;font-weight:600;\">Name sender-1 shared \"Synthetic item\" with you!</h2>\n        <a href=\"https://site.example.test/notifications?tab=messages&thread=sender-1\" style=\"display:inline-block;background-color:#6366f1;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:500;\">View</a>\n      \n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:16px 32px;border-top:1px solid #e4e4e7;\">\n                  <p style=\"margin:0;color:#a1a1aa;font-size:12px;\">You received this because you have email notifications enabled. You can change this in your <a href=\"https://site.example.test/settings\">profile settings</a>.</p>\n                </td>\n              </tr>\n            </table>\n          </td>\n        </tr>\n      </table>\n    </body>\n    </html>\n  ",
    "builderQueries": [
      {
        "table": "profiles",
        "selection": "display_name, email",
        "column": "user_id",
        "value": "sender-1",
        "terminal": "maybeSingle"
      }
    ],
    "authLookups": []
  },
  "application": {
    "subject": "Name applicant-1 applied for Actor",
    "html": "\n    <!DOCTYPE html>\n    <html>\n    <head>\n      <meta charset=\"utf-8\">\n      <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n    </head>\n    <body style=\"margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;\">\n      <table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#f4f4f5;padding:40px 20px;\">\n        <tr>\n          <td align=\"center\">\n            <table width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#ffffff;border-radius:12px;overflow:hidden;\">\n              <tr>\n                <td style=\"background-color:#1a1a2e;padding:24px 32px;\">\n                  <h1 style=\"margin:0;color:#ffffff;font-size:20px;font-weight:600;\">Inlight</h1>\n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:32px;\">\n                  \n      <h2 style=\"margin:0 0 12px;color:#1a1a2e;font-size:18px;font-weight:600;\">Name applicant-1 applied for Actor in Synthetic Project!</h2>\n      <a href=\"https://site.example.test/projects/project-1?application=application-1\" style=\"display:inline-block;background-color:#6366f1;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:500;\">Review</a>\n    \n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:16px 32px;border-top:1px solid #e4e4e7;\">\n                  <p style=\"margin:0;color:#a1a1aa;font-size:12px;\">You received this because you have email notifications enabled. You can change this in your <a href=\"https://site.example.test/settings\">profile settings</a>.</p>\n                </td>\n              </tr>\n            </table>\n          </td>\n        </tr>\n      </table>\n    </body>\n    </html>\n  ",
    "builderQueries": [
      {
        "table": "profiles",
        "selection": "display_name, email",
        "column": "user_id",
        "value": "applicant-1",
        "terminal": "maybeSingle"
      },
      {
        "table": "project_roles",
        "selection": "role_name, projects(title)",
        "column": "id",
        "value": "role-1",
        "terminal": "single"
      }
    ],
    "authLookups": []
  },
  "connection request": {
    "subject": "Name sender-1 wants to connect with you!",
    "html": "\n    <!DOCTYPE html>\n    <html>\n    <head>\n      <meta charset=\"utf-8\">\n      <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n    </head>\n    <body style=\"margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;\">\n      <table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#f4f4f5;padding:40px 20px;\">\n        <tr>\n          <td align=\"center\">\n            <table width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#ffffff;border-radius:12px;overflow:hidden;\">\n              <tr>\n                <td style=\"background-color:#1a1a2e;padding:24px 32px;\">\n                  <h1 style=\"margin:0;color:#ffffff;font-size:20px;font-weight:600;\">Inlight</h1>\n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:32px;\">\n                  \n      <h2 style=\"margin:0 0 12px;color:#1a1a2e;font-size:18px;font-weight:600;\">Name sender-1 wants to connect with you!</h2>\n      <a href=\"https://site.example.test/profile/sender-1\" style=\"display:inline-block;background-color:#6366f1;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:500;\">Respond</a>\n    \n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:16px 32px;border-top:1px solid #e4e4e7;\">\n                  <p style=\"margin:0;color:#a1a1aa;font-size:12px;\">You received this because you have email notifications enabled. You can change this in your <a href=\"https://site.example.test/settings\">profile settings</a>.</p>\n                </td>\n              </tr>\n            </table>\n          </td>\n        </tr>\n      </table>\n    </body>\n    </html>\n  ",
    "builderQueries": [
      {
        "table": "profiles",
        "selection": "display_name, email",
        "column": "user_id",
        "value": "sender-1",
        "terminal": "maybeSingle"
      }
    ],
    "authLookups": []
  },
  "invitation": {
    "subject": "Name creator-1 invited you to join Synthetic Project!",
    "html": "\n    <!DOCTYPE html>\n    <html>\n    <head>\n      <meta charset=\"utf-8\">\n      <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n    </head>\n    <body style=\"margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;\">\n      <table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#f4f4f5;padding:40px 20px;\">\n        <tr>\n          <td align=\"center\">\n            <table width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#ffffff;border-radius:12px;overflow:hidden;\">\n              <tr>\n                <td style=\"background-color:#1a1a2e;padding:24px 32px;\">\n                  <h1 style=\"margin:0;color:#ffffff;font-size:20px;font-weight:600;\">Inlight</h1>\n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:32px;\">\n                  \n      <h2 style=\"margin:0 0 12px;color:#1a1a2e;font-size:18px;font-weight:600;\">You've been invited!</h2>\n      <p style=\"margin:0 0 24px;color:#4a4a68;font-size:14px;line-height:1.6;\">Name creator-1 has invited you to join <strong>Synthetic Project</strong> as <strong>Actor</strong>.</p>\n      <a href=\"https://site.example.test/projects/project-1\" style=\"display:inline-block;background-color:#6366f1;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:500;\">View Invitation</a>\n    \n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:16px 32px;border-top:1px solid #e4e4e7;\">\n                  <p style=\"margin:0;color:#a1a1aa;font-size:12px;\">You received this because you have email notifications enabled. You can change this in your <a href=\"https://site.example.test/settings\">profile settings</a>.</p>\n                </td>\n              </tr>\n            </table>\n          </td>\n        </tr>\n      </table>\n    </body>\n    </html>\n  ",
    "builderQueries": [
      {
        "table": "project_roles",
        "selection": "role_name, project_id, projects(title)",
        "column": "id",
        "value": "role-1",
        "terminal": "single"
      },
      {
        "table": "projects",
        "selection": "creator_id",
        "column": "id",
        "value": "project-1",
        "terminal": "maybeSingle"
      },
      {
        "table": "profiles",
        "selection": "display_name, email",
        "column": "user_id",
        "value": "creator-1",
        "terminal": "maybeSingle"
      }
    ],
    "authLookups": []
  },
  "application accepted": {
    "subject": "CONGRATULATIONS! You've just been hired!",
    "html": "\n    <!DOCTYPE html>\n    <html>\n    <head>\n      <meta charset=\"utf-8\">\n      <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n    </head>\n    <body style=\"margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;\">\n      <table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#f4f4f5;padding:40px 20px;\">\n        <tr>\n          <td align=\"center\">\n            <table width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#ffffff;border-radius:12px;overflow:hidden;\">\n              <tr>\n                <td style=\"background-color:#1a1a2e;padding:24px 32px;\">\n                  <h1 style=\"margin:0;color:#ffffff;font-size:20px;font-weight:600;\">Inlight</h1>\n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:32px;\">\n                  \n      <h2 style=\"margin:0 0 12px;color:#1a1a2e;font-size:22px;font-weight:700;\">🎉 CONGRATULATIONS!</h2>\n      <h3 style=\"margin:0 0 16px;color:#1a1a2e;font-size:18px;font-weight:600;\">You've just been hired!</h3>\n      <p style=\"margin:0 0 24px;color:#4a4a68;font-size:14px;line-height:1.6;\">Name sender-1 has offered you the role of <strong>Actor</strong> on <strong>Synthetic Project</strong>.</p>\n      <a href=\"https://site.example.test/projects/project-1\" style=\"display:inline-block;background-color:#6366f1;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:500;\">Respond</a>\n    \n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:16px 32px;border-top:1px solid #e4e4e7;\">\n                  <p style=\"margin:0;color:#a1a1aa;font-size:12px;\">You received this because you have email notifications enabled. You can change this in your <a href=\"https://site.example.test/settings\">profile settings</a>.</p>\n                </td>\n              </tr>\n            </table>\n          </td>\n        </tr>\n      </table>\n    </body>\n    </html>\n  ",
    "builderQueries": [
      {
        "table": "profiles",
        "selection": "display_name, email",
        "column": "user_id",
        "value": "sender-1",
        "terminal": "maybeSingle"
      }
    ],
    "authLookups": []
  },
  "job match": {
    "subject": "New opportunity matching your skills: Synthetic Job",
    "html": "\n    <!DOCTYPE html>\n    <html>\n    <head>\n      <meta charset=\"utf-8\">\n      <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n    </head>\n    <body style=\"margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;\">\n      <table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#f4f4f5;padding:40px 20px;\">\n        <tr>\n          <td align=\"center\">\n            <table width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#ffffff;border-radius:12px;overflow:hidden;\">\n              <tr>\n                <td style=\"background-color:#1a1a2e;padding:24px 32px;\">\n                  <h1 style=\"margin:0;color:#ffffff;font-size:20px;font-weight:600;\">Inlight</h1>\n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:32px;\">\n                  \n      <h2 style=\"margin:0 0 12px;color:#1a1a2e;font-size:18px;font-weight:600;\">New opportunity for you!</h2>\n      <p style=\"margin:0 0 24px;color:#4a4a68;font-size:14px;line-height:1.6;\">A new job has been posted — <strong>Synthetic Job</strong> — matching your skills: &lt;strong&gt;Actor, Singer&lt;/strong&gt;.</p>\n      <a href=\"https://site.example.test/opportunities\" style=\"display:inline-block;background-color:#6366f1;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:500;\">View Opportunity</a>\n    \n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:16px 32px;border-top:1px solid #e4e4e7;\">\n                  <p style=\"margin:0;color:#a1a1aa;font-size:12px;\">You received this because you have email notifications enabled. You can change this in your <a href=\"https://site.example.test/settings\">profile settings</a>.</p>\n                </td>\n              </tr>\n            </table>\n          </td>\n        </tr>\n      </table>\n    </body>\n    </html>\n  ",
    "builderQueries": [],
    "authLookups": []
  },
  "invitation zero role name": {
    "subject": "Name creator-1 invited you to join Synthetic Project!",
    "html": "\n    <!DOCTYPE html>\n    <html>\n    <head>\n      <meta charset=\"utf-8\">\n      <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n    </head>\n    <body style=\"margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;\">\n      <table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#f4f4f5;padding:40px 20px;\">\n        <tr>\n          <td align=\"center\">\n            <table width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#ffffff;border-radius:12px;overflow:hidden;\">\n              <tr>\n                <td style=\"background-color:#1a1a2e;padding:24px 32px;\">\n                  <h1 style=\"margin:0;color:#ffffff;font-size:20px;font-weight:600;\">Inlight</h1>\n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:32px;\">\n                  \n      <h2 style=\"margin:0 0 12px;color:#1a1a2e;font-size:18px;font-weight:600;\">You've been invited!</h2>\n      <p style=\"margin:0 0 24px;color:#4a4a68;font-size:14px;line-height:1.6;\">Name creator-1 has invited you to join <strong>Synthetic Project</strong> as <strong>a role</strong>.</p>\n      <a href=\"https://site.example.test/projects/project-1\" style=\"display:inline-block;background-color:#6366f1;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:500;\">View Invitation</a>\n    \n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:16px 32px;border-top:1px solid #e4e4e7;\">\n                  <p style=\"margin:0;color:#a1a1aa;font-size:12px;\">You received this because you have email notifications enabled. You can change this in your <a href=\"https://site.example.test/settings\">profile settings</a>.</p>\n                </td>\n              </tr>\n            </table>\n          </td>\n        </tr>\n      </table>\n    </body>\n    </html>\n  ",
    "builderQueries": [
      {
        "table": "projects",
        "selection": "creator_id",
        "column": "id",
        "value": "project-1",
        "terminal": "maybeSingle"
      },
      {
        "table": "profiles",
        "selection": "display_name, email",
        "column": "user_id",
        "value": "creator-1",
        "terminal": "maybeSingle"
      }
    ],
    "authLookups": []
  },
  "accepted false project title": {
    "subject": "CONGRATULATIONS! You've just been hired!",
    "html": "\n    <!DOCTYPE html>\n    <html>\n    <head>\n      <meta charset=\"utf-8\">\n      <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n    </head>\n    <body style=\"margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;\">\n      <table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#f4f4f5;padding:40px 20px;\">\n        <tr>\n          <td align=\"center\">\n            <table width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#ffffff;border-radius:12px;overflow:hidden;\">\n              <tr>\n                <td style=\"background-color:#1a1a2e;padding:24px 32px;\">\n                  <h1 style=\"margin:0;color:#ffffff;font-size:20px;font-weight:600;\">Inlight</h1>\n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:32px;\">\n                  \n      <h2 style=\"margin:0 0 12px;color:#1a1a2e;font-size:22px;font-weight:700;\">🎉 CONGRATULATIONS!</h2>\n      <h3 style=\"margin:0 0 16px;color:#1a1a2e;font-size:18px;font-weight:600;\">You've just been hired!</h3>\n      <p style=\"margin:0 0 24px;color:#4a4a68;font-size:14px;line-height:1.6;\">Name sender-1 has offered you the role of <strong>Actor</strong> on <strong>a project</strong>.</p>\n      <a href=\"https://site.example.test/projects/project-1\" style=\"display:inline-block;background-color:#6366f1;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:500;\">Respond</a>\n    \n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:16px 32px;border-top:1px solid #e4e4e7;\">\n                  <p style=\"margin:0;color:#a1a1aa;font-size:12px;\">You received this because you have email notifications enabled. You can change this in your <a href=\"https://site.example.test/settings\">profile settings</a>.</p>\n                </td>\n              </tr>\n            </table>\n          </td>\n        </tr>\n      </table>\n    </body>\n    </html>\n  ",
    "builderQueries": [
      {
        "table": "profiles",
        "selection": "display_name, email",
        "column": "user_id",
        "value": "sender-1",
        "terminal": "maybeSingle"
      }
    ],
    "authLookups": []
  },
  "job match zero roles": {
    "subject": "New opportunity matching your skills: Synthetic Job",
    "html": "\n    <!DOCTYPE html>\n    <html>\n    <head>\n      <meta charset=\"utf-8\">\n      <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n    </head>\n    <body style=\"margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;\">\n      <table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#f4f4f5;padding:40px 20px;\">\n        <tr>\n          <td align=\"center\">\n            <table width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#ffffff;border-radius:12px;overflow:hidden;\">\n              <tr>\n                <td style=\"background-color:#1a1a2e;padding:24px 32px;\">\n                  <h1 style=\"margin:0;color:#ffffff;font-size:20px;font-weight:600;\">Inlight</h1>\n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:32px;\">\n                  \n      <h2 style=\"margin:0 0 12px;color:#1a1a2e;font-size:18px;font-weight:600;\">New opportunity for you!</h2>\n      <p style=\"margin:0 0 24px;color:#4a4a68;font-size:14px;line-height:1.6;\">A new job has been posted — <strong>Synthetic Job</strong> — matching your skillset.</p>\n      <a href=\"https://site.example.test/opportunities\" style=\"display:inline-block;background-color:#6366f1;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:500;\">View Opportunity</a>\n    \n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:16px 32px;border-top:1px solid #e4e4e7;\">\n                  <p style=\"margin:0;color:#a1a1aa;font-size:12px;\">You received this because you have email notifications enabled. You can change this in your <a href=\"https://site.example.test/settings\">profile settings</a>.</p>\n                </td>\n              </tr>\n            </table>\n          </td>\n        </tr>\n      </table>\n    </body>\n    </html>\n  ",
    "builderQueries": [],
    "authLookups": []
  },
  "job match empty roles": {
    "subject": "New opportunity matching your skills: Synthetic Job",
    "html": "\n    <!DOCTYPE html>\n    <html>\n    <head>\n      <meta charset=\"utf-8\">\n      <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n    </head>\n    <body style=\"margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;\">\n      <table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#f4f4f5;padding:40px 20px;\">\n        <tr>\n          <td align=\"center\">\n            <table width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#ffffff;border-radius:12px;overflow:hidden;\">\n              <tr>\n                <td style=\"background-color:#1a1a2e;padding:24px 32px;\">\n                  <h1 style=\"margin:0;color:#ffffff;font-size:20px;font-weight:600;\">Inlight</h1>\n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:32px;\">\n                  \n      <h2 style=\"margin:0 0 12px;color:#1a1a2e;font-size:18px;font-weight:600;\">New opportunity for you!</h2>\n      <p style=\"margin:0 0 24px;color:#4a4a68;font-size:14px;line-height:1.6;\">A new job has been posted — <strong>Synthetic Job</strong> — matching your skillset.</p>\n      <a href=\"https://site.example.test/opportunities\" style=\"display:inline-block;background-color:#6366f1;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:500;\">View Opportunity</a>\n    \n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:16px 32px;border-top:1px solid #e4e4e7;\">\n                  <p style=\"margin:0;color:#a1a1aa;font-size:12px;\">You received this because you have email notifications enabled. You can change this in your <a href=\"https://site.example.test/settings\">profile settings</a>.</p>\n                </td>\n              </tr>\n            </table>\n          </td>\n        </tr>\n      </table>\n    </body>\n    </html>\n  ",
    "builderQueries": [],
    "authLookups": []
  },
  "application absent ID": {
    "subject": "Name applicant-1 applied for Actor",
    "html": "\n    <!DOCTYPE html>\n    <html>\n    <head>\n      <meta charset=\"utf-8\">\n      <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n    </head>\n    <body style=\"margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;\">\n      <table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#f4f4f5;padding:40px 20px;\">\n        <tr>\n          <td align=\"center\">\n            <table width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#ffffff;border-radius:12px;overflow:hidden;\">\n              <tr>\n                <td style=\"background-color:#1a1a2e;padding:24px 32px;\">\n                  <h1 style=\"margin:0;color:#ffffff;font-size:20px;font-weight:600;\">Inlight</h1>\n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:32px;\">\n                  \n      <h2 style=\"margin:0 0 12px;color:#1a1a2e;font-size:18px;font-weight:600;\">Name applicant-1 applied for Actor in Synthetic Project!</h2>\n      <a href=\"https://site.example.test/projects/project-1?application=undefined\" style=\"display:inline-block;background-color:#6366f1;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:500;\">Review</a>\n    \n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:16px 32px;border-top:1px solid #e4e4e7;\">\n                  <p style=\"margin:0;color:#a1a1aa;font-size:12px;\">You received this because you have email notifications enabled. You can change this in your <a href=\"https://site.example.test/settings\">profile settings</a>.</p>\n                </td>\n              </tr>\n            </table>\n          </td>\n        </tr>\n      </table>\n    </body>\n    </html>\n  ",
    "builderQueries": [
      {
        "table": "profiles",
        "selection": "display_name, email",
        "column": "user_id",
        "value": "applicant-1",
        "terminal": "maybeSingle"
      },
      {
        "table": "project_roles",
        "selection": "role_name, projects(title)",
        "column": "id",
        "value": "role-1",
        "terminal": "single"
      }
    ],
    "authLookups": []
  },
  "application zero ID": {
    "subject": "Name applicant-1 applied for Actor",
    "html": "\n    <!DOCTYPE html>\n    <html>\n    <head>\n      <meta charset=\"utf-8\">\n      <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n    </head>\n    <body style=\"margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;\">\n      <table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#f4f4f5;padding:40px 20px;\">\n        <tr>\n          <td align=\"center\">\n            <table width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#ffffff;border-radius:12px;overflow:hidden;\">\n              <tr>\n                <td style=\"background-color:#1a1a2e;padding:24px 32px;\">\n                  <h1 style=\"margin:0;color:#ffffff;font-size:20px;font-weight:600;\">Inlight</h1>\n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:32px;\">\n                  \n      <h2 style=\"margin:0 0 12px;color:#1a1a2e;font-size:18px;font-weight:600;\">Name applicant-1 applied for Actor in Synthetic Project!</h2>\n      <a href=\"https://site.example.test/projects/project-1?application=0\" style=\"display:inline-block;background-color:#6366f1;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:500;\">Review</a>\n    \n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:16px 32px;border-top:1px solid #e4e4e7;\">\n                  <p style=\"margin:0;color:#a1a1aa;font-size:12px;\">You received this because you have email notifications enabled. You can change this in your <a href=\"https://site.example.test/settings\">profile settings</a>.</p>\n                </td>\n              </tr>\n            </table>\n          </td>\n        </tr>\n      </table>\n    </body>\n    </html>\n  ",
    "builderQueries": [
      {
        "table": "profiles",
        "selection": "display_name, email",
        "column": "user_id",
        "value": "applicant-1",
        "terminal": "maybeSingle"
      },
      {
        "table": "project_roles",
        "selection": "role_name, projects(title)",
        "column": "id",
        "value": "role-1",
        "terminal": "single"
      }
    ],
    "authLookups": []
  },
  "unknown type": {
    "subject": "Synthetic notification",
    "html": "\n    <!DOCTYPE html>\n    <html>\n    <head>\n      <meta charset=\"utf-8\">\n      <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n    </head>\n    <body style=\"margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;\">\n      <table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#f4f4f5;padding:40px 20px;\">\n        <tr>\n          <td align=\"center\">\n            <table width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"background-color:#ffffff;border-radius:12px;overflow:hidden;\">\n              <tr>\n                <td style=\"background-color:#1a1a2e;padding:24px 32px;\">\n                  <h1 style=\"margin:0;color:#ffffff;font-size:20px;font-weight:600;\">Inlight</h1>\n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:32px;\">\n                  \n      <h2 style=\"margin:0 0 12px;color:#1a1a2e;font-size:18px;font-weight:600;\">Synthetic notification</h2>\n      <p style=\"margin:0 0 24px;color:#4a4a68;font-size:14px;line-height:1.6;\">Synthetic body</p>\n      <a href=\"https://site.example.test\" style=\"display:inline-block;background-color:#6366f1;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:500;\">View on Inlight</a>\n    \n                </td>\n              </tr>\n              <tr>\n                <td style=\"padding:16px 32px;border-top:1px solid #e4e4e7;\">\n                  <p style=\"margin:0;color:#a1a1aa;font-size:12px;\">You received this because you have email notifications enabled. You can change this in your <a href=\"https://site.example.test/settings\">profile settings</a>.</p>\n                </td>\n              </tr>\n            </table>\n          </td>\n        </tr>\n      </table>\n    </body>\n    </html>\n  ",
    "builderQueries": [],
    "authLookups": []
  }
};

type Case = { name: string; type: string; body?: string; data: unknown; baseline?: string; applicationIdText?: string; projectsOverride?: { value: unknown }; projectTitleFallback?: string };

const cases: Case[] = [
  { name: 'ordinary message', type: 'message', body: 'Hello there', data: { sender_id: 'sender-1' } },
  { name: 'shared message', type: 'message', body: 'Shared: Synthetic item', data: { sender_id: 'sender-1' } },
  { name: 'application', type: 'application', data: { applicant_id: 'applicant-1', project_id: 'project-1', role_id: 'role-1', application_id: 'application-1' } },
  { name: 'connection request', type: 'connection_request', data: { sender_id: 'sender-1' } },
  { name: 'invitation', type: 'invitation', data: { sender_id: 'sender-1', project_id: 'project-1', role_id: 'role-1', role_name: 'Actor', project_title: 'Synthetic Project' } },
  { name: 'application accepted', type: 'application_accepted', data: { sender_id: 'sender-1', project_id: 'project-1', role_name: 'Actor', project_title: 'Synthetic Project' } },
  { name: 'job match', type: 'job_match', data: { opportunity_id: 'job-1', opportunity_title: 'Synthetic Job', matched_roles: ['Actor', 'Singer'] } },
  { name: 'invitation zero role name', type: 'invitation', data: { sender_id: 'sender-1', project_id: 'project-1', role_name: 0, project_title: 'Synthetic Project' } },
  { name: 'accepted false project title', type: 'application_accepted', data: { sender_id: 'sender-1', project_id: 'project-1', role_name: 'Actor', project_title: false } },
  { name: 'job match zero roles', type: 'job_match', data: { opportunity_id: 'job-1', opportunity_title: 'Synthetic Job', matched_roles: 0 } },
  { name: 'job match empty roles', type: 'job_match', data: { opportunity_id: 'job-1', opportunity_title: 'Synthetic Job', matched_roles: [] } },
  { name: 'application absent ID', type: 'application', data: { applicant_id: 'applicant-1', project_id: 'project-1', role_id: 'role-1' } },
  { name: 'application zero ID', type: 'application', data: { applicant_id: 'applicant-1', project_id: 'project-1', role_id: 'role-1', application_id: 0 } },
  { name: 'unknown type', type: 'synthetic_other', data: { extra: 'synthetic' } },
];

const validData: Record<string, RecordData> = {
  message: { sender_id: 'sender-1' },
  application: { applicant_id: 'applicant-1', project_id: 'project-1', role_id: 'role-1', application_id: 'application-1' },
  connection_request: { sender_id: 'sender-1' },
  invitation: { sender_id: 'sender-1', project_id: 'project-1', role_id: 'role-1', role_name: 'Actor', project_title: 'Synthetic Project' },
  application_accepted: { sender_id: 'sender-1', project_id: 'project-1', role_name: 'Actor', project_title: 'Synthetic Project' },
  job_match: { opportunity_id: 'job-1', opportunity_title: 'Synthetic Job', matched_roles: ['Actor'] },
};
const stringFields: Record<string, string[]> = {
  message: ['sender_id'],
  application: ['applicant_id', 'project_id', 'role_id', 'application_id'],
  connection_request: ['sender_id'],
  invitation: ['sender_id', 'role_id', 'role_name', 'project_title', 'project_id'],
  application_accepted: ['sender_id', 'project_id', 'role_name', 'project_title'],
  job_match: ['opportunity_id', 'opportunity_title'],
};
const policyCases: Case[] = [
  ...Object.entries(stringFields).flatMap(([type, fields]) => fields.map((field) => ({
    name: `malformed ${type}.${field}`,
    type,
    data: { ...validData[type], [field]: type === 'application' && field === 'application_id' ? [1] : 5 },
    baseline: 'unknown type',
  }))),
  ...[[1, 2], ['Actor', 1], 'dev', {}].map((value, index) => ({
    name: `malformed matched_roles ${index}`,
    type: 'job_match',
    data: { ...validData.job_match, matched_roles: value },
    baseline: 'unknown type',
  })),
  ...[[1, 2], 'text', 5, true, null, 0, false].map((value, index) => ({
    name: `non-object data ${index}`,
    type: 'message',
    data: value,
    baseline: 'unknown type',
  })),
  { name: 'unrelated malformed field', type: 'message', body: 'Hello there', data: { sender_id: 'sender-1', role_name: 5 }, baseline: 'ordinary message' },
  { name: 'unknown type ignores fields', type: 'synthetic_other', data: { sender_id: 5, matched_roles: {} }, baseline: 'unknown type' },
  ...[false, null, ''].map((value) => ({
    name: `application ID ${String(value)}`,
    type: 'application',
    data: { ...validData.application, application_id: value },
    baseline: 'application absent ID',
    applicationIdText: String(value),
  })),
];

const relationValues: Array<{ name: string; value: unknown }> = [
  { name: 'object title', value: { title: 'Synthetic Project' } },
  { name: 'array', value: [{ title: 'Array-only title' }] },
  { name: 'null', value: null },
  { name: 'undefined', value: undefined },
  { name: 'empty title', value: { title: '' } },
  { name: 'number title', value: { title: 5 } },
  { name: 'boolean title', value: { title: false } },
  { name: 'number relation', value: 5 },
];
const relationCases: Case[] = ['application', 'invitation'].flatMap((type) =>
  relationValues.map(({ name, value }, index) => ({
    name: `${type} joined project ${name}`,
    type,
    data: type === 'invitation'
      ? { ...validData.invitation, project_title: 'Payload Project' }
      : { ...validData.application },
    baseline: type,
    projectsOverride: { value },
    projectTitleFallback: index === 0 ? undefined : type === 'application' ? 'your project' : 'Payload Project',
  }))
);

describe('notification email handler baseline', () => {
  it('has exact captured baseline case coverage', () => {
    const names = cases.map(({ name }) => name);
    expect(new Set(names).size).toBe(14);
    expect(Object.keys(capturedBaselines).sort()).toEqual([...names].sort());
  });

  it.each([...cases, ...policyCases, ...relationCases])('$name', async ({ name, type, body, data, baseline, applicationIdText, projectsOverride, projectTitleFallback }) => {
    const sends: SendPayload[] = [];
    const recipientQueries: Query[] = [];
    const builderQueries: Query[] = [];
    const authLookups: string[] = [];
    const captured: { handler?: Handler } = {};
    const fakeEnvironment: Record<string, string> = {
      NOTIFICATION_WEBHOOK_SECRET: 'fake-secret',
      NOTIFICATION_EMAILS_ENABLED: 'true',
      OTHER_NOTIFICATION_EMAILS_ENABLED: 'true',
      SUPABASE_URL: 'https://supabase.example.test',
      SUPABASE_SERVICE_ROLE_KEY: 'fake-service-key',
      RESEND_API_KEY: 'fake-provider-key',
      SITE_URL: 'https://site.example.test',
    };

    const client = {
      from(table: string) {
        let selection = '';
        let column = '';
        let value: unknown;
        const query = {
          select(fields: string) { selection = fields; return query; },
          eq(field: string, input: unknown) { column = field; value = input; return query; },
          async maybeSingle() {
            const entry = { table, selection, column, value, terminal: 'maybeSingle' };
            if (table === 'jobs_notification_email_context' && selection === 'notification_id, application_id, actor_id, recipient_id, role_id, action' && column === 'notification_id' && value === 'notification-1') {
              return { data: null, error: null };
            }
            if (table === 'profiles' && selection === 'email, email_notifications, display_name, jobs_email_frequency' && column === 'user_id' && value === 'recipient-1') {
              recipientQueries.push(entry);
              return { data: { email: 'recipient@example.test', email_notifications: true, display_name: 'Recipient', jobs_email_frequency: 'weekly' }, error: null };
            }
            if (table === 'profiles' && selection === 'email, email_notifications, display_name' && column === 'user_id' && value === 'recipient-1') {
              recipientQueries.push(entry);
              return { data: { email: 'recipient@example.test', email_notifications: true, display_name: 'Recipient' }, error: null };
            }
            builderQueries.push(entry);
            if (table === 'profiles' && selection === 'display_name, email' && column === 'user_id' && typeof value === 'string') {
              return { data: { display_name: `Name ${value}`, email: `${value}@example.test` }, error: null };
            }
            if (table === 'projects' && selection === 'creator_id' && column === 'id' && value === 'project-1') {
              return { data: { creator_id: 'creator-1' }, error: null };
            }
            throw new Error(`Unexpected maybeSingle query: ${JSON.stringify(entry)}`);
          },
          async single() {
            const entry = { table, selection, column, value, terminal: 'single' };
            builderQueries.push(entry);
            if (table === 'project_roles' && column === 'id' && value === 'role-1' &&
              (selection === 'role_name, projects(title)' || selection === 'role_name, project_id, projects(title)')) {
              return { data: { role_name: 'Actor', project_id: 'project-1', projects: projectsOverride ? projectsOverride.value : { title: 'Synthetic Project' } }, error: null };
            }
            throw new Error(`Unexpected single query: ${JSON.stringify(entry)}`);
          },
        };
        return query;
      },
      auth: { admin: { async getUserById(id: string) {
        authLookups.push(id);
        return { data: { user: { email: `${id}@example.test`, user_metadata: {} } }, error: null };
      } } },
    };

    class FakeResend {
      constructor(key: string) {
        if (key !== 'fake-provider-key') throw new Error('Unexpected provider key');
      }
      emails = { send: async (payload: SendPayload) => {
        sends.push(payload);
        return { data: { id: 'fake-email-1' }, error: null };
      } };
    }

    const fakeRequire = (specifier: string) => {
      if (specifier === 'https://esm.sh/@supabase/supabase-js@2') {
        return { createClient: (url: string, key: string) => {
          if (url !== 'https://supabase.example.test' || key !== 'fake-service-key') throw new Error('Unexpected client settings');
          return client;
        } };
      }
      if (specifier === 'npm:resend@4.0.0') return { Resend: FakeResend };
      throw new Error(`Unexpected import: ${specifier}`);
    };

    const source = readFileSync(resolve('supabase/functions/send-notification-email/index.ts'), 'utf8');
    const compiled = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module = { exports: {} };
    runInNewContext(compiled, {
      module,
      exports: module.exports,
      require: fakeRequire,
      Response,
      URL,
      console,
      fetch: () => { throw new Error('Unexpected fetch'); },
      Deno: {
        serve: (handler: Handler) => { captured.handler = handler; },
        env: { get: (key: string) => {
          if (!(key in fakeEnvironment)) throw new Error(`Unexpected environment key: ${key}`);
          return fakeEnvironment[key];
        } },
      },
    }, { filename: 'send-notification-email/index.ts' });

    expect(captured.handler).toBeTypeOf('function');
    if (!captured.handler) throw new Error('Deno.serve did not capture a handler');
    const response = await captured.handler({
      method: 'POST',
      headers: { get: (header) => header.toLowerCase() === 'x-internal-webhook-secret' ? 'fake-secret' : null },
      json: async () => ({ record: { ...((type === 'application' || type === 'application_accepted') ? { id: 'notification-1' } : {}), user_id: 'recipient-1', type, title: 'Synthetic notification', body: body ?? 'Synthetic body', data } }),
    });

    expect(response.status).toBe(200);
    if (type === 'job_match') {
      expect(await response.json()).toEqual({ message: 'Jobs notification held for summary' });
      expect(recipientQueries).toHaveLength(1);
      expect(sends).toHaveLength(0);
      expect(builderQueries).toEqual([]);
      expect(authLookups).toEqual([]);
      return;
    }
    expect(await response.json()).toEqual({ message: 'Email sent', id: 'fake-email-1' });
    expect(recipientQueries).toHaveLength(1);
    expect(sends).toHaveLength(1);
    const sent = sends[0];
    expect(sent.to).toEqual(['recipient@example.test']);
    const expected = capturedBaselines[baseline ?? name];
    expect(expected).toBeDefined();
    let expectedHtml = expected.html;
    let expectedSubject = expected.subject;
    // These captured acceptance fixtures have no role_id, so the builder now
    // uses fixed fallbacks instead of the payload's role and project names.
    if (name === 'application accepted' || name === 'accepted false project title') {
      expectedHtml = expectedHtml.replace('<strong>Actor</strong>', '<strong>a role</strong>')
        .replace('<strong>Synthetic Project</strong>', '<strong>a project</strong>');
    }
    if (applicationIdText !== undefined) {
      const token = 'application=undefined';
      expect(expectedHtml.split(token)).toHaveLength(2);
      expectedHtml = expectedHtml.replace(token, `application=${applicationIdText}`);
    }
    if (projectTitleFallback !== undefined) {
      const token = 'Synthetic Project';
      expect(expectedHtml.split(token)).toHaveLength(2);
      expectedHtml = expectedHtml.replace(token, projectTitleFallback);
      if (type === 'invitation') {
        expect(expectedSubject.split(token)).toHaveLength(2);
        expectedSubject = expectedSubject.replace(token, projectTitleFallback);
      }
    }
    expect(sent.subject).toBe(expectedSubject);
    expect(sent.html).toBe(expectedHtml);
    expect(builderQueries).toEqual(expected.builderQueries);
    expect(authLookups).toEqual(expected.authLookups);
    console.log(JSON.stringify({ case: name, subject: sent.subject, html: sent.html, builderQueries, authLookups }));
  });
});

describe('notification email footer Settings link', () => {
  it.each([
    { name: 'uses the validated origin and fixed Settings path', siteUrl: 'https://site.example.test/path?x=1', href: 'https://site.example.test/settings' },
    { name: 'excludes a quote in the path', siteUrl: 'https://site.example.test/path"value', href: 'https://site.example.test/settings' },
    { name: 'rejects an angle bracket in the hostname', siteUrl: 'https://site.example.test<.invalid', href: 'https://inlight.social/settings' },
    { name: 'falls back for a non-HTTP URL', siteUrl: 'javascript:alert(1)', href: 'https://inlight.social/settings' },
  ])('$name', ({ siteUrl, href }) => {
    const source = readFileSync(resolve('supabase/functions/send-notification-email/index.ts'), 'utf8');
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const module: { exports: { wrapEmailTemplate?: (body: string, siteUrl: string) => string } } = { exports: {} };
    runInNewContext(`${compiled}\nmodule.exports.wrapEmailTemplate = wrapEmailTemplate;`, {
      module, exports: module.exports, Response, URL, console,
      fetch: () => { throw new Error('Unexpected fetch'); },
      require: (specifier: string) => {
        if (specifier === 'https://esm.sh/@supabase/supabase-js@2') return { createClient: () => { throw new Error('Unexpected client'); } };
        if (specifier === 'npm:resend@4.0.0') return { Resend: class {} };
        throw new Error(`Unexpected import: ${specifier}`);
      },
      Deno: { serve: () => {}, env: { get: () => { throw new Error('Unexpected environment read'); } } },
    }, { filename: 'send-notification-email/index.ts' });
    if (!module.exports.wrapEmailTemplate) throw new Error('Missing email template');
    const html = module.exports.wrapEmailTemplate('Example body', siteUrl);
    expect(html).toContain(`<p style="margin:0;color:#a1a1aa;font-size:12px;">You received this because you have email notifications enabled. You can change this in your <a href="${href}">profile settings</a>.</p>`);
    expect(html.match(/<a href=/g)).toHaveLength(1);
  });
});

describe('job match email content builder', () => {
  it.each([...cases, ...policyCases].filter(({ type }) => type === 'job_match'))('$name', async ({ name, type, body, data, baseline }) => {
    const source = readFileSync(resolve('supabase/functions/send-notification-email/index.ts'), 'utf8');
    const compiled = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module: { exports: { buildEmailContent?: (...args: unknown[]) => Promise<{ emailSubject: string; emailBody: string }>; wrapEmailTemplate?: (body: string, siteUrl: string) => string } } = { exports: {} };
    runInNewContext(`${compiled}\nmodule.exports.buildEmailContent = buildEmailContent; module.exports.wrapEmailTemplate = wrapEmailTemplate;`, {
      module, exports: module.exports, Response, URL, console,
      fetch: () => { throw new Error('Unexpected fetch'); },
      require: (specifier: string) => {
        if (specifier === 'https://esm.sh/@supabase/supabase-js@2') return { createClient: () => { throw new Error('Unexpected client'); } };
        if (specifier === 'npm:resend@4.0.0') return { Resend: class {} };
        throw new Error(`Unexpected import: ${specifier}`);
      },
      Deno: { serve: () => {}, env: { get: () => { throw new Error('Unexpected environment read'); } } },
    }, { filename: 'send-notification-email/index.ts' });
    if (!module.exports.buildEmailContent || !module.exports.wrapEmailTemplate) throw new Error('Missing content builder');
    const client = { from: () => { throw new Error('Unexpected database query'); }, auth: { admin: { getUserById: () => { throw new Error('Unexpected auth lookup'); } } } };
    const { emailSubject, emailBody } = await module.exports.buildEmailContent(client, type, 'Synthetic notification', body ?? 'Synthetic body', data, 'https://site.example.test');
    const expected = capturedBaselines[baseline ?? name];
    expect(expected).toBeDefined();
    expect(emailSubject).toBe(expected.subject);
    expect(module.exports.wrapEmailTemplate(emailBody, 'https://site.example.test')).toBe(expected.html);
    expect(expected.builderQueries).toEqual([]);
    expect(expected.authLookups).toEqual([]);
  });
});
