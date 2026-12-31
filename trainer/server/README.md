# Pokey server

Serves the trainer, keeps accounts and history, and passes tutor questions to Claude. One Node process and one SQLite
file. Needs Node 22.13 or newer.

## Run it on this computer

    cd trainer/server
    npm install
    npm start

Open http://localhost:8080. Only this computer can reach it. Accounts and history are kept in `trainer/server/data`.

Everything except the tutor works like this. For the tutor, give the server access to the Claude API once, then start it again:

    ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart

`ant auth login` opens a browser and signs in to a Claude Console account, which is separate from claude.ai. API use is
billed to that Console organization. If you use a key, put `ANTHROPIC_API_KEY=...` in `trainer/server/.env`; git ignores
that file. The key stays on the server and is never sent to the browser.

## Use it from a phone on the same Wi-Fi

    HOST=0.0.0.0 INVITE_CODE=pick-a-word npm start
    ipconfig getifaddr en0      # this Mac's address, for example 192.168.1.20 (on Linux: hostname -I)

Open `http://192.168.1.20:8080` on the phone, with your own number. If macOS asks whether Node may accept incoming
connections, allow it. Create the account with the invite code on one device and sign in with it on the other.

What plain `http` to an address other than localhost cannot do:

* **No offline use.** Browsers only run service workers over https or on localhost. The app can still be added to the
  home screen, but it opens only while the server is in reach.
* **No secure cookies.** Your password and sign-in cross the Wi-Fi unencrypted. Do this at home, not on shared networks.

For both, put the server behind https, as below.

## Put it on a host

**`DEPLOY.md` has the whole way step by step**, with prices, Google sign-in and the Claude key. In short:

Any host that runs a container with a persistent volume and gives it an https address will do. From the `trainer` folder:

    docker build -f server/Dockerfile -t pokey .
    docker run -d --name pokey -p 127.0.0.1:8080:8080 -v pokey-data:/data --env-file server/.env pokey

On a hosting service:

1. Build from `server/Dockerfile` with the `trainer` folder as the build context.
2. Mount a persistent volume at `/data`. Without it, every deploy deletes all accounts. The server starts as root
   only to take that folder over, and then runs as user 1000.
3. Run exactly one copy. The database belongs to one process, and rate limits are counted in its memory.
4. Send https traffic to port 8080, or set `PORT`. The health check is `/healthz`. Answers from the tutor are streamed,
   so allow requests of at least 5 minutes and do not buffer responses.
5. Set these:

       PUBLIC_ORIGIN=https://pokey.example.com
       TRUST_PROXY=1
       INVITE_CODE=a-long-random-word
       ANTHROPIC_API_KEY=...            in the host's secret store

Without `PUBLIC_ORIGIN` or `TRUST_PROXY`, sign-in at a domain name is refused. While there is
a Claude key the server does not start with sign-ups open to everybody: every account can spend your credit, up to the daily limits below.

Then open the address on the phone and add it to the home screen: in Safari, Share, then Add to Home Screen; in Chrome,
the three-dot menu, then Add to home screen or Install app.

## Settings

| variable | default | |
|---|---|---|
| `HOST` | `127.0.0.1` | Address to listen on. `0.0.0.0` opens it to the network (set in the container). |
| `PORT` | `8080` | |
| `DATA_DIR` | `trainer/server/data` | Folder for the database. `/data` in the container. |
| `WEB_DIR` | `trainer/web` | The app's files. |
| `PUBLIC_ORIGIN` | | The https address people open. Used to refuse requests from other sites and to mark cookies Secure. |
| `TRUST_PROXY` | off | `1` only behind a proxy that sets `X-Forwarded-For` and `X-Forwarded-Host` itself. The last address in `X-Forwarded-For` is taken as the visitor; if off behind a proxy, all visitors share one rate limit. |
| `REQUIRE_ACCOUNT` | on when others can reach the server | Without an account there is only the sign-in screen. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | | Sign-in with Google; without both the button is hidden. Its redirect address is `PUBLIC_ORIGIN` + `/api/google/callback`. |
| `IPHONE_SIGNIN` | off | `1` lets the iPhone app (`trainer/ios`) sign in with Google. Leave it off if nobody uses that app: another app on a phone could begin the same sign-in and would have the account of whoever completes it. |
| `OWNER_EMAILS` | | Who may open Friends: Google accounts with one of these addresses. |
| `ALLOW_EMAILS` | | Google addresses that may join without a code. Without an invite code nobody else can. |
| `CLIENT_IP_HEADER` | | A header in which the host puts the visitor's address, such as `fly-client-ip` or `x-real-ip`. |
| `SIGNUPS` | open | `closed` stops new accounts. |
| `INVITE_CODE` | | New accounts need this code. Several can be separated by commas. |
| `MAX_USER_MB` | `50` | History kept per account. |
| `MAX_ACCOUNTS` | `50` | After that nobody new gets in, except an owner. With `MAX_USER_MB` it keeps the disk from filling up. |
| `PACK_DIR` | | Compressed copies made by `src/prepack.js` while the container is built. |
| `TUTOR` | on | `off` turns the tutor off even when there are credentials. |
| `TUTOR_DAILY_REQUESTS` | `200` | Per account and UTC day. |
| `TUTOR_DAILY_DOLLARS` | `1` | What one person's questions may cost a UTC day, estimated from tokens and list prices. An owner has no such limit. |
| `TUTOR_DAILY_TOTAL_DOLLARS` | `5` | The same for everybody together, the owner and deleted accounts included. |
| `TUTOR_MONTHLY_DOLLARS` | `30` | Everybody together in a calendar month (UTC). All three can be changed on the Friends page, which then counts instead of these. |
| `TUTOR_MAX_TOKENS` | `16000` | Longest answer, thinking included. |

