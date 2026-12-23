# M1054: one command says where the run stands

`npm run eight` prints each lane's state, the open pull requests into `dev` with their `verify` and `line`
checks, and whether `dev` is green. A lane with an open pull request is shown from that branch.

`dev` is judged by the last finished `verify` run of a push. The commit that rebuilds the tables starts no run,
so the newest commit often has none.
