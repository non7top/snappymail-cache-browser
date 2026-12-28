# snappymail-cache-browser

A [SnappyMail](https://github.com/the-djmaze/snappymail) plugin that makes mail appear
instantly: lists and opened messages come from the browser while the server is asked for changes.

It saves only while the user is logged in with "remember me".

## Install

Unpack `cache-browser-X.Y.Z.tgz` from the
[latest release](https://github.com/non7top/snappymail-cache-browser/releases/latest)
into `data/_data_/_default_/plugins/`, then enable the plugin in the admin panel
or in `configs/application.ini`:

```
[plugins]
enable = On
enabled_list = "cache-browser"
```

Tested with SnappyMail 3.3.3. The plugin depends on SnappyMail internals, so run
the tests again after an upgrade.

## Verify a release

```
gh attestation verify cache-browser-X.Y.Z.tgz --repo non7top/snappymail-cache-browser
```

```
cosign verify-blob --bundle cache-browser-X.Y.Z.tgz.cosign.bundle \
  --certificate-identity-regexp '^https://github\.com/non7top/snappymail-cache-browser/\.github/workflows/release\.yml@.+$' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com cache-browser-X.Y.Z.tgz
```

## What is saved

| What | Where | Limit |
|---|---|---|
| message lists | `localStorage` | browser quota |
| opened messages, without attachments | `IndexedDB` | the 500 last saved, up to 1M characters each |

- The data is **not encrypted**: anyone with access to the browser profile can read it.
- Logout erases everything. Closing the tab does not.
- Deleting or moving messages drops their saved copies.
- Changes made in another mail client show up after the server has answered.

## Development

```
make test
make lint
```

Both run in containers. The test starts SnappyMail and a throwaway Dovecot and
drives them with Puppeteer; screenshots stay in
`/tmp/snappymail-cache-browser-test/shots`.

## License

Apache License 2.0; see [LICENSE](LICENSE) and [NOTICE](NOTICE).

## Attribution & Prior Art

This section is a request. It does not alter the license: the official published text of the license named in [LICENSE](LICENSE) applies verbatim.

The core concept, architecture, and workflow design behind this project were
originally conceived and designed by Vladimir Berezhnoy <non7top@gmail.com>
(https://github.com/non7top).
If you build upon these ideas, create a derivative implementation, or
incorporate them into another tool, please include a credit in your
project's README, release notes, or prior art section:

> Inspired by prior work by Vladimir Berezhnoy (https://github.com/non7top)

### Reciprocal Credit

I strive to give proper credit to the tools, patterns, and prior art that
inspire my own work. If you notice any missing or incomplete attribution in this
project, please open an issue or reach out directly at non7top@gmail.com so I
can promptly correct it.
