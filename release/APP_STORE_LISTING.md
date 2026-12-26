# App Store listing (iPhone and iPad, version 1.1)

Prepared December 26, 2026 for version 1.1: everything on the website by then, with the new look,
Sharpeye, Blink Slice and Blink Rush. 1.0.2 was built but never went to Apple, so 1.1 follows 1.0.1.
See STORE_SUBMISSION.md for the privacy reasoning, IOS_CLOUD_SIGNING.md for signing, and
DEVICE_TESTS.md for the phone checks.

## How a version ships

1. Set MARKETING_VERSION in ios/App/App.xcodeproj/project.pbxproj (two places) and merge to main.
   The build number comes from the workflow run, so it is never typed.
2. GitHub > Actions > iOS cloud archive and TestFlight > Run workflow on main, with
   "upload to TestFlight" ticked. The owner approves the ios-signing step.
3. Play the TestFlight build on a real iPhone.
4. App Store Connect: new version, paste the copy below, choose the build, Add for Review, Submit.
5. After Apple's approval the owner presses Release. Release is set to manual.

## Listing copy

Promotional text can change at any time, so post either one only once 1.1 is live.

- **Name (30):** Blink Stop
- **Subtitle (30):** Staring contest party game
- **Promotional text (170), until December 31:** Can you keep your eyes open all the way into 2027? Try the New Year countdown, then aim, slice and pop with nothing but a blink. New look, new games. Free, no ads.
- **Promotional text (170), from January 1:** New year, new streak. Aim with your head and fire with a blink, slice fruit with your eyes, then race a friend on the same balloons. New look, new games. Free, no ads.
- **Keywords (100):** family,friends,balloon,pop,eye,face,camera,filter,challenge,new year,fruit,slice,aim,laser,mini,dare
- **Primary category:** Games. Subcategories: Casual, Family.
- **Support URL:** https://www.playblinkstop.com/support.html
- **Marketing URL:** https://www.playblinkstop.com/
- **Privacy Policy URL:** https://www.playblinkstop.com/privacy.html
- **Price:** Free. No in-app purchases.

### What's New

If 1.1 will reach players after January 2, delete the "Blink into 2027" line first: the
countdown is only on the home screen from December 26 to January 2.

Blink Stop has a whole new look, and a lot more to play.

NEW
• A bright new look on every screen, with your own face front and center while you play.
• Sharpeye: turn your head to aim, blink to fire. Knock down tin cans, ducks and bullseyes in one minute. Pick the Laser theme and beams shoot from your own eyes.
• Blink Slice: fruit flies up, one blink slices it. More at once scores more. Bomb in the air? Keep your eyes open.
• Blink Rush: tiny games, a few seconds each. Beat the keeper, sink the free throw, catch the toast. Every level is faster and harder.
• Race a friend: send a link and they get the same round you had, with your score to beat.
• Daily Balloon Pop: everyone gets the same balloons each day. Play every day to grow your streak.
• Blink into 2027: a ten-second countdown with your eyes open. On the home screen until January 2.
• Four more games in Pass the Phone, plus lots of new jokes and dares.

BETTER
• Blink twice and the round starts. No buttons.
• A laugh is less likely to count as a blink.
• Your score is safe if a call comes in or the camera stops, and so is your party.
• Less waiting between rounds, and the screen stays on while you play.
• Text grows with your iPhone's Text Size setting.
• If the camera is off, a button takes you straight to Settings.

### Description

Don't blink. Or blink at exactly the right moment.

Blink Stop is a game you play with your eyes. The front camera sees when you blink, and that's the only button you need.

Made for get-togethers: pass the phone around the table, settle who does the dishes, or fill the last ten minutes before midnight on New Year's Eve.

BALLOON POP
Blink when a balloon is in the zone to pop it. You have 3 lives, and it speeds up as you go. Catch the fast golden balloons for bonus points.

SHARPEYE
Turn your head to aim and blink to fire. Knock down tin cans, tin ducks and bullseyes at the fairground in one minute. Or pick the Laser theme, and beams shoot from your own eyes at neon targets.

BLINK SLICE
Fruit flies up over the line. When the line is green, one blink slices everything above it. When it turns red a bomb is up, so keep your eyes open.

BLINK RUSH
Tiny games, a few seconds each, all played with a blink. Beat the keeper, sink the free throw, putt, catch the toast, hold a stare. You have 3 lives, and every level is faster and harder than the last.

