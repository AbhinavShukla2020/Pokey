# Pokey as an iPhone app

The whole trainer as an app of its own: an icon on the home screen, no browser, and everything on the phone. It needs no
connection and no account. The only thing that uses the internet is a chat with the tutor, and only if you set that up.

You need a Mac with Xcode (free, from the App Store), an iPhone with iOS 17 or newer, a cable, and an Apple Account
(the one you use for the App Store will do).

## The short version

1. Plug the iPhone into the Mac, unlock it, tap **Trust** and enter your code.
2. Double-click `trainer/ios/Pokey.xcodeproj`. If Xcode wants to download something for iOS, let it.
3. Once only: Xcode, Settings, Accounts, plus sign: sign in with your Apple Account. Then click the blue Pokey icon at the top left, the
   tab Signing & Capabilities, choose your name at **Team**, and change `com.example.pokey` to a name of your own, such as `com.yourname.pokey`.
4. Pick your iPhone at the top of the window and press **Run** (the triangle).
5. On the phone, the first time: Settings, Privacy & Security, **Developer Mode** on, restart, Turn On. Then Settings, General,
   VPN & Device Management, your Apple Account, **Trust**. Open Pokey.
6. Bring your history: on claude.ai open More, **Copy my data**. In the app open More, **Phone settings**, Paste.

With a free Apple Account the app stops opening after **7 days**. Plug the phone in and press Run again: everything is still there. Do not
delete the app, because that deletes its history. The rest of this page is the same with every detail, and what to do when something goes wrong.

## Put it on your iPhone, the first time

About 15 minutes, most of it waiting.

1. **Open the project.** In Finder, open the folder `trainer/ios` and double-click `Pokey.xcodeproj`. If Xcode asks to install
   something for iOS, let it: it can be a download of several GB. If it asks whether you trust the
   project, choose Trust and Open.
2. **Plug in the iPhone** with the cable and unlock it. If the phone asks "Trust This Computer?", tap Trust and enter your code.
3. **Sign in.** In Xcode's menu choose Xcode, Settings, Accounts. Click the plus sign, choose Apple Account, and sign in. Close
   the window.
4. **Choose your team.** In the left column click the blue Pokey icon at the very top. In the middle, under Targets, click
   Pokey, then the tab Signing & Capabilities. Leave "Automatically manage signing" ticked. At Team choose your name; without
   a paid membership it says "(Personal Team)".
5. **Give it a name of its own.** On the same page, change Bundle Identifier from `com.example.pokey` to something nobody else has,
   such as `com.yourname.pokey`: small letters, digits and dots, no spaces. Keep this name for good. With another name the phone
   takes it for another app, with an empty history.
6. **Choose the phone.** At the top of the Xcode window, right of the word Pokey, click the name of the device and pick your
   iPhone.
7. **Turn on Developer Mode on the phone** if Xcode says it is off: on the iPhone open Settings, Privacy & Security, scroll to the
   bottom, Developer Mode, switch it on and restart. After the restart tap Turn On. The entry only appears after the phone has
   been connected to Xcode.
8. **Press Run**, the triangle at the top left. If the Mac asks for your password so that "codesign" may use a key, enter it and
   choose Always Allow.
9. **Trust yourself.** The first time, the phone says "Untrusted Developer". On the iPhone open Settings, General, VPN & Device
   Management, tap your Apple Account under Developer App, and tap Trust. The phone needs the internet for this. Then open Pokey.

You can unplug the phone now. The app stays.

If Xcode shows a red error:

| it says | do this |
|---|---|
| Failed to register bundle identifier | Somebody has that name. Choose another one in step 5. |
| Signing requires a development team | Step 4 is missing. |
| iOS ... is not installed | Xcode, Settings, Components: get the iOS version it names. |
| Unable to install, maximum number of apps | A free account may have three such apps on a phone. Delete one of the others. |
| The device is locked | Unlock the phone and press Run again. |

