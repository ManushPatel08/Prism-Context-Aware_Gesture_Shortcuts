# PRISM talk: the script (flow version, 2026-11-26)

## Slide 1: Research problem

> Good morning, everyone. My name is Manush Patel, and today I'm presenting PRISM: Context-Aware Gesture
> Shortcuts. It's a Chrome extension, and it's live on the Chrome Web Store right now.
>
> Let me start with the problem. Mouse gestures are fast. Copying a link through the right-click menu takes
> almost three seconds, and over a second of that is just aiming at the menu item. A keyboard shortcut means
> taking your hand off the mouse. A gesture skips both.
>
> The catch is that gestures are invisible. Nothing on screen tells you which stroke does what. Today's
> gesture add-ons make it harder, because the same stroke does different things depending on what's under the
> pointer, and they still show you nothing. Earlier work, like marking menus and OctoPocus, did show a guide,
> but only for one fixed set of commands.
>
> So my question is: can gestures that change with the target stay learnable, if a guide shows them?

## Slide 2: Research approach

> That's where PRISM comes in. In PRISM, what's under the pointer decides the commands. You press the right
> button on a page, a link or selected text, and the same downward stroke scrolls to the bottom, opens the link
> in a background tab, or looks up the word.
>
> If you're not sure what to do, you just hold still for a quarter of a second, and a guide appears with every
> command around the pointer. As you move, it drops the ones you've ruled out, and when you let go, the command
> runs. An expert never pauses, so they never even see the guide.
>
> I built it twice: a study testbed for the experiment, and the Chrome extension you can install today.

## Slide 3: Contribution and evaluation

> So what's new? Three of these four boxes already exist: fixed gestures with no guide, like Opera; with a
> guide, like OctoPocus; and gestures that change with the target, like crxMouse. The fourth box is PRISM.
>
> I tested it in a study with five participants. With PRISM, accuracy was ninety-nine percent, against my
> target of eighty. A command took about one second, against a target of four, and workload was low,
> seventeen out of a hundred. People used the guide on three out of four PRISM trials, but only half the time
> with fixed gestures. And for the one participant who also tried it without the guide, accuracy dropped to
> sixty-seven percent.
>
> So my contribution is a working system that anyone can install, and a study showing that with a guide,
> gestures that change with the target are easy to use.
>
> Thank you, and I'm happy to take any questions.
