# Start New Day At

A tiny Chrome extension that lets Google Calendar days end when you sleep, not at midnight.

Click the icon, pick an hour, done. With **4am**, each column runs 4am to 4am, so 11pm–3am is one block on one day.

Only the display changes. Events are saved with their real dates and times, so they look normal on your phone and to anyone you share with.

## Install

1. Download or clone this repo.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose this folder.
4. Reload Google Calendar.

## Good to know

- Works in week and day view. All-day events stay on their real date.
- The last column (and day view) can't show or create events that *start* after midnight, because Calendar doesn't load the next day there. If the first column has such an event, the hours before your day start stay visible so it isn't hidden.
- To change an end time that falls after midnight, click the event and edit it; dragging that edge moves the whole event instead.
- Filling in times after a drag expects Calendar in English.
- Google can change Calendar's page at any time. If it looks off, set the hour to **midnight** to turn the extension off.

No data leaves your browser. The only permission is `storage`, for the one setting.
