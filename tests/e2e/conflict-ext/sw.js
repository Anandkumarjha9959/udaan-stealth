chrome.runtime.onInstalled.addListener(() => {
  chrome.privacy.network.webRTCIPHandlingPolicy.set({
    value: 'default_public_interface_only',
  });
});
chrome.runtime.onStartup.addListener(() => {
  chrome.privacy.network.webRTCIPHandlingPolicy.set({
    value: 'default_public_interface_only',
  });
});
