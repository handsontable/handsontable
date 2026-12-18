const topStop = document.querySelector('.htFocusCatcher[tabindex="0"]');
const stops = hot.rootElement.querySelectorAll("input.htFocusCatcher[tabindex='0']");
const first = document.querySelector('[tabindex="0"].htFocusCatcher');

expect(document.querySelectorAll('.htFocusCatcher[tabindex="0"]').length).toBe(2);
