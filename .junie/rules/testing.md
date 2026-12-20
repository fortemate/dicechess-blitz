# Regression tests

- Derive expected results from the player contract or board geometry independently of production code.
- For timing logic use Playwright's controlled clock. Check just before and at the boundary.
  Avoid real sleeps. Assert what the player sees and can do next.
- Include a negative control for a neighboring mode. When a contract changes, retain the original
  regression scenario and its purpose. Do not skip tests or weaken assertions to make a run pass.
- Verify that the new regression fails against the old implementation when practical.
