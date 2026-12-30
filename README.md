# QCV

A CV for anyone on Qortal, made from what is public on the chain and QDN. Look up a name or address,
or sign in through Qortal Hub for your own. Save it as a PDF or share a link to it.

People can write about themselves and pin their CV. Minter Admins, and minters at level 5 or above, can
nominate someone from the pinned CVs: QCV opens Q-Mintership's nomination form for them.

QCV reads from the node that serves it and nothing else. The only thing it publishes is a person's own
pinned CV, which Hub asks them to approve.

## Links

- `qortal://APP/QCV/cv/<name or address>`: a CV
- `qortal://APP/QCV/pinned`: the pinned CVs

## Development

```bash
npm ci
npm run dev            # reads from a node at 127.0.0.1:12391 (QCV_NODE for another)
npm test
npm run lint
npm run build
npm run package:qapp   # release/qcv-qapp.zip, ready to publish as an APP
```

## Pinned CVs on QDN

One `JSON` resource for each account, identifier `qcv-cv`, under its primary name:

```json
{ "schema": "qcv-pinned-cv-v1", "address": "Q…", "about": "…", "pinnedAt": 0, "updatedAt": 0 }
```

Unpinning publishes `"removed": true` over it with an empty text. A pin counts only while the name that
published it is the primary name of `address`.

## Credits

Inter, SIL Open Font License 1.1 (`public/LICENSE-Inter.txt`). Icons from Google's Material Icons, Apache
License 2.0.
