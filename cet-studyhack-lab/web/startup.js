(() => {
  const label = document.getElementById('stationSwitcherLabel');
  const levels = document.getElementById('stationLevels');
  const buttons = levels ? [...levels.querySelectorAll('button')] : [];

  if (location.protocol === 'file:') {
    if (label) label.textContent = '请双击「打开作战中心.cmd」启动';
    return;
  }

  import('./app.js').then(() => {
    for (const button of buttons) button.disabled = false;
  }).catch(error => {
    if (label) label.textContent = '作战中心加载失败，请刷新';
    console.error('StudyHack failed to start', error);
  });
})();
