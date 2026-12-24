# W3C test cases used by test/fidelity.mjs

These files are copied unchanged from the web-platform-tests project
(https://github.com/web-platform-tests/wpt, commit de4c887, December 9, 2026), folders
`accname/name`, `wai-aria/role` and `html-aam`. They are covered by the license in `LICENSE.md`.

Only cases written as plain markup are included. Each case carries the accessible name
(`data-expectedlabel`) or role (`data-expectedrole`, or the class `ex-generic`) that a screen reader
should receive. `test/fidelity.mjs` removes the script tags, which only report results to the W3C
test runner, and compares Anuvak's answer with the expected one.

Not included: tentative cases, cases whose markup is built by script, and shadow DOM cases.
