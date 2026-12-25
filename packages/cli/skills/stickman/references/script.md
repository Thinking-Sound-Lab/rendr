# Ideas and scripts

Numbers: 35 Shorts of the 3D era (Oct 7 to Dec 7, 2026), 349M views, median 8.8M. `profile.json` holds the ranges and `scripts/check_script.py` compares a draft with them.

## The idea decides
Hits and misses have the same length, pace, sentence length and opening length. What separates them is the idea. Test every idea on these six before writing a line:

1. **One strange act.** A person does one physical thing you can draw in a single picture. "He saws gaps into a railway." Not a topic ("how painkillers work", .4M).
2. **The reason is invisible.** Someone sees the picture and cannot say why. If the title or picture gives it away, it is dead.
3. **Someone sensible would laugh.** An authority with a good reason to think the hero is a fool.
4. **A real mechanism explains it in one breath**, with an everyday comparison: blowing on soup, a finger-wide gap, a light switch.
5. **It gets worse before it gets better.** There is a true or plausible moment where the act looks useless.
6. **The end is an event you can see**, bigger than the start.

Also good: a loophole ("Gambling is illegal in Japan"), an unfair job, a rule everyone obeys without knowing why. Weak on this channel: machines and medicine without a person, pure fiction, space, war camouflage.
Third-person stories have a median of 9.8M (25 Shorts), second-person ones 5.7M (8). Use "you" when the viewer can picture their own office, car or bed.

## Start from what is proven
Three of this channel's own hits were hits elsewhere first, months or years earlier: the quake jar (34M before, 37.6M here), the grave bell (109M before, 14.7M), the steel-ball nap (4.6M and 4.2M before, 17.0M). Same fact, new story. So:

1. `find_proven.py channel @a @b ...` on eight or so fact and story channels. Take Shorts that beat their own channel's usual views and pass the six tests.
2. `find_proven.py topic "..." --match "word|word"` with several wordings. A low median alone says little: new versions of nearly any topic sit around 1,000 views. Look for how many **different** channels have passed 1M with it, and whether a good recent version already took it.
3. Listen to the original's captions and write down only its fact. Find what it gave away early or told as a list, and turn that into the hidden reason, the laughing authority and the false defeat. That change is our version.
4. Check the fact yourself. Big Shorts repeat stories nobody can source; drop those.

A proven topic raises the odds; it is not a promise.

**Using this channel's own ideas** (measured Dec 24, 2026: 716 recent versions by others across 24 of its topics): 12 passed 100k and 3 passed 1M. The idea and the facts are free to use; its script, scenes and jokes are not. Two English remakes that got 260-500k in a day share over 90 % of their wording with it: never do that. What worked honestly was a new telling for a new audience: a Hindi railway-gaps Short with its own characters and its own comparison (hot water on a stuck tin lid) got 1.1M in two days as that channel's first video. Being late hurts even this channel: its fake-tree Short came a month after two others got 2.8M and 2.5M, and stopped at .6M.

**Median views by kind of idea** (35 Shorts): clever old trick that looks silly 14.7M (9) - mind trick or test on people 11.3M (8) - strange job or prison 10.6M (2) - scam, cheat or loophole 7.1M (8) - invented what-if story 4.0M (5) - body, plant or space fact 1.1M (3).

Other places to look: engineering that looks like a mistake, old sailors' and railway practice, law loopholes, odd jobs, scams, tests on people, tools with a strange extra part.

## Fact check first
Get two independent sources for the mechanism and for the act before writing. Invented bosses and jokes are part of the format; an invented **mechanism** is not. When the act is only a legend, say so in two words the way the channel does: "was rumored to". Keep the sources in the episode notes. Leave out years, long names and titles: the five biggest say no year, and one name between them.

## Shape
| part | where | job |
|---|---|---|
| Hook | 0-5 s, 9-19 words, one sentence | the act, mid-action, with the strangest noun in it. The reason is missing and the listener notices |
| Laugh or stakes | to ~10 s | people laugh, or "You see," gives who, where and what is at risk |
| Authority | 10-20 s | one sarcastic line in quotes, max 10 words. The hero does not answer, or answers with three words |
| False defeat | 20-35 s | it does nothing, or the rival wins. The laugh gets louder |
| Hint | 35-45 s | one physical change nobody else takes seriously |
| Turn | ~60-75 % | "Then," and the thing happens |
| Mechanism | once | "You see," or straight in. Three or four short steps, one everyday comparison |
| Payoff | last sentence | the biggest picture of the film lands on the last three words |

The mechanism may come before the payoff (oil, Japan) or be the payoff (jar). In both cases the last words are something happening, or the one line that turns the whole story over.

## "You see,"
25 of 35 use it. Two places only: at 4-14 % (after the hook, to set the scene) or at 64-90 % (to reveal). Two scripts use both. Once each, never as filler.

## Sentences
- Median 219 words in 60 s; 195-317 syllables; 16 sentences; 14 words a sentence, but mixed: a 25-word run, then "Trust the oil."
- 1.3 syllables a word. A ten-year-old's words. Every sentence is one picture.
- Join with So, But, Then, And, Now, Still, Meanwhile. "But" starts the bad news, "So" what someone does about it, "Then" the event.
- Present tense is fine for the action even when the hook is past tense ("He sawed... he won't close a single one").
- Verbs you can hear or see: clangs, kicks, groans, smash, drops, coiled.
- Compare to something small and daily: "barely a sheet of paper", "like a snake", "like he's on vacation".
- Exact odd numbers: 39 feet, 82 holes, one inch. One or two in a script.
- Leave one small gap unexplained on purpose. The biggest comments are about the gap ("so he forgot to explain what it was for", 112k likes).
- No "did you know", no greeting, no "in this video", no moral, no call to follow.

## First words
He 13 Shorts, median 8.8M. If 8, 6.9M. A 4, 8.4M. They 2, 13.4M. Opening with a question about how something works: .4M. "You just watched...": .2M.
A hook pattern that covers most hits: **[He] [did strange thing] [to important thing], [detail that raises the price].**

## Titles
Sentence without emoji, 4-8 words, promises a hidden reason and names the odd thing: "Why X Don't Work", "The X That Y", "The Job Nobody Wants in Z", "What the X Really Meant", "How One X Stopped Y". The title never gives the answer.

## Working order
1. Three or four proven ideas, scored on the six tests, with the original's views, our change and sources. The user picks.
2. One strong script, not five versions. Read it aloud at 4.8 syllables a second.
3. `python scripts/check_script.py draft.txt --lines`. The five biggest themselves have 1-4 numbers outside the range, so fix only what also sounds wrong.
4. Mark beside every sentence the one picture and the one gag. A sentence without a picture gets cut.
