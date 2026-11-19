# Company Adapter Contract

Each company owns `extension/lib/companies/<id>.js`,
`research/company-audit-20260913/<id>.json`, and optional company-prefixed test
fixtures. Register through `JobfillAuditedAdapters.register(config)` in an IIFE.
The shared runtime is loaded after site-adapters.js and before company files.

```js
(function (root) {
  root.JobfillAuditedAdapters.register({
    id: "example", name: "Example", hosts: ["example.com"],
    routes: ["/resume"],
    evidenceLevel: "authenticated_dom_observed",
    rootSelector: "form.resume", // Must match exactly one visible root.
    fields: [
      { path: "basic.fullName", selector: "input[name=name]", kind: "text" },
      { path: "basic.idNumber", selector: "input[name=id]", kind: "text", sensitive: true },
      { path: "basic.gender", selector: "select[name=gender]", kind: "native-select" }
    ],
    groups: [
      { path: "education", selector: ".education-record", fields: [
        { path: "school", selector: "input[name=school]", kind: "text" }
      ] }
    ],
    manual: [{ field: "files", reason: "user_upload_only" }]
  });
})(globalThis);
```

Selectors must come from live DOM evidence, never guesses or copied generic
labels. Routes match a pathname prefix (or the pathname + hash for hash routes),
not query strings. Include exact hostnames. `rootSelector: null` disables writes
when an editable form was not observed. Each field selector is scoped to the
root or repeated record. Only unique visible controls are writable. Supported
automatic kinds are `text`, `textarea`, and `native-select`. Custom selects,
dates, radios, rich editors and dependent controls stay in `manual` unless the
shared runtime explicitly supports them with tests. Do not auto-add, remove,
save or submit records. Missing/extra record counts require user review.

The runtime reads canonical schema paths, only confirmed wrapped values or
explicit local primitive values, never page prefill. Sensitive fields may be
written only from confirmed local values after the user starts the fill; mark
them in the report without exposing values. It clears controllable mapped
fields before refill, and reads the resulting value back. Reports must not
include profile values.

Audit JSON should contain company, inspectedAt, URLs without secrets, observed
page states, field metadata/selectors (no user values), repeat boundaries,
validation attributes, manual controls, limitations and verification layers.
Never persist cookies, tokens, account names, complete HTML or page snapshots
containing personal data. Website navigation/edit-view opening is allowed;
no real filling, clearing, save, upload, submit, agreement or login actions.
