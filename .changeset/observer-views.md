---
'@tanstack/query-core': patch
'@tanstack/react-query': patch
---

Result readers keep their own result and their own memos for `select` and `placeholderData`. This makes renders and updates in React faster and removes a lot of code.

Some rare cases change. If `select` fails for placeholder data, or for the first data of a key that was pending, `data` is `undefined` instead of the last selection of another query key. If data arrives between a render and its commit, `select` runs once more for the same data. A placeholder shares its structure with the previous placeholder before `select` runs, so an equal inline placeholder does not run `select` again.