PASS THE PHONE
2 to 8 players take turns on one phone. Pick Balloon Pop, Blink Rush, Don't Blink, Jokes, Blink Slice or Sharpeye. The top two meet in a stare-down final. The champion gets the crown, and last place gets a dare.

DAILY BALLOON POP
Everyone gets the same balloons each day. Play daily to grow your streak and share your score.

RACE A FRIEND
Send a link after your round. Your friend gets the same balloons, targets, fruit or tiny games, and your score to beat. They can send it right back.

MORE GAMES
• Don't Blink: keep your eyes open as long as you can
• Precision: blink right at 5, 10 or 15 seconds, or stop the gas pump at exactly $10.00
• Flash: blink the moment it turns green
• Blink Beat: blink to the beat as each note reaches the ring
• Stare-Down: two faces, one phone, first to blink loses
• Jokes: the phone tells jokes while you try not to blink

PICK YOUR LOOK
Wear a top hat for New Year, a party hat any day, a Santa hat for Christmas or a pilgrim hat for Thanksgiving. They're drawn on your face while you play.

SHARE THE MOMENT
After a round, share a framed photo or a short clip of the blink. Keep the best scores on your family scoreboard.

PRIVATE BY DESIGN
Your eyes are read on your phone. The camera picture is never uploaded. There are no accounts, no ads and no tracking, and your scores stay on your phone. Photos and clips only leave it when you share them.

Blink normally between rounds and take breaks. Blink Stop is entertainment, not a health or vision tool.

## App Review notes

No sign-in, payment or server is needed. The app works with no internet connection.

To test: open the app and tap Play next to Balloon Pop, and allow the front camera. Hold the phone at eye level in good light. When two cartoon eyes and "Blink twice to start" appear, blink twice, or tap Play. Then blink when a balloon is inside the zone. Three misses end the round.

Home also has Daily balloon (the same balloons for everyone that day), Pass the phone (2 to 8 players on one phone), Blink Rush (tiny games of a few seconds each, three lives), Don't Blink, Scoreboard and More games (Sharpeye, Blink Slice, Precision with its Gas Pump challenge, Flash, Blink Beat, Stare-Down for two people, and Jokes).

Sharpeye is a fairground shooting gallery. Turning the head moves the aim and a blink fires a cork at tin cans, tin ducks and bullseyes. A Laser theme, picked before the round, draws neon targets and two light beams instead. No person or animal is shot at, and there is no blood. Which way the head points is worked out on the device from the same face points as the blinks, and is not kept.

Blink Slice has cartoon fruit and a cartoon bomb that ends in a puff of smoke.

From December 26 to January 2, by the device's own date, Home also shows "Blink into 2027", a ten-second New Year countdown played with the eyes open. On other dates it is hidden.

"Race a friend" on the results page opens the share sheet with a link to our website, where the friend gets the same round. It is not live multiplayer: the round is described in the link itself and is not sent to a server.

A 30-second Surprise round, in which a drawn face appears suddenly, is not on the menu. It opens only from a friend's challenge code, shows a warning first and has sound off by default. To see it, open "Have a friend's code?" on the home screen and enter BS1-S-0-10000.

Hats and decorations are drawn on the device over the camera view. The camera frames never leave the device. Scores and names stay on the device, and names typed for Pass the phone are kept only while that party is on. Photo, clip, card and challenge each open the system share sheet and send nothing unless the player taps them. Links carry the game, score, look and the number that sets up the same round, with no name, photo or face measurement.

No ads, tracking, accounts or in-app purchases.
Privacy: https://www.playblinkstop.com/privacy.html
Support: https://www.playblinkstop.com/support.html

## App Privacy answers

Data Not Collected. All camera processing is on the device; sharing is started by
the user and goes to the app they choose. Confirm against the build's privacy
report before submitting.

## Age rating questionnaire

Answer from the final build. The app is for ages 13 and up. Sharpeye aims a scope and fires at tin
cans, tin ducks and bullseyes, and Blink Slice has a cartoon bomb, so cartoon violence is
infrequent, and so are weapons if the form asks. No person or animal is a target and there is no
blood. Surprise shows a sudden drawn face, only from a friend's code and after a warning, so the
fear/horror question is infrequent at most. No realistic violence, gambling, purchases, messaging,
user-generated content, web browsing or location.
