# New Day At

A lightweight Chrome extension that lets you choose when your days restart in Google Calendar.

Say you’re coding from 11pm Wednesday to 3am Thursday. Normally, any chunk after midnight would get pushed to the top of Thursday's column, which I think is really ugly and annoying to scroll for. But with New Day At, you can instead set your day to start at 4am. Now, the whole session appears in Wednesday’s column, making it more convenient and clean to look at and edit! (yes, that is all this extension does.)

## Productivity?

I think the reason why I find this extension so helpful is because typically once midnight rolls around I stop wanting to allocate time for productive tasks because I don't want to scroll up to the top of the calendar and the lack of visual connectivity throws me off. Because of New Day At, I'm able to see more space at the bottom of my calendar which makes me populate more of my night with productive tasks so I become more productive. Wow! (this is just my personal experience, benefits may vary.)

## Some notes

- Changing the start hour doesn't (or at least it shouldn't) mess up event times, dates, reminders, or other Google Calendar features. 
- All-day events stay on their original dates.
- In Day view and the last column of Week view, Google Calendar unfortunately isn't able to load the following day. 

## Install in Chrome

A CHROME WEB STORE LISTING IS COMING SOON!

1. [Download the ZIP](https://github.com/hppddub/new-day-at/archive/refs/heads/main.zip) and unzip it somewhere you’ll keep it.
2. Open `chrome://extensions` and turn on Developer mode.
3. Click `Load unpacked` and select the extracted `new-day-at-main` folder containing `manifest.json`.
4. Open or refresh [Google Calendar](https://calendar.google.com/calendar/) in Week or Day view.
5. Click the Extensions puzzle piece in Chrome’s toolbar and choose `New Day At`. Pick any whole hour from midnight through 8am.

The default is 4am (my sleep schedule is cooked). Choose midnight to return to the usual layout.

## Privacy

New Day At reads event titles, times, and positions locally in your browser. It saves only your preferred start hour in Chrome storage. Chrome can sync that setting across your devices. [Read the privacy policy](PRIVACY.md).

## Feedback

[Report a bug or suggest a feature](https://github.com/hppddub/new-day-at/issues). If you include a screenshot, please hide private calendar details first.

[MIT license](LICENSE) · New Day At is an independent project. Google Calendar is a trademark of Google LLC.
