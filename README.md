# New Day At

New Day At is a lightweight Chrome extension for Google Calendar that lets you change when Google Calendar begins new days.

If you find yourself working past midnight, time blocks are annoyingly positioned all the way at the top of the next day (this is super unaesthetic and lame). With New Day At, you can set your calendar to reset at any time past midnight so that everything you do before you sleep is organized cleanly without ugly breaks.

This extension only changes the display. Everything else like events, dates, reminders, and other processes should work and remain the same.

![Before: an 11pm to 3am block is split across two days. After, with New Day At: it is one block on one day.](docs/before-and-after.svg)

## Install

1. Download or clone this repo.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose this folder.
4. Reload Google Calendar.

## Some Notes

- Works in week and day view. All-day events stay on their real date.
- The last column (and day view) can't show events that *start* after midnight because Calendar doesn't load the next day there. You can still create them, but they appear at the top of the next week.
- For the same reason, overnight events in the last column (and day view) can be moved but not resized by their edge. Click them to change the end time.
- The features described are working as of Dec 16, 2026. If GCal changes, this extension might break (but I will try to maintain this actively because I am also using it.)
- If you find any bugs or have suggestions, please contact me! 

## Privacy

No data is collected, stored, or sent. See [PRIVACY.md](PRIVACY.md).

---

Not made, endorsed or sponsored by Google. Google Calendar is a trademark of Google LLC.

## Regression tests

With Python 3 and Chrome installed, run `python -m pip install playwright` in a virtual environment, then `python tests/calendar.py`. The suite runs against a local Calendar fixture with simulated storage. It needs no Google account. Playwright and the tests are excluded from the extension package.

Before release, check a disposable overnight event in live Calendar on macOS and Windows. Compare the resize cursor with a daytime event, drag across midnight, cancel with Escape, and verify the saved time after reload. The fixture cannot verify Google's current markup or saving behavior.
