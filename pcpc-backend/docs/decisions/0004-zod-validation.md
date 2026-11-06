# ADR 0004: Zod validation

Zod will validate environment variables and incoming request data at runtime. Schemas are colocated with their feature or configuration boundary, and invalid input is converted into the standard validation error response.
