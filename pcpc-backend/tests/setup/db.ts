// Test-only database helpers. NEVER import this from src/.
import { sql } from 'drizzle-orm';
import { db } from '../../src/database/index.js';
import { organisations, projects, users } from '../../src/database/schema/index.js';
import { newId } from '../../src/shared/utils/uuid.js';

/**
 * Empties every non-lookup table. Lookup/config tables (disciplines, roles,
 * permissions, role_permissions) are kept.
 *
 * TEST-ONLY: audit_logs is append-only and its triggers block TRUNCATE for
 * every role. Here, inside ONE transaction on ONE connection, we disable the
 * user triggers, truncate all tables in a single multi-table TRUNCATE (needed
 * because audit_logs references users and projects), then re-enable them.
 * If anything fails, the transaction rolls back and the triggers stay enabled.
 * Production code must never do this.
 */
export async function resetDatabase(): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`ALTER TABLE audit_logs DISABLE TRIGGER USER`);
    await tx.execute(sql`
      TRUNCATE TABLE
        audit_logs,
        refresh_tokens,
        idempotency_keys,
        reference_counters,
        attachments,
        progress_recommendations,
        progress_reports,
        report_requests,
        extension_requests,
        document_revisions,
        documents,
        instruction_responses,
        user_tokens,
        instruction_emails,
        alert_log,
        alert_preferences,
        email_preferences,
        guest_page_codes,
        guest_pages,
        access_link_codes,
        access_links,
        notification_deliveries,
        notification_preferences,
        notifications,
        instructions,
        observations,
        suggestions,
        site_visit_attendees,
        visit_followup_lines,
        instruction_replies,
        instruction_reply_reviews,
        site_visits,
        project_members,
        project_organisations,
        project_slug_history,
        project_phase_history,
        user_system_roles,
        system_settings,
        projects,
        users,
        organisation_logos,
        organisations
    `);
    await tx.execute(sql`ALTER TABLE audit_logs ENABLE TRIGGER USER`);
  });
}

// Minimal inserts for 2A-2 tests. Full factories come in Stage 2A-3.

export async function insertProject(reference = `PRJ-${newId()}`.toUpperCase()): Promise<string> {
  const [row] = await db
    .insert(projects)
    .values({ reference, name: `Project ${reference}`, slug: reference.toLowerCase() })
    .returning({ id: projects.id });
  if (!row) throw new Error('insertProject failed');
  return row.id;
}

export async function insertUser(): Promise<string> {
  const [org] = await db
    .insert(organisations)
    .values({ name: `Org ${newId()}`, type: 'pleng' })
    .returning({ id: organisations.id });
  if (!org) throw new Error('insert organisation failed');
  const [user] = await db
    .insert(users)
    .values({ organisationId: org.id, email: `${newId()}@test.local`, fullName: 'Test User' })
    .returning({ id: users.id });
  if (!user) throw new Error('insertUser failed');
  return user.id;
}
