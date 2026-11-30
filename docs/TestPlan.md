# BookHaven Sprint 4 and Sprint 5 Test Plan

## ChangeLog

| Version | Date | Author | Change |
|---|---|---|---|
| 1.0 | 2026-11-08 | Team BookHaven | Initial Sprint 4 test plan covering MVP implementation and verification |
| 1.1 | 2026-11-29 | Cindy Cardona | Added Sprint 5 wishlist, order history, refund validation, and automated test results |

## 1 Introduction

This plan defines verification for the BookHaven React/Express/PostgreSQL MVP. It covers account management, listing moderation, search, cart and checkout, orders, fulfillment, refunds, reviews, and wishlists.

### 1.1 Scope

#### 1.1.1 In-Scope

- Role-based authentication and authorization.
- Seller listings and administrator moderation.
- Buyer search, wishlist, cart, checkout, order history, and refund requests.
- Seller fulfillment and refund decisions.
- Administrator order/refund oversight.
- Backend unit/API tests, Postman checks, and critical browser flows.

#### 1.1.2 Out-of-Scope

- Production payment-provider certification.
- Production email delivery.
- Production hosting, scaling, and mobile applications.
- Real card data.

### 1.2 Quality Objective

The objective is a reliable, role-isolated MVP with transactional stock handling, explicit state transitions, clear validation errors, and traceable test evidence for every SRS functional requirement.

### 1.3 Roles and Responsibilities

| Name | Net ID | GitHub username | Role |
|---|---|---|---|
| TODO | TODO | TODO | Product owner / requirements |
| TODO | TODO | TODO | Backend and database |
| TODO | TODO | TODO | Frontend |
| TODO | TODO | TODO | QA and documentation |

## 2 Test Methodology

### 2.1 Overview

Testing follows an Agile, sprint-based workflow. Each feature is tested at the smallest useful level, then through API integration and finally through critical browser workflows. Failures are fixed before the feature is marked complete.

### 2.2 Test Levels

- Unit: password hashing, token parsing, ISBN validation, validation helpers.
- API/integration: Express routes, database state, authorization, status transitions, and error responses.
- E2E: login, search, cart, checkout, order history, refund request, seller decision.
- Manual: production-like browser and database setup checks not practical to automate.

### 2.3 Bug Triage

Critical: data loss, unauthorized access, incorrect payment/order state, or an MVP flow blocked. High: a required role workflow fails. Medium: recoverable validation or UI issue. Low: cosmetic or documentation issue. The team fixes Critical and High defects before release.

### 2.4 Suspension Criteria and Resumption Requirements

Suspend execution when the database cannot start, the API cannot boot, test data is corrupt, or authentication is unavailable. Resume after the environment is repaired, schema is applied, seed data is loaded, and the health and login checks pass.

### 2.5 Test Completeness

Completion requires every REQ-001 through REQ-057 to have an implementation mapping and at least one test case or documented manual check. All automated tests must pass, and unresolved Critical/High defects are prohibited.

Completion requires all in-scope Sprint 4 and Sprint 5 requirements to have an implementation mapping and at least one test case or documented manual check. All automated tests must pass, and unresolved Critical/High defects are prohibited.

## 3 Test Deliverables

- `backend/tests/*.test.ts`
- `tests/postman/sprint4_collection.json`
- `docs/TestCases.md`
- `docs/RTM.md`
- `docs/RTM.csv`
- This test plan
- Automated test output and final README commands

## 4 Resource & Environment Needs

### 4.1 Testing Tools

- Node.js LTS and npm
- TypeScript and `tsx`
- Node test runner
- PostgreSQL 16 or newer
- Postman/Newman for collection execution
- Playwright for browser E2E execution
- Chrome or another current browser

### 4.2 Test Environment

Use a local PostgreSQL database named `bookhaven_test` where possible. Configure it through environment variables and seed it with non-production accounts. The API runs on `http://localhost:3000`; Vite runs on `http://localhost:5173`.

## 5 Terms/Acronyms

- API: Application Programming Interface
- E2E: End-to-end
- MVP: Minimum Viable Product
- RTM: Requirements Traceability Matrix
- SRS: Software Requirements Specification
- UI: User Interface

## 6 Buyer Order and Refund Testing

### 6.1 Testing Completed

Cindy Cardona created seven integration tests in `backend/tests/orders.test.ts` to test buyer order history and refund requests.

The tests check:
- Login requirements for order history and refunds.
- Buyer order history responses.
- Empty order history for another buyer.
- Refund requests without a reason.
- Invalid and nonexistent order IDs.

### 6.2 Test Results

- Total tests: 7
- Passed: 7
- Failed: 0

TC-023 initially returned HTTP 500 because the refund endpoint reused one SQL
parameter as both a buyer ID and a text refund reason. The query in
`backend/src/orders.ts` was corrected to bind the refund reason separately.
The test was rerun against PostgreSQL and returned the expected HTTP 404.

The post-Sprint-4 additions (comparison, quantity/tax checkout, seller price
validation, buyer order editing/returns, and administrator order intervention) are implemented but
still require dedicated seeded integration fixtures before being marked Pass.

## 7 Sprint 5 Buyer Feature Testing

### 7.1 Wishlist Testing

The wishlist was improved to provide a cleaner layout and a more user-friendly experience.

Manual testing covered:
- Displaying book covers, prices, and available stock.
- Adding saved books directly to the cart.
- Preventing unavailable books from being added to the cart.
- Confirming and canceling wishlist removal.
- Saving the user's confirmation preference.

### 7.2 Order History Testing

The order history page was updated to improve navigation and readability.

Manual testing covered:
- Searching by book title and order number.
- Filtering refund requests.
- Sorting orders by newest and oldest.
- Handling empty search results.
- Clearing search filters.
- Shipping address validation.
- Displaying refund deadlines.
- Preventing expired and empty refund requests.
- Refund approval, rejection, and store credit updates.

### 7.3 Backend Integration and Security Testing

Six additional integration tests were added to
`backend/tests/orders.test.ts`.

The tests check:
- Refund deadline responses.
- Invalid refund methods.
- Whitespace-only refund reasons.
- Unauthorized refund requests for another buyer's order.
- Duplicate refund requests.
- Expired refund requests.

### 7.4 Bug Fixes

During testing, the refund endpoint incorrectly returned
404 for certain existing orders due to inconsistent buyer
ID data types.

The comparison in `backend/src/orders.ts` was updated to
compare both IDs as strings while preserving ownership
validation.

Temporary test orders were also introduced to reduce
dependency on manually created database records. These
orders are deleted after testing.

### 7.5 Test Results

| Test Category | Passed | Failed |
|---|---|---|
| Authentication | 5 | 0 |
| Orders and refunds | 13 | 0 |
| Reviews | 6 | 0 |
| Sprint 5 tests | 4 | 0 |
| Wishlist | 5 | 0 |
| Total | 33 | 0 |

All 33 backend automated tests passed locally.

Manual wishlist, order history, and refund test results
are documented in `docs/TestCases.md` and
`docs/TestCase_Results.csv` under TC-040 through TC-065.

The automated integration tests require a configured
test database and seeded buyer account. Full project-wide
automated browser regression testing has not been verified
as part of this contribution.
