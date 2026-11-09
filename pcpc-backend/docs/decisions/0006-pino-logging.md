# ADR 0006: Pino structured logging

PCPC will use Pino for structured application logs and pino-http for request logging. Request IDs are attached to log records, sensitive values are redacted, and pretty output is enabled only during development.