## How long it lasts: free account or paid membership

Apple's rules as of December 2026, from [Choosing a membership](https://developer.apple.com/support/compare-memberships/),
[What is included](https://developer.apple.com/programs/whats-included/) and
[TestFlight](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview):

| | free Apple Account | Apple Developer Program |
|---|---|---|
| price | nothing | 99 US dollars a year |
| **the app opens for** | **7 days**, then it has to be installed again | much longer: about a year from Xcode, 90 days for each TestFlight build |
| installing again | plug in the phone, press Run | the same, or an update over the air with TestFlight |
| limits | 3 apps on a phone, 3 devices, 10 app names in 7 days | far higher |

With the free account the icon stays after 7 days but the app does not open. **Your history is not lost.** Plug in the phone and
press Run again with the same name from step 5. Do not delete the app from the phone: that deletes the history in it.

If a cable once a week is too much, there are two ways out: the paid membership, or the web version of the trainer added to the
home screen from Safari (see `trainer/server/README.md`), which needs no Mac and does not run out.

With a paid membership, TestFlight installs it without a cable: choose Any iOS Device at the top, then Product, Archive, then
Distribute App. One thing is missing for that: Apple wants the icon in an asset catalog for uploads. In Xcode choose File, New,
Asset Catalog, add an iOS app icon named AppIcon at 1024 x 1024 (from `trainer/web/icons/icon.svg`), and set App Icon to it on the
General tab. This was not tried.

## Put a new version on the phone

About 3 minutes. For a phone that has the app already; otherwise start at "The short version" above.

1. Plug the iPhone into the Mac and unlock it.
2. Double-click `trainer/ios/Pokey.xcodeproj` in the same folder as last time: your team and your app's name are kept there. If Team is empty or the
   name says `com.example.pokey` again, enter **the same name as before** (step 5 above), or the phone takes it for another app with an empty history.
3. Pick your iPhone at the top and press **Run**. Keep the phone unlocked until Pokey opens on it.

Or, instead of 2 and 3, in Terminal:

    ~/Pokey/trainer/ios/build.sh install

*You see* "The new version is on the iPhone." Every build takes the trainer's files as they are at that moment, and all hands with them: nothing has to be
downloaded on the phone. Your history stays. **Do not delete the old app first**, that deletes the history. If you want to be sure, make a copy before: More,
**Phone settings**, Save a copy.

## Your history

It is in one file inside the app. iOS does not clear it by itself, and it is part of the phone's backup to iCloud or a computer.
On the More screen, **Phone settings** has:

* **Save a copy**: a file for the Files app, iCloud Drive or AirDrop.
* **Add a copy**: from such a file, or pasted. It deletes nothing. Of a record that is on both sides the newer version stays;
  lessons, best runs, review marks, notes, the tutor's memory and today's session are joined, by the rules in `web/js/join.js`.

To bring over what you have played in the web version on claude.ai: open More there, choose Copy my data, and paste it in Phone
settings (Apple's shared clipboard also carries it from a Mac to the phone). The app and claude.ai do not stay in step
afterwards; adding a newer copy later is safe and adds only what is new. A file from "Download my data" on a Pokey site works as well.

**One history everywhere** comes with the Pokey site, once it is online (`trainer/server/DEPLOY.md`): put its address in Phone settings, tap
Done, and sign in on the More screen, by email, or with Google if the site has `IPHONE_SIGNIN=1`. What is on the phone is added to the account. Google opens in a sheet
of the phone's own browser; the app never sees your Google password.

## The daily reminder

Off until you turn it on in Phone settings, with a time of your choice. No reminder comes on a day when today's session is done, and they
stop after two weeks without opening Pokey. The phone does it alone, without a server.

## Chat with the tutor

The solver's reasons, the lessons, the quizzes and "Tap in a hand you played" work without this. To ask questions in your own words
the app needs one of these, in Phone settings:

* **Your own Claude API key.** You make one in the [Claude Console](https://platform.claude.com/settings/keys), where you also buy credit.
  **Every question is billed to you there**; a claude.ai plan does not pay for it by itself. The app stops at a monthly limit,
  at first about 5 dollars, which you can change. That is its own estimate, for this phone only; set a limit in the Console too.
  The key is kept in the Keychain of this phone, is sent only to `api.anthropic.com`, and cannot be read by the trainer's
  page. If you delete the app, use Remove the key first: iOS can keep Keychain entries of deleted apps.
* **Your Pokey site** (`trainer/server`). Signed in there, the site's key is used. Plain `http` works only for addresses at home.

A key on the phone goes before the server's.

## For whoever changes this

    trainer/ios/build.sh                      build without signing, to see that it fits together
    node trainer/ios/mac/run.mjs [PICTURES]   run the page in a real web view on the Mac and test it: no Simulator is needed

| part | |
|---|---|
| `Pokey/Core/Site.swift` | the page's files at `pokey://app`, with a content policy that allows no other address |
| `Pokey/Core/bridge.js` | runs before the page: a `localStorage` that the app keeps, and `window.pokeyApp` |
| `Pokey/Core/History.swift` | the history file (SQLite), copies out and in; it runs `web/js/join.js` by itself, so that file must import nothing |
| `Pokey/Core/Api.swift` | `api/` for the page: the key's tutor, or the player's server, or nothing; Continue with Google |
| `Pokey/Reminder.swift` | the daily reminder: single notifications for two weeks, planned afresh whenever the app is left |
| `Pokey/Core/Tutor.swift` | Claude with the player's key; same rules and same events as `server/src/tutor.js`, so change both |
| `Pokey/PageController.swift` | the screen: safe areas, keyboard, status bar, links, what happens when memory runs out |
| `Pokey/SettingsView.swift`, `Keychain.swift` | Phone settings |
| `build.sh` | copies `trainer/web`, with the fonts from `fonts/` instead of Google's |

* In the web files only `ai.js`, `account.js`, `place.js` and `feel()` in `util.js` know about the app, by `window.pokeyApp`.
* `web/js/place.js` remembers the screen and what is open on it. iOS ends apps in the background as it likes; within half an hour
  the app opens there again, later at Home. The place is kept beside the history and is in no copy of it.
* A swipe from the left edge is the web view's own back gesture, so a page inside a screen has to be a step in the history (`pages.js`).
* The project file lists no source files: Xcode takes whatever is in the folder `Pokey`. Choosing a team in Xcode writes your team's
  number into it. Do not commit that change.
* The icon is two plain pictures and there is no storyboard and no colour catalog, because Xcode compiles those only with an iOS simulator
  installed. The start screen is black because `Info.plist` asks for the dark look; so the app cannot follow the phone's look, and "Match my
  device" is left out under Theme.
* Continue with Google: Google refuses sign-in in an app's own web view ([policy](https://developers.google.com/identity/protocols/oauth2/policies)),
  so `ASWebAuthenticationSession` opens `api/google/app` on the site. It ends at `pokey-signin://done` with a code that is good once, for two
  minutes, and only with a secret that never left the app. The site has to turn this on with `IPHONE_SIGNIN=1`.
  The secret makes a code that another app catches worthless. It does not stop another app from going the whole way itself, with a secret of its
  own, and getting the account if the person picks it at Google. The Google client stays the site's own: the app holds no client id. The site needs a server of this version.
  An https way back would tie the code to this app by Apple's own check, but needs Associated Domains, which a free account does not have.
* Memory: iOS ends the page's process when it takes too much. Apple does not publish the limit, and it differs between phones.
  On a Mac, with the helpers a six-core phone would use, a flop took 325 MB at the peak, a turn 295 MB, a minute at the table
  424 MB, and eight new flops in a row 590 MB. If iOS ends the page, it opens again on the same screen with the history
  whole and says so; after three times in a minute it stops and explains.
