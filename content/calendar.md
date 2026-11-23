# Channel calendar: "The magic in your everyday tech"

> The live calendar is now `content/calendar.json`, edited in the GUI (Calendar tab) and filled every Saturday night by the
> weekly planner. This file is the original 2-week plan and the reasoning behind the niche; channel rules live in
> `content/channels.json`.

**Niche:** inspiring tech for everyone. Each video shows something ordinary (a phone, Wi-Fi, a QR code) and
reveals the clever idea behind it, then ends on a line that makes the viewer feel bigger. Non-tech viewers must
follow every word.

**Format:** studio engine, `explainer` mode, vertical, your avatar plus your cloned voice (English), 30-40 s, 7-8 scenes.
Hook in under 3 s, one everyday analogy, at least one big number (`stat`), at most one `scene3d`, and an inspiring last line with
"Follow for the magic hiding in your everyday tech".

**Slots (EAT, UTC+3):**
- **07:30 "Morning spark"**: how-it-works wonder. People are commuting and want a quick "whoa".
- **19:30 "Night wonder"**: mind-blowing scale, history or the future, ending on an inspiring idea. This is 11:30 New York and 16:30 London, so it reaches a global audience at lunch and after work.

**Weekly rhythm:** Mon-Fri as listed. Sat 19:30 is a "you can do this too" mindset video. Sun 07:30 is a recap or quiz
(trend mode, `quiz` scenes about that week's facts) to drive comments.

**Production:** submit 2 jobs in the morning as drafts (agy), review the contact sheets, then run the finals. The voice is the
slow step, about 25 min per video in the background, so make tomorrow's pair today. Post as AutoPost drafts with a scheduled `--when`.

The facts listed below are the ones the agent must use, so it does not invent its own. Leave them as they are unless you
have checked a change.

| # | Day | Slot | Topic | Hook | Facts to use |
|---|-----|------|-------|------|--------------|
| 1 | Mon | 07:30 | GPS: clocks in space | "Right now, your phone is listening to clocks floating in space." | ~31 satellites, ~20,000 km up, atomic clocks; phone only listens; needs 4; relativity ~38 µs/day, ~10 km/day error if uncorrected |
| 2 | Mon | 19:30 | The internet lives under the ocean | "Your messages don't fly through the sky. They swim." | ~99% of intercontinental data goes through undersea cables; ~1.4 million km of cable; about garden-hose thick in deep water |
| 3 | Tue | 07:30 | How your phone recognises your face | "Your phone sprays your face with invisible dots." | Face ID projects ~30,000 infrared dots; builds a depth map; the math stays on the device |
| 4 | Tue | 19:30 | Your phone vs the Moon landing | "The computer that landed humans on the Moon is weaker than your phone's charger chip." | Apollo Guidance Computer ~4 KB RAM (2,048 words), ~0.043 MHz; women like Margaret Hamilton wrote the software |
| 5 | Wed | 07:30 | QR codes can survive damage | "You can tear a QR code and it still works." | Reed-Solomon error correction; level H recovers ~30% damage; invented 1994 by Denso Wave to track car parts |
| 6 | Wed | 19:30 | Why Wi-Fi is a radio | "Your Wi-Fi is a radio station that only plays to you." | 2.4 / 5 GHz radio waves; same family as light, different colour; microwaves also use 2.4 GHz |
| 7 | Thu | 07:30 | How "unlimited" cloud storage works | "Your photos aren't in the sky. They're in a building with a backup of a backup." | data centres; copies in multiple places; built for drives failing every day |
| 8 | Thu | 19:30 | The first computer bug was a real bug | "The first computer bug had wings." | 1947, Harvard Mark II, a moth taped into the logbook; Grace Hopper's team |
| 9 | Fri | 07:30 | How noise-cancelling works | "Your headphones fight sound with more sound." | microphones hear noise; speaker plays the opposite wave; waves cancel |
| 10 | Fri | 19:30 | How AI chatbots "think" | "AI doesn't know answers. It predicts the next word, very, very well." | trained on huge text; predicts the next token; can sound sure and still be wrong, so check the facts |
| 11 | Sat | 07:30 | Why your phone battery hates heat | "The fastest way to kill your phone battery isn't using it." | lithium-ion ages faster when hot and when held at 100%; 20-80% is kinder |
| 12 | Sat | 19:30 | Mindset: everyone starts at zero | "Every app on your phone started as one person typing one line." | short, personal, inspiring; your voice; CTA to start learning |
| 13 | Sun | 07:30 | Quiz: this week's magic (trend mode) | "Only 1 in 10 get all three right." | 3 `quiz` scenes from videos 1-10 |
| 14 | Sun | 19:30 | Your fingerprint is a password you can't change | "You can change a password. You can't change your finger." | sensors store a math template, not a picture; why passkeys plus a PIN matter |
| 15 | Mon | 07:30 | How tap-to-pay works | "Your bank card has no battery, yet it talks to the machine." | NFC works within ~4 cm; the card has no battery and is powered by the reader's field; one-time codes (tokens) |
| 16 | Mon | 19:30 | Light carries the internet | "The internet is mostly flashes of light." | fibre optics; total internal reflection; one fibre carries terabits per second |
| 17 | Tue | 07:30 | Why airplane mode exists | "Airplane mode isn't really about the plane crashing." | interference on pilots' headsets; phones searching at full power |
| 18 | Tue | 19:30 | The James Webb telescope sees the past | "This telescope is a time machine." | light takes time to travel; Webb sees galaxies as they were 13+ billion years ago; ~1.5 million km away at L2 |
| 19 | Wed | 07:30 | How your keyboard predicts your words | "Your keyboard is quietly learning how you talk." | on-device language model; personal dictionary |
| 20 | Wed | 19:30 | One line of code that broke the world | "One update took down airports, banks and hospitals in a single morning." | July 2024 CrowdStrike update; ~8.5 million Windows machines; lesson: test small, roll out slowly |
| 21 | Thu | 07:30 | How maps know there's traffic | "You are the traffic report." | anonymous speed data from phones; a slow cluster means a jam |
| 22 | Thu | 19:30 | The woman behind Wi-Fi's idea | "A Hollywood star helped invent the idea behind your Wi-Fi." | Hedy Lamarr, 1942 frequency-hopping patent with George Antheil; the same idea is used in Bluetooth and Wi-Fi |
| 23 | Fri | 07:30 | How passwords are stored | "A good website doesn't know your password." | hashing; checking a hash; why leaks of plain passwords are bad; use a password manager |
| 24 | Fri | 19:30 | What a robot can't do yet | "A robot can beat you at chess, but not fold your laundry." | Moravec's paradox; hard things are easy for AI, easy things are hard |
| 25 | Sat | 07:30 | Why your phone camera is a computer | "Your phone takes nine photos when you take one." | computational photography: several frames merged (HDR, Night mode) |
| 26 | Sat | 19:30 | Mindset: curiosity is the skill | "You don't need to be a genius. You need to ask how." | inspiring; links back to the series |
| 27 | Sun | 07:30 | Quiz: week 2 (trend mode) | "Bet you can't get the last one." | 3 `quiz` scenes from videos 15-25 |
| 28 | Sun | 19:30 | Open slot: this week's tech news, explained simply | from `vs trends` or the news | only checked facts; for example, a big AI launch explained for your parents |

After week 2, repeat the pattern. Keep a list of new ideas below and replace topics that fail
(watch 3-second retention and shares, not likes).

## Idea backlog
- Why "incognito" isn't invisible · How Bluetooth pairs · Why 5G isn't dangerous · How elevators know which floor
- How streaming doesn't buffer · Why your phone gets slower · The Y2K story · How satellites take photos of your house
- How spam filters learn · Why time zones break software · How a microwave heats food · The tiny computer in your car key
