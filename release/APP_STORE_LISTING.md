# App Store listing (iPhone and iPad, version 1.0.2)

Prepared December 22, 2026 for version 1.0.2. See STORE_SUBMISSION.md for the privacy
reasoning, IOS_CLOUD_SIGNING.md for signing, and DEVICE_TESTS.md for the phone checks.

## How a version ships

1. Set MARKETING_VERSION in ios/App/App.xcodeproj/project.pbxproj (two places) and merge to main.
   The build number comes from the workflow run, so it is never typed.
2. GitHub > Actions > iOS cloud archive and TestFlight > Run workflow on main, with
   "upload to TestFlight" ticked. The owner approves the ios-signing step.
3. Play the TestFlight build on a real iPhone.
4. App Store Connect: new version, paste the copy below, choose the build, Add for Review, Submit.
5. After Apple's approval the owner presses Release. Release is set to manual.

## Listing copy

- **Name (30):** Blink Stop
- **Subtitle (30):** Staring contest party game
- **Promotional text (170), until December 31:** Christmas table or New Year countdown: who blinks first? Pop balloons with a blink, pass the phone around, and play today's Daily Balloon Pop. Free, no ads.
- **Promotional text (170), from January 1:** New year, new streak. Everyone gets the same balloons in the Daily Balloon Pop. Blink to pop them, then dare a friend to beat you. Free, no ads, no account.
- **Keywords (100):** family,friends,balloon,pop,eye,face,camera,filter,challenge,christmas,new year,holiday,jokes,dare
- **Primary category:** Games. Subcategories: Casual, Family.
- **Support URL:** https://www.playblinkstop.com/support.html
- **Marketing URL:** https://www.playblinkstop.com/
- **Privacy Policy URL:** https://www.playblinkstop.com/privacy.html
- **Price:** Free. No in-app purchases.

### What's New

A big one for the holidays.

NEW
• Daily Balloon Pop: everyone gets the same balloons each day. Play every day to grow your streak, then share your score.
• New Year look: a top hat with the year on it.
• Jokes in Pass the Phone, plus lots of new jokes and dares.
• Balloon Pop turns in Pass the Phone now last 60 seconds at most, so nobody waits long.

BETTER
• The game now watches your smile too, so a laugh is less likely to count as a blink.
• Less waiting between rounds.
• Your party is saved. If a call comes in or the camera stops, carry on where you left off.
• The screen stays on while you play.
• Text grows with your iPhone's Text Size setting.
• If the camera is off, a button takes you straight to Settings.

### Description

Don't blink. Or blink at exactly the right moment.

Blink Stop is a game you play with your eyes. The front camera sees when you blink, and that's the only button you need.

Made for get-togethers: pass the phone around the Christmas table, settle who does the dishes, or fill the last ten minutes before midnight on New Year's Eve.

BALLOON POP
Blink when a balloon is in the zone to pop it. You have 3 lives, and it speeds up as you go. Catch the fast golden balloons for bonus points.

DAILY BALLOON POP
Everyone gets the same balloons each day. Play daily to grow your streak and share your score.

PASS THE PHONE
2 to 8 players take turns on one phone with Balloon Pop, Don't Blink or Jokes. The top two meet in a stare-down final. The champion gets the crown, and last place gets a dare.

MORE GAMES
• Don't Blink: keep your eyes open as long as you can
• Precision: blink right at 5, 10 or 15 seconds, or stop the gas pump at exactly $10.00
• Flash: blink the moment it turns green
• Blink Beat: blink to the beat as notes hit the line
• Stare-Down: two faces, one phone, first to blink loses
• Jokes: the phone tells jokes while you try not to blink

PICK YOUR LOOK
Wear a Santa hat for Christmas, a top hat for New Year, a pilgrim hat for Thanksgiving, or a party hat any day. They're drawn on your face while you play.

SHARE THE MOMENT
After a round, share a framed photo, a short clip of the blink, or a challenge link so a friend can try to beat you. Keep the best scores on your family scoreboard.

PRIVATE BY DESIGN
Your blinks are read on your phone. The camera picture is never uploaded. There are no accounts, no ads and no tracking, and your scores stay on your phone. Photos and clips only leave it when you share them.

Blink normally between rounds and take breaks. Blink Stop is entertainment, not a health or vision tool.

## App Review notes

No sign-in, payment or server is needed.

To test: open the app and tap BALLOON POP, allow the front camera, pick a look (optional) and tap PLAY. Hold the phone at eye level in good light with your eyes open while it sets up. The first time, it asks for one blink. Then blink when a balloon is inside the zone. Missing three ends the round.

Home also has Daily Balloon Pop (the same balloons for everyone that day), Pass the Phone (2 to 8 players on one phone), Don't Blink, Precision (including Gas Pump) and More Games (Flash, Blink Beat, Stare-Down for two people, Jokes).

A 30-second Surprise round, in which a drawn face appears suddenly, is not on the menu. It opens only from a friend's challenge code, shows a warning first and has sound off by default. To see it, open "Have a friend's code?" on the home screen and enter BS1-S-0-10000.

Hats and decorations are drawn on the device over the camera view. Blinks are read from the camera frames on the device, and frames are never uploaded. Scores and names stay on the device. Names typed for Pass the Phone are saved on the device only while that party is on. Photo, Clip, Card and Challenge each open the system share sheet and send nothing unless the player taps them. Challenge links carry the game, target, score and look, with no name or photo.

No ads, tracking, accounts or in-app purchases.
Privacy: https://www.playblinkstop.com/privacy.html
Support: https://www.playblinkstop.com/support.html

## App Privacy answers

Data Not Collected. All camera processing is on the device; sharing is started by
the user and goes to the app they choose. Confirm against the build's privacy
report before submitting.

## Age rating questionnaire

Answer from the final build. Surprise shows a sudden drawn face, only from a friend's code and
after a warning, so the fear/horror question is infrequent at most. No violence, gambling,
purchases, messaging, user-generated content, web browsing or location.
