# ADR 0002: Drizzle ORM with pg

PCPC will use PostgreSQL through the `pg` connection pool and Drizzle ORM. Drizzle provides typed query construction and migrations while retaining the option to use parameterised SQL where justified; production schema changes will be migration-driven, never automatic synchronisation.
