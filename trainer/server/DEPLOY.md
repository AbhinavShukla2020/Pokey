# Putting Pokey online for friends

For somebody who has never done this. Nothing has been deployed yet: the server was tried on a Mac with made-up values, the
clicks and prices below were read in the hosts' own documentation on **30 December 2026**. Screens change; if a button has another
name, look for the nearest one.

**You type every key yourself, into the host's tool only.** Never into a chat, an email, `fly.toml` or any file in this folder.

## What it costs

| | A month | |
|---|---|---|
| Fly.io, one small machine and 1 GB of disk | **$3.84**, and your first $5 of use each month is free on the Free plan | [prices](https://docs.fly.io/about/pricing): machine $3.69, disk $0.15. A card is needed. Data sent out is $0.02 per GB in North America and Europe; a friend's first visit is about 5 MB |
| Google sign-in | $0 | |
| The tutor, paid to Anthropic | **what you allow: the limit in step 3, for example $30** | [prices](https://platform.claude.com/docs/en/about-claude/pricing): an answer of 1,000 tokens and 5,000 tokens read is about 4 cents. No free start; $5 is the least you can buy |

If you have a Claude Max plan, it includes [$100 of API credit a month](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers)
(Ultra $200, Pro none). On claude.ai: Settings, Billing, **API credits**, link your Console organization. It has to be claimed and lapses each month.

Fly's page names no spending limit of its own. Your use there cannot grow by itself: one machine, one disk.

## 1. Fly.io: the machine

You need the Terminal app and [Homebrew](https://brew.sh).

1. Type `brew install flyctl`. *You see* a few lines and no error. `fly version` then prints a number.
2. Type `fly auth signup` (or `fly auth login` if you have an account). *You see* your browser open. Finish there and **add a card** when
   asked: without one the account stops after 7 days or $1.
3. Choose a name with small letters, digits and hyphens, for example `anas-pokey`. Nobody else on Fly may have it. Your address will be
   `https://anas-pokey.fly.dev`.
4. Go to the folder with the app. **Every line below is typed there**, also after you have opened a new window:

       cd ~/Pokey/trainer

   `ls` must show `server` and `web` among others.
5. Put your name into the settings file, in both places at once. Write your own name instead of `anas-pokey`:

       sed -i '' 's/pick-a-name/anas-pokey/g' server/fly.toml
       grep anas-pokey server/fly.toml

   *You see* two lines with your name. The machine will stand in Virginia (`iad`). To have it nearer, open the file with `open -e server/fly.toml` and change
   `primary_region` to `sjc` (California), `fra`, `lhr`, `nrt` or `sin`. (Fly closes its other places in 2027.) Save.
6. Type `fly apps create anas-pokey` with your name. *You see* `New app created: anas-pokey`. If the name is taken, choose another and change it in the file too:
   `sed -i '' 's/anas-pokey/the-other-name/g' server/fly.toml`.

Costs nothing yet.

## 2. Google: signing in

At [console.cloud.google.com](https://console.cloud.google.com), signed in with your own Google account. Free, no card.

1. At the top, open the project list, **New project**, name it `Pokey`, **Create**. Make sure it is the one selected at the top.
2. Search for **Google Auth Platform**, open it, press **Get started**. App name `Pokey`; support email: yours; audience **External** (not
   Internal, not Personal: those shut your friends out); contact email: yours. Accept and finish.
3. Under **Data access** add nothing.
4. Under **Audience** press **Publish app** and confirm. *You see* "In production". This does not let strangers in; Pokey's own list does that.
   Pokey asks only for name and address, which Google does not review.
5. Under **Clients** press **Create client**, type **Web application**. Leave "JavaScript origins" empty. Under **Authorized redirect URIs** add, with your name:

       https://anas-pokey.fly.dev/api/google/callback

   https, no slash at the end, no space. Press **Create**.
6. *You see* a client ID (it ends in `.apps.googleusercontent.com`) and a client secret. **The secret is shown only now.** Leave this window open until step 4 is done.

A change here can take from 5 minutes to a few hours to work, [says Google](https://support.google.com/cloud/answer/15549257).

## 3. Claude: the tutor's key

At [platform.claude.com](https://platform.claude.com). This is a different account from claude.ai, with its own bill. **You can skip this step**: everything but the tutor works
without a key, and the key can be added on another day with step 4.

1. [Billing](https://platform.claude.com/spending/billing): buy credit, $5 or more, or claim the credit of your Max plan. Leave **auto-reload off**.
2. [Create workspace](https://platform.claude.com/settings/workspaces/new): name `Pokey site`, press **Create workspace**.
3. [Spend limits](https://platform.claude.com/spending/spend-limits): under **Workspace limits** choose `Pokey site`, press **Set limit**, enter for example `30`.
   **This is the wall that holds even if something in Pokey is wrong. Do not skip it.**
4. [API keys](https://platform.claude.com/keys/api-keys): press **Create key**. If it offers other ways first, press **Somewhere else**. Name `Pokey site`; **Linked account**: you;
   **Scope**: the workspace `Pokey site`, *not* Organization; **Expires**: note the date, the tutor stops then.
5. *You see* the key, once. It starts with `sk-ant-`. Leave the window open.

Pokey has limits of its own, which friends meet first: $1 a day for each person, $5 a day and $30 a month together. You change them later on the Friends page.

## 4. Type the secrets

1. Type this and press Return. Nothing seems to happen: it waits for you.

       fly secrets import --config server/fly.toml

2. Type or paste these lines, each with your own value and each ended with Return:

       GOOGLE_CLIENT_ID=123-abc.apps.googleusercontent.com
       GOOGLE_CLIENT_SECRET=GOCSPX-...
       OWNER_EMAILS=you@gmail.com
       ALLOW_EMAILS=ana@gmail.com,ben@gmail.com
       ANTHROPIC_API_KEY=sk-ant-...

   `OWNER_EMAILS` is the Google address **you** sign in with. It opens the Friends page. `ALLOW_EMAILS` are your friends' Google addresses.
   Best are addresses that end in `@gmail.com`. For any other, Google only checked once, when the Google account was made, that the address was that person's.
   Without a tutor leave the last line out.
3. Press Return once more, then Ctrl-D. *You see* that the secrets are stored for the first deployment.
4. Clear the window (Cmd-K) and close the pages with the secret and the key.

A code instead of a list: `INVITE_CODE=` with at least 10 characters nobody would guess lets in everybody who has it, with or without Google. One person can then make several
accounts, each with a tutor share of its own. The list is safer.

## 5. Start

    fly deploy . --config server/fly.toml --dockerfile server/Dockerfile --ignorefile server/Dockerfile.dockerignore --remote-only --ha=false

It sends about 140 MB from your computer and then compresses all of it over there, so the first time takes a while. Keep the lid open and the window as it is.
*You see* it build, make a volume `pokey_data` and one machine, and end without an error. From now on it costs what the table says. Then type `fly logs --config server/fly.toml` (Ctrl-C ends it). *You see*:

    Pokey is at https://anas-pokey.fly.dev
    Data in /data. An account is required. New accounts: list.
    Google sign-in: on. Its redirect address is https://anas-pokey.fly.dev/api/google/callback
    Owners named: 1.
    Tutor: on, and Claude accepts the key. At most $1 a day for each person, $5 a day and $30 a month together.

| Instead you see | Do this |
|---|---|
| `Not started: ...` | It says which value is wrong. Repeat step 4 with that line only, then deploy again |
| `Tutor: NOT WORKING. ...` | The key is wrong, or there is no credit. Everything else works. Repeat step 4 with the key |
| `Tutor: off, no Claude credentials found` | You left the key out. That is fine |
| `Owners named: none` | `OWNER_EMAILS` is missing: step 4 |

The same line brings every later update online. The site is away for some seconds then, and nobody loses anything.
Once it runs, `fly secrets import` restarts it by itself.

## 6. Look at it before you invite anybody

1. Open your address, **Continue with Google**, with the address in `OWNER_EMAILS`. *You see* what the owner can see, agree, and are in. **Friends** is in the menu (on a phone under More).
2. Ask the tutor something. *You see* an answer, and its cost on Friends.
3. In a private window sign in with a friend's address, or ask one friend. *They see* the notice first, and no Friends page. An address that is not listed is turned away.
4. On a phone, open the address, sign in, then add it to the home screen: in Safari Share, **Add to Home Screen**; in Chrome the three dots, **Add to home screen**. From then on it opens without a connection too. For a trip without one: Settings, **Keep all hands on this device**.
5. Send your friends the address. Tell them yourself, too, that you can see their hands and what they write to the tutor.

## 7. Bring your history from claude.ai

Hands do not come along by themselves: the two places know nothing of each other.

1. On the claude.ai page, best on a computer: **More, Account and data, Copy my data** (or **Save my data as a file**, where that button shows).
2. On your new site, signed in: **More, Account and data, Bring your history here**. Paste the text or choose the file. Keep the page open until it says *Added*.

Answers, reviews, tutor chats, saved spots, own hands and settings come along. Nothing is deleted on either side, and doing it twice changes nothing. What you play on claude.ai afterwards
stays there until you do it again. Each friend does this for themselves.

## Looking after it

**A copy on your own computer**, now and then. It holds everybody's history and addresses, so keep it private.

    fly ssh console --config server/fly.toml -C "node /app/server/src/backup.js"
    fly ssh sftp get /data/backup.db pokey-backup.db --config server/fly.toml
    fly ssh console --config server/fly.toml -C "rm /data/backup.db"

*You see* how many accounts were copied. Move the file out of this folder. Fly also copies the disk every day by itself and keeps 14 days (`fly.toml`).

**Put a copy back.** The server checks it first and keeps the present database beside it:

    fly ssh sftp put pokey-backup.db /data/restore.db --config server/fly.toml
    fly apps restart anas-pokey

*The log says* `Restored: 3 accounts.` Everybody has to sign in once more. An account deleted since then is back as well; delete it again. Somebody whose access you switched off
since then is let in again, and limits are the old ones: look at Friends right away. The database from before stays on the disk as
`/data/before-restore-....db`; remove it with `rm` as above once all is well.

**If the disk itself is lost:** `fly volumes list -a anas-pokey`, `fly volumes snapshots list <volume id>`. If `fly machine list -a anas-pokey` still shows the old machine, there is
already one and the next line would add none: remove it first with `fly machine destroy <machine id> --force -a anas-pokey` (the disk is a thing of its own and stays). Then
`fly scale count 1 --with-new-volumes --from-snapshot <snapshot id> --config server/fly.toml` ([Fly's page](https://docs.fly.io/volumes/snapshots)).

* **Another friend:** repeat step 4 with the whole new `ALLOW_EMAILS` line, the old addresses included.
* **Somebody should no longer come in:** Friends, their name, **Switch access off**. Taking the address off the list does not end an account that exists.
* **Stop the tutor at once:** `fly secrets set TUTOR=off --config server/fly.toml`. On again: `fly secrets unset TUTOR --config server/fly.toml`.
* **A key got out:** delete it in the Claude Console, make a new one, step 4. The Google secret likewise under Clients.
* **Google says `redirect_uri_mismatch`:** the address in step 2.5 is not letter for letter the one in the log. Correct it at Google and wait.
* **A forgotten password** (only where you use an invite code): `fly ssh console --pty --config server/fly.toml -C "node /app/server/src/set-password.js ana@example.com"`. Pokey never sends email.
* **Turn everything off for good:** make a copy, then `fly apps destroy anas-pokey`. This deletes the site and its data. Then delete the key in the Console.

## Why Fly, and the others

Exactly **one** copy may run: the accounts are one file on one disk. The cost of that is a break of some seconds at each update and when the machine under it fails.

| | A month | |
|---|---|---|
| [Railway](https://docs.railway.com/reference/pricing/plans) | $5, with $5 of use included | set up in the browser |
| [Render](https://render.com/pricing) | $7.25: machine $7, 1 GB disk $0.25 | set up in the browser |

On either: folder `trainer`, Dockerfile `server/Dockerfile`, disk at `/data`, health check `/healthz`, the variables of step 4 and `TRUST_PROXY=1`, `PUBLIC_ORIGIN=https://your-address`,
`MAX_USER_MB=15`. On Railway also `CLIENT_IP_HEADER=x-real-ip` and `RAILWAY_RUN_UID=0` (the server gives up root by itself once it has taken over the disk).

Modal does not fit: its volumes have no file locks and the last writer wins, so accounts could be lost.
