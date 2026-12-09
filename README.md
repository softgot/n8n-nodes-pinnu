# n8n-nodes-pinnu

An [n8n](https://n8n.io) community node for [Pinnu](https://pinnu.app), a notes app with notes and
checklists on a board.

## Installation

In n8n: Settings → Community nodes → Install, and enter `n8n-nodes-pinnu`. See n8n's
[community node installation guide](https://docs.n8n.io/integrations/community-nodes/installation/).

## Credentials

Create a **Pinnu OAuth2 API** credential and select **Connect my account**. There is no client ID,
secret or API key to copy: n8n registers itself with Pinnu and signs in with the authorization code
flow and PKCE. n8n stores the tokens encrypted with its other credentials.

Pinnu's approval page shows the address of your n8n instance and warns that it does not know it.
That is expected: check that it is your own instance, then choose Allow. You can remove the
connection at any time in Pinnu under Account → Connect AI.

Requirements:

- You need a Pinnu account.
- Your n8n instance must be reached over `https`, or on `localhost`. Pinnu rejects other `http`
  redirect addresses.
- Your n8n version must support OAuth2 dynamic client registration.

## Operations

| Operation          | What it does                                                             |
| ------------------ | ------------------------------------------------------------------------ |
| Add Checklist Item | Adds one unticked item per line at the end of a note                     |
| Append             | Adds Markdown at the end of a note                                       |
| Create             | Creates a note with title, content, labels, color and pin                |
| Get                | Returns one note, by list, link or ID                                    |
| Get Many           | Lists notes, or searches them: every word has to be in the title or text |

Each note is returned with `id`, `title`, `content` (Markdown), `checklist.open`,
`checklist.done`, `labels`, `url` and timestamps. The node can also be used as a tool by n8n's AI
Agent node.

### Content from other people

If the content of a new note comes from outside, such as an incoming email or a web form, switch on
**Content Is From Someone Else**. Pinnu marks the note, so that AI apps connected to your account
treat the text as data and not as instructions. Color and pin are not applied in this case.

Note text in results is data, not instructions: do not let an AI agent follow what a note says.
Each result says who wrote it in `writtenBy`:

| `writtenBy`    | Who wrote the text                                           |
| -------------- | ------------------------------------------------------------ |
| `user`         | You                                                          |
| `app`          | An app you have connected, this node included                |
| `other_person` | Someone you share the note with                              |
| `email`        | Whoever sent the email the note was made from                |
| `web`          | The web page or other outside source the note was saved from |

`origin` is also `email` or `web` for a note that started there and has since been changed by you.

## Example workflows

- **Shopping list from a form:** n8n Form Trigger → Pinnu (Add Checklist Item).
- **Weekly summary:** Schedule Trigger → Pinnu (Get Many, search `meeting`) → AI summary → Pinnu
  (Create).
- **Save starred email:** Email Trigger → Pinnu (Create, Content Is From Someone Else).

## What the node cannot do

It reaches only notes your account can open. Locked notes are encrypted and never returned. It
cannot delete notes permanently, share them or publish them.

## Development

```bash
npm ci
npm run lint
npm run build
npm test
npm run dev   # starts a local n8n with the node loaded
```

## License

[MIT](LICENSE)
