# M1009: an owner's yes to a small edit in their file is part of the pull request

Twelve lanes own their files, and some changes have their last three lines in somebody else's. The first was
M1250: agents that run on different programs need the places where a conversation starts, and those belong to
three other lanes. All three owners said yes, and `line` still refused, because the map on `dev` had no way to
say it. Changing the map for a few lines means a pull request before and another after.

A pull request can now say:

```
Lent by: YS src/renderer/canvas/CenterPages.tsx, src/renderer/canvas/useBoardVerbs.ts: yes, only the start options
```

- The lane named must be the one that owns the file on `dev`.
- Each file is named by its whole path. A folder or a pattern lends nothing.
- What the owner said is part of the line. Without it the line is refused.
- The lead's files, another lane's state file and the built tables cannot be lent.
- A loan is not a review. The two review lines are still needed.

It is a record, like the review lines: `line` cannot ask the owner whether it is true.

The edit hook is unchanged and knows nothing of loans.

Check: `verify:eight-line` `pr.lent.1`.
