// 19.0: document.querySelector('.htFocusCatcher').focus();
const catcher = document.querySelector('.htFocusCatcher');
const catchers = document.querySelectorAll('.htFocusCatcher');

hot.selectCell(0, 0);
hot.rootElement.focus();
document.querySelector('.htFocusCatcher').blur();
document.querySelector('.htFocusCatcherHost').focus();
document.querySelector('.handsontable').focus();
