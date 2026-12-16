const select = document.getElementById('hour');
for (let h = 0; h <= 8; h++) select.add(new Option(h ? `${h}am` : 'midnight', h));
chrome.storage.sync.get({ hour: 4 }).then(({ hour }) => (select.value = hour));
select.onchange = () => chrome.storage.sync.set({ hour: +select.value });
