# ADR 0005: API response envelope

All API success responses use `{ success: true, data, meta }` and all API errors use `{ success: false, error: { code, message, details }, requestId }`. A consistent envelope simplifies frontend handling, diagnostics and API documentation.
