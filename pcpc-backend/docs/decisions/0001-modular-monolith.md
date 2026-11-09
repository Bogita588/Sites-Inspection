# ADR 0001: Modular monolith

PCPC will begin as a feature-based modular monolith in one Node.js/Express application. This keeps deployment and operations straightforward while enforcing feature ownership and dependency boundaries; independent services can be considered only when real scaling or ownership needs justify them.
