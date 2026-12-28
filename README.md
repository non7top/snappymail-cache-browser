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

## License and attribution

[Apache 2.0](LICENSE). If you use or adapt this plugin, please credit
**non7top** with a link to
<https://github.com/non7top/snappymail-cache-browser>. Redistributions must keep the
[NOTICE](NOTICE) file, as section 4(d) of the license says.
