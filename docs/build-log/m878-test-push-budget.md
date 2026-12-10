# M878: a test alert never spends the alert budget

Part of the user-ready run ([RUN.md](../user-ready/RUN.md), lane FB). A follow-up the critic
found while reviewing WF7 (M857, webhook alerts), plus one runner race found on the way.

## Why

`tc phone-test` reaches the app over the local control socket, and any process on the Mac can
use that socket, an agent included. Each test push was counted toward the phone's hourly limit
(12 pushes an hour). So something that called `tc phone-test` once a minute for twelve minutes
used up the hour's budget, and the real "an agent needs you" pushes were then throttled for the
rest of the hour, with nothing shown. The webhook's test (M857) was already kept outside its
budget. This change gives the phone the same rule.

## What changed

- **`main/phone-alerts.ts`**: `test()` keeps its own one-a-minute gap and is no longer recorded
  in `sent` or checked against `HOURLY_MAX`. A test push can still go out at most once a
  minute, so the socket cannot flood a topic. It can no longer quiet the real alerts.
- **`main/auto-check-runner.ts`**: an aborted check now fails because the runner says so
  (`error: 'the run stopped the check before it finished'`), never because of the shell's exit
  code. On the Mac runner the group kill once reached `sleep` but not the shell. The shell
  printed `Killed: 9` and went on to `exit 0`, so the stopped check read as a pass. This was
  `auto.check.14`, red on PR #198, which has no app change. A timeout already worked this way.

## Checks

- `verify:mcp push.test.1`: more test pushes than the cap, a minute apart, all go out, and a
  real needs-you push still sends after them. It was red before the fix (the 13th test was
  refused, and the real push read `throttled`).
- `verify:auto auto.abort.1`: an aborted check fails with an error that names the stop. It was
  red before the fix (`{"exitCode":null,"output":""}`, with no error).
- `push.3` and `auto.check.14` are unchanged and still pass.
