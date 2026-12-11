# NestJS Best Practices (Dump for worker_m0_1)
Source: /home/postlemons/Documents/GitHub/airbase/.agents/skills/nestjs-best-practices/SKILL.md

Comprehensive best practices guide for NestJS applications. Contains 40 rules across 10 categories, prioritized by impact to guide automated refactoring and code generation.

## Rule Categories by Priority
1. Architecture (CRITICAL) - avoid circular deps, feature modules, module sharing, single responsibility, repository pattern, use events
2. Dependency Injection (CRITICAL) - constructor injection, scope awareness, interface tokens
3. Error Handling (HIGH) - exception filters, NestJS HTTP exceptions, handle async errors
4. Security (HIGH) - validate all input (class-validator), use guards, sanitize output, rate limiting
5. Performance (HIGH) - async lifecycle hooks, caching, optimize DB queries
6. Testing (MEDIUM-HIGH) - testing module, e2e supertest, mock external services
7. Database & ORM (MEDIUM-HIGH) - use transactions, avoid N+1 queries, use migrations
8. API Design (MEDIUM) - DTO and response serialization, interceptors, versioning, pipes
9. Microservices (MEDIUM) - patterns, health checks, queues
10. DevOps & Deployment (LOW-MEDIUM) - config module, structured logging, graceful shutdown
