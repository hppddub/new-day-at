# New Day At

A lightweight Chrome extension that lets you choose when your day starts in Google Calendar.

Say you’re coding from 11pm Wednesday to 3am Thursday. Set your day to start at **4am** and the whole session appears in Wednesday’s column. Changing the start hour leaves your event times, dates, and reminders alone.

![An 11pm to 3am event split across Wednesday and Thursday, then shown as one block on Wednesday with New Day At](docs/before-and-after.svg)

## Install in Chrome

1. [Download the ZIP](https://github.com/hppddub/new-day-at/archive/refs/heads/main.zip) and unzip it somewhere you’ll keep it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the extracted `new-day-at-main` folder containing `manifest.json`.
4. Open or refresh [Google Calendar](https://calendar.google.com/calendar/) in **Week** or **Day** view.
5. Click the Extensions puzzle piece in Chrome’s toolbar and choose **New Day At**. Pick any whole hour from midnight through 8am.

The default is **4am**. Choose **midnight** to return to the usual layout.

## How it works

You can create, drag, and resize timed events across midnight. Google Calendar saves edits you make. All-day events stay on their original dates.

In Day view and the last column of Week view, Google Calendar doesn’t load the following day. Events that start after midnight appear on the next day’s page. To resize an overnight event in that last column, open it and edit its end time.

## Privacy

New Day At reads event titles, times, and positions locally in your browser. It saves only your preferred start hour in Chrome storage. Chrome can sync that setting across your devices. [Read the privacy policy](PRIVACY.md).

## Feedback

[Report a bug or suggest a feature](https://github.com/hppddub/new-day-at/issues). If you include a screenshot, please hide private calendar details first.

[MIT license](LICENSE) · New Day At is an independent project. Google Calendar is a trademark of Google LLC.
