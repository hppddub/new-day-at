// Hands the saved setting to calendar.js, which runs in the page and can't read chrome.storage.
const publish = (hour) => (document.documentElement.dataset.dayStart = hour);
chrome.storage.sync.get({ hour: 4 }).then(({ hour }) => publish(hour));
chrome.storage.onChanged.addListener(({ hour }) => hour && publish(hour.newValue));
