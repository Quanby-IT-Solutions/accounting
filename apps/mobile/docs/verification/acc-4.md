# ACC-4 verification record

Ticket: **ACC-4 Register a new account** (QUANBY-189). Dependency ACC-2 done.
How it works: [`../registration.md`](../registration.md).

## Acceptance criteria

| Criterion | Evidence (`test/registration_test.dart`) |
| --------- | ---------------------------------------- |
| `POST /registration` once, double taps disabled, then explicit sign-in | "posts once with only name, email and password, then signs in", "a second submit while one is running sends nothing" |
| Created but sign-in fails: sign-in screen, email filled, no second registration | "created but sign-in fails…", "created but sign-in failed lands on sign-in, email filled" |
| Only what the server grants | no workspace header is sent and no company call is made; routing rules are the existing ones |
| Policy refusal shows the server's message | "a policy refusal carries the server's specific messages", "a policy-breaking password is sent and refused in words" |

## Not run

No run against a backend, emulator or phone: client tests with a stub Dio
adapter only.