`npm start` also reads these from `trainer/server/.env`.

## Accounts, and who sees what

* **Google** proves an address; no email is ever sent. If the address already has a password account here, its password is asked once before the two are joined.
  If a stranger took a friend's address with a password first, `npm run set-password -- ana@example.com` gives the friend that account.
* **The owner** signs in with Google and an address in `OWNER_EMAILS`. Signing up with that address and a password is not enough. Without
  Google, `npm run owner -- you@example.com` makes that account an owner and gives it a new password.
* **Friends** shows the owner everybody's practice hands, results, studied spots, tutor chats and estimated cost. It can change
  tutor limits and switch somebody's access off. It cannot change or delete anybody's data.
* **Everybody is told that first** and has to agree, and it stays written in More, Account and data. The owner sees nothing of anybody who has not agreed.
* **Challenge a friend** sends ten hands to somebody else with an account. Players see each other's names (without one, the part of the address before the @),
  and in a challenge the other's answers to those ten hands once their own are in; nothing else. The notice says so, and everybody who agreed to
  an older notice is asked again (`NOTICE` in `src/people.js`). A challenge goes with either account, when either removes it, or after 180 days.
* **Daily challenge**: the answers to the ten hands of the day, one row a player and day, sent when the tenth is answered. Whoever has sent their own sees those of all others who
  agreed to the notice, before that only how many there are. They cannot be changed, go with the account and are deleted after 60 days.
* Deleting an account and joining again starts no new tutor share for the day and lifts no limit the owner set: a fingerprint of the address keeps both (`carried`).
* **Moving in:** More, Account and data, "Bring your history here" takes the text of "Copy my data" from claude.ai or the file from "Download my data".
* Somebody who was switched off and then deleted the account can be let in again with `npm run owner -- allow ben@example.com`.

## The tutor and your data

Questions go to Claude Opus 5.6 (`claude-opus-5-6`) with the hand, the solver's numbers and the chat. That model requires
Anthropic to keep requests for 30 days; an organization with zero data retention gets errors unless Anthropic has approved it.
When a safety check declines a question, Anthropic's API automatically has another Claude model answer it (`fallbacks` in
`src/tutor.js`). Email addresses and passwords are never sent.

## Looking after it

* **Backup:** `node src/backup.js` writes `backup.db` into the data folder while the server runs. To restore, put such a file there as
  `restore.db` and start the server again: it checks the file, and keeps the present database as `before-restore-....db`. Everybody
  signs in again, and devices then send up anything the older copy lacks.
* **Forgotten password:** there is no reset by email. Run `npm run set-password -- ana@example.com` in `trainer/server`; in the
  container, `docker exec -it pokey node src/set-password.js ana@example.com`.
* **What a device keeps:** the app itself at the first visit, about 15 MB (5 MB sent). A solved flop, turn, river or day is kept once it has been opened (`SPOTS` in `src/static.js` and `FLOPS`
  in `web/sw.js` are one rule, and a test compares them).
* **All hands offline:** Settings has "Keep all hands on this device for offline play", off by default, about 130 MB (`web/js/keep-all.js`). Without it a hand that was never
  opened says that it needs a connection.
* **Updating the app:** replace the files and restart. Installed apps fetch the new version in the background and use it the next time they are opened.

## Tests

    npm test
    NODE_PATH=<folder with playwright>/node_modules node test/browser.mjs [folder for screenshots]

    NODE_PATH=<the same> node test/door.mjs [folder for screenshots] [chromium|webkit]
    NODE_PATH=<the same> node test/screens.mjs [folder for screenshots] [chromium|webkit]
    NODE_PATH=<the same> node test/offline.mjs [folder for screenshots] [chromium|webkit]

The last one cuts the line, with nothing, a part and all of the hands on the device. `screens.mjs` opens every screen as somebody signed in and lists each file that does not arrive. `door.mjs` goes through the sign-in screen, a pretend Google, the notice, offline use and the Friends page. The second one drives a real browser through sign-up, sync between two devices, offline use, updates and changing
accounts. None of them calls Claude or the real Google.
