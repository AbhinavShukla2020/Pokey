# Putting Pokey online for friends

What it needs: one small machine that is always on, one disk that survives restarts, and https. Nothing here has been
deployed yet. Prices were read from the hosts' own pages in December 2026; check them before you add a card.

## Which host

| | A month, about | Good | Less good |
|---|---|---|---|
| **[Fly.io](https://docs.fly.io/about/pricing)** (recommended) | **$3.85**: 512 MB machine $3.69, 1 GB disk $0.15 | cheapest, https address included, daily copies of the disk | set up in the terminal |
| [Railway](https://railway.com/pricing) | $5, with $5 of use included | set up in the browser | a short break at every update |
| [Render](https://render.com/pricing) | $7.25: machine $7, 1 GB disk $0.25 | simplest pages | dearest, also a short break |

Data sent out costs extra on Fly ($0.02 per GB) and on Railway (part of its included use). For a group of friends that is cents.

**Not Modal.** It is good for solver runs and wrong for this. Its volumes have no file locks across machines, the last writer wins, and
changes are saved every few seconds, so the database of accounts could lose data. It also cuts web requests at 150 seconds, and it starts and stops machines as it likes.

Run exactly **one** copy. Two copies would each have a database of their own.

## 1. Prepare Fly

1. Make an account at fly.io and add a card. Install the tool: `brew install flyctl`, then `fly auth login`.
2. Pick a name. In `server/fly.toml` put it in both places that say `pick-a-name`, and pick a region near you.
3. In the `trainer` folder: `fly apps create the-name-you-picked`

Your address is `https://the-name-you-picked.fly.dev`.

## 2. Google sign-in

At [console.cloud.google.com](https://console.cloud.google.com), free:

1. Make a new project, for example "Pokey".
2. Open **Google Auth Platform** and choose **Get started**. App name Pokey, your email as support address, audience **External**, your email as contact.
3. Under **Data access** add nothing. Pokey asks only for `openid`, `email` and `profile`.
4. Under **Audience** press **Publish app**. With only those three nothing has to be reviewed. Left on "Testing" it should work for friends too.
   Publishing does not let strangers in: Pokey's own invite code or list does that.
5. Under **Clients** choose **Create client**, type **Web application**. Under **Authorized redirect URIs** add exactly

       https://the-name-you-picked.fly.dev/api/google/callback

   Same letters, https, no slash at the end. Leave "JavaScript origins" empty.
6. Copy the client ID and the client secret now. The secret is shown only once.

Until Google has checked your branding, its page may show the web address instead of "Pokey". That does no harm.
([Google's own guide](https://developers.google.com/identity/openid-connect/openid-connect))

## 3. A Claude key only for this site

Everybody's tutor questions are paid with this key. In the [Claude Console](https://platform.claude.com):

1. [Settings, Workspaces](https://platform.claude.com/settings/workspaces): make a workspace "Pokey site".
2. [Spend limits](https://platform.claude.com/spending/spend-limits): under workspace limits select it and set a monthly limit, for example $30. This is
   the wall that holds even if something in Pokey is wrong.
3. [API keys](https://platform.claude.com/keys/api-keys): create a key with that workspace as its scope. It is shown once.
4. If there is no credit yet, [buy some](https://platform.claude.com/spending/billing) ($5 or more), and leave automatic reload off.

Pokey's own limits are $1 a day for each person and $5 a day together. $5 every day would be about $150 a month, so the
Console limit is the one that decides the worst month.

## 4. Enter the secrets yourself

Never put these in a chat, a file in git or `fly.toml`. Run this in the `trainer` folder, paste the lines with your values, then press Return and Ctrl-D:

    fly secrets import --config server/fly.toml

    ANTHROPIC_API_KEY=...
    GOOGLE_CLIENT_ID=...
    GOOGLE_CLIENT_SECRET=...
    OWNER_EMAILS=the Google address you sign in with
    INVITE_CODE=a long random word for your friends

Instead of the invite code, `ALLOW_EMAILS=ana@example.com,ben@example.com` lets in only those Google addresses. With neither, the server refuses to
start while it has a key.

## 5. Start

    fly deploy . --config server/fly.toml --dockerfile server/Dockerfile --ignorefile server/Dockerfile.dockerignore --remote-only --ha=false
    fly logs --config server/fly.toml

The log should say `Google sign-in: on`, `Owners named: 1` and `Tutor: on`. The same deploy command brings later updates online.

## 6. Check, before you invite anybody

1. Open the address and choose **Continue with Google** with the owner's address. **Friends** appears in the menu (on a phone under More).
2. Ask the tutor one question. The cost appears on Friends.
3. On another phone sign in as somebody else with the invite code. They must see the notice first and must not see Friends.
4. Send friends the address and the code. Hands from the claude.ai version do not come along: that is a separate place.

## Looking after it

* **Copies:** Fly copies the disk daily; `fly.toml` keeps 14 days. `fly volumes list` and `fly volumes snapshots list <id>` show them.
* **Forgotten password:** `fly ssh console --config server/fly.toml -C "node src/set-password.js ana@example.com"`. Nothing is ever sent by email.
* **Google says `redirect_uri_mismatch`:** the address in step 2.5 is not letter for letter the one the log prints.
* **A key got out:** delete it in the Console, make a new one, repeat step 4. The Google secret likewise.
* **Stop the tutor at once:** `fly secrets set TUTOR=off --config server/fly.toml`.

## The other two hosts

Same variables, and also `TRUST_PROXY=1` and `PUBLIC_ORIGIN=https://your-address`. Folder `trainer`, Dockerfile `server/Dockerfile`, disk at `/data`, health check `/healthz`.
On Railway also `CLIENT_IP_HEADER=x-real-ip` and `RAILWAY_RUN_UID=0` (the server gives up root by itself as soon as it has taken over the disk).
