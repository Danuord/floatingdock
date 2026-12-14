chrome.action.onClicked.addListener((tab) => {
  void chrome.sidePanel.open({ windowId: tab.windowId }).catch((error) => {
    console.error("No se pudo abrir el panel lateral:", error);
  });
});
