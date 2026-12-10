# M882: build provenance for the DMGs (IN2)

Lane IN of the user-ready run. `publish` attests both versioned DMGs with
`actions/attest-build-provenance@v4` before `gh release create`, so no release goes out with files
nobody can trace. The versionless copies are the same bytes, so the same attestation covers them
(an attestation names a digest, not a file name).

It needs no secret. The job asks for `id-token: write` (the OIDC token Sigstore signs with) and
`attestations: write`, and restates `contents: write`, because a job's permissions replace the
workflow's. The release notes and the install guide give the check a person runs:

```sh
gh attestation verify Terminal-Canvas-arm64.dmg --repo alexnieves-cs/terminal-canvas
```

This is not an Apple signature: Gatekeeper still blocks the first launch until signing lands. It
is the stand-in the plan names until then. `verify:package attest.1` pins the order, the subject
path, the permissions and the guide's line. The first release after 6.4.0 is the first with an
attestation; a release run proves the step itself, since PR runs skip `publish`.
