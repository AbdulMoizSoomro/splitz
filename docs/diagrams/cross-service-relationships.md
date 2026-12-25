# Cross-Service Relationships

This diagram illustrates the class-level interaction between the **Expense Service** and the **User Service**.

```mermaid
classDiagram
    direction LR

    %% Expense Service Context
    namespace Expense_Service {
        class ExpenseService
        class GroupService
        class BalanceService
        class UserClient
        class RestClientUserClient
        class AccountDeletionCheckController
    }

    <<interface>> UserClient

    %% User Service Context
    namespace User_Service {
        class UserController
        class UserService
        class ExpenseServiceClient
    }

    %% Internal Expense Service Relationships
    ExpenseService ..> UserClient : uses (indirectly)
    GroupService --> UserClient : uses
    BalanceService --> UserClient : uses
    UserClient <|.. RestClientUserClient : implements

    %% Cross-Service Interaction (Logical)
    RestClientUserClient --|> UserController : HTTP GET /users/{id}
    RestClientUserClient --|> UserController : HTTP GET /users/bulk
    UserService --> ExpenseServiceClient : uses
    ExpenseServiceClient --|> AccountDeletionCheckController : HTTP GET /users/{id}/deletion-check

    %% Styling
    style Expense_Service fill:#bbf,stroke:#333,stroke-width:2px
    style User_Service fill:#f9f,stroke:#333,stroke-width:2px
```

## Interaction Details

### UserClient Interface

The `UserClient` interface in the Expense Service abstracts the communication with the User Service. This allows the business logic (like `GroupService` and `BalanceService`) to remain decoupled from the specific communication mechanism.

### RestClientUserClient Implementation

The `RestClientUserClient` is the concrete implementation that uses Spring's `RestClient` to make RESTful calls to the User Service endpoints:

- `GET /users/{id}`: To fetch detailed information for a single user.
- `GET /users/bulk`: To fetch information for multiple users simultaneously (used for balancing and group member lists).

Both calls, and the friends lookup, stop waiting after `services.user-service.connect-timeout` (2s) and `services.user-service.read-timeout` (5s). If `user-service` cannot be reached or does not answer in time, the Expense Service responds with a 503 problem detail.

### ExpenseServiceClient

Before `UserService` deletes an account, `ExpenseServiceClient` in the User Service calls `GET /users/{id}/deletion-check` in the Expense Service. The timeouts are `services.expense-service.connect-timeout` (2s) and `services.expense-service.read-timeout` (5s). Without a clear yes the account is kept (ADR 0009).

### Security & Propagation

All cross-service calls are authenticated. The `RestClient` in the Expense Service is configured to propagate the current user's JWT token to the User Service, ensuring that the request is authorized and the context is preserved.
