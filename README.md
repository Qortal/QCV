# QCV

A CV for anyone on Qortal, made from what is public on the chain and QDN: who they are, what they made
and hold, and since when. Look up a name or address,
or sign in through Qortal Hub for your own. Save it as a PDF or share a link to it.

Anyone can pin their CV, minter or not, with a few words about themselves, up to three pictures and links.
A pinned CV holds a copy of itself, so it opens at once; its owner can update it. The pinned CVs can be
narrowed to members of the MINTER group or to everyone else. Minter Admins, and minters at level 5 or above,
can nominate someone from there: QCV opens Q-Mintership's nomination form for them.

QCV is dark until someone chooses the light theme. The PDF is made in the theme on screen.

QCV reads from the node that serves it and nothing else. The only things it publishes are a person's own
pinned CV and its pictures, which Hub asks them to approve.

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
{
  "schema": "qcv-pinned-cv-v1",
  "address": "Q…",
  "about": "…",
  "links": [{ "url": "qortal://… or https://…", "title": "…" }],
  "pictures": [{ "slot": 1, "at": 0, "text": "…" }],
  "experience": [{ "key": "app:Q-Example", "note": "…" }],
  "pinnedAt": 0,
  "updatedAt": 0,
  "snapshot": { "at": 0, "made": 0, "…": "src/lib/cv/snapshot.ts" }
}
```

`links`, `pictures`, `experience` and `snapshot` may be missing. A record is kept under 25,000 bytes. Each
picture is an `IMAGE` resource of its own, identifier `qcv-picture-1` to `-3`; `at` is when it was last
changed.

`experience` is what the owner chose for the timeline, up to 15, each by its key (`src/lib/cv/experience.ts`)
with a line of their own if they wrote one. Titles and dates are never in it: they come from the CV. Without
it, QCV shows everything when that is up to 12 entries; of more, the milestones, the first site and the newest
three, the two biggest groups and the first piece of work. Everything else is always behind "Show more".

`snapshot` holds what takes long to read: the counts of transactions, when each name was got and how much is
published under it, the connections, the Q-Assets it created, and the work on QDN. The level, blocks minted,
MINTER membership, groups, QORT and Q-Assets held, and which names the account owns are always read from the
node. QORT minted is never in it: anyone can read a record.

Of the connections it holds the first 12 on each side and how many there are. "See all" reads the account's
payments from the node, every one of them, and lists everyone with the QORT that went each way. The web
goes by those amounts too, or by the number of payments. They are never in the saved copy, where anyone could
write any figure: a pinned CV reads the payments when it is opened.

Unpinning publishes `"removed": true` over the record with an empty text. A pin counts only while the name
that published it is the primary name of `address`.

## QORT held and minted

QCV shows these two figures only to a signed-in member of the MINTER group at level 5 or above (`seesQort` in
`src/lib/minters.ts`), and never puts them in a PDF or a pinned CV. This is a rule of the app: the chain itself is
public.

The chain keeps no record of what an account earned by minting. QCV works it out (`src/lib/cv/qort.ts`,
`minted.ts`): the balance now, less all that the account's transactions moved, fees and settled asset orders
included. What is left reached it as block rewards. An account that never minted comes to exactly 0. With over
60,000 transactions an account's aren't all read, and QCV gives no figure.

## Credits

Inter, SIL Open Font License 1.1 (`public/LICENSE-Inter.txt`). Icons from Google's Material Icons, Apache
License 2.0.
