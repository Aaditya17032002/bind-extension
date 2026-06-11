if (typeof chrome !== 'undefined' && chrome.devtools?.panels) {
  chrome.devtools.panels.create(
    'Power Platform',
    'icon/32.png',
    'panel.html',
    () => {
      console.log('[Power Platform DevTools] Panel created');
    }
  );
}
