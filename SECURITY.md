# Security policy

## Reporting a problem

Please do not open a public issue for a security problem. Use
[Report a vulnerability](https://github.com/officialasit/extracover-sdk/security/advisories/new)
on GitHub: only the maintainer sees it. If that page is not there for you, message
the maintainer privately on the [Extra Cover Discord](https://discord.gg/zfvrW5uDj9).
Say what you found and how to reproduce it. You will get a reply as soon as
the maintainer can, and credit in the changelog if you want it.

## What is in scope

- `ec-feature` doing something unsafe on your computer (running a program it
  should not, reading or writing outside the feature folder).
- A way for a feature to get past the rules `ec-feature check` and Extra
  Cover enforce.

## Supported versions

Fixes go into the newest release. Update to it before reporting.
