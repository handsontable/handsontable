// 19.0 had two .htFocusCatcher[tabindex="0"] elements.
const topStop = document.querySelector('[data-ht-focus-source="tab_from_above"][tabindex="0"]');
const catchers = document.querySelectorAll('.htFocusCatcher');
const skipped = document.querySelector('.htFocusCatcher[tabindex="-1"]');
const any = document.querySelector('.htFocusCatcher[tabindex]');
const inside = document.querySelector('.htFocusCatcher [tabindex="0"]');
const other = document.querySelector('.htFocusCatcherHost[tabindex="0"]');
const cell = document.querySelector('td[tabindex="0"]');
