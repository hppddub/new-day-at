# Start New Day At

A tiny Chrome extension for Google Calendar™ that lets each day run until you sleep, not until midnight.

Click the icon, pick an hour, done. With **4am**, each column runs 4am to 4am, so 11pm–3am is one block on one day.

Only the display changes. Events are saved with their real dates and times, so they look normal on your phone and to anyone you share with.

## Install

1. Download or clone this repo.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose this folder.
4. Reload Google Calendar.

## Good to know

- Works in week and day view. All-day events stay on their real date.
- The last column (and day view) can't show events that *start* after midnight, because Calendar doesn't load the next day there. You can still create them; they appear at the top of the next week.
- For the same reason, overnight events in the last column (and day view) can be moved but not resized by their edge. Click them to change the end time.
- Outside English, the after-midnight half of an overnight event in that last column may not be drawn. Its saved time is still right.
- An event that crosses midnight can be shortened to 12:15am by dragging its bottom edge. To end it earlier, click it and edit the time.
- Google can change Calendar's page at any time. If something looks off, choose **midnight** to turn the extension off.

## Privacy

No data is collected, stored or sent. See [PRIVACY.md](PRIVACY.md).

---

Not made, endorsed or sponsored by Google. Google Calendar is a trademark of Google LLC.
