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
- A loan is not a review. The two review lines are still needed, so `Lane: none`, which has none, cannot borrow.
- An answer nobody gave does not count: `<what they said>`, a dash, "pending". The same now holds for the two
  review lines, which passed as "pending" until this.

It is a record, like the review lines: `line` cannot ask the owner whether it is true. It names no commit and has
no size either, so an edit that grows after the yes must be shown to the owner again.

The edit hook is unchanged and knows nothing of loans. The lane writes the lines as a patch, the owner says yes to
that patch, and `git apply` puts it in.

Check: `verify:eight-line` `pr.lent.1`, and `pr.record.1` for the pending review.
